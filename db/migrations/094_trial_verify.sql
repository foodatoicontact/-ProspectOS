-- 094 — Vérification des fiches d'essai dès le remplissage (owner decisions, 20 Dec. 2026).
--
-- Why: the trial fill (093) brought 20 real companies, all « à confirmer » until the nightly verification: the screen said
-- « Voici les entreprises à appeler » above « Aucune entreprise à contacter ». The application now verifies the trial's
-- companies right after « C'est bon », in the background, with the same engine as the night (076). Two limits, owner
-- decisions of 20 Dec. 2026:
--  1. ONE verification at a time per project (double clicks, reloads): prospectos_private.trial_verify_runs keeps the run
--     of each project. public.claim_trial_verify(project) takes it, or refuses while another run of the same project is
--     under way (a run older than 3 minutes is considered dead: the function's limit is 60 s). public.finish_trial_verify
--     records the counts. Service role only.
--  2. ONE limit of register reads (API Recherche d'entreprises) shared by EVERY background reader — the trial verification,
--     the nightly verification and enrichment passes, and any future runner — whichever server runs them:
--     public.take_register_read(max) grants a read when fewer than `max` were granted during the current second, else
--     returns how many milliseconds to wait. `max` is capped at 6 in the database: the total never exceeds 6 a second
--     (owner decision, 20 Dec. 2026; the API allows about 7). Service role only.
--     The table keeps one row per second; at each new second the rows older than one minute are deleted, so it holds
--     about 60 rows at most (never 86 400 a day).
--  3. public.trial_fill_status(project) also says whether the project has a target (watch profile), how many of the trial's
--     companies are verified / still to verify, and the state of the last run (running, left for the night), for the
--     banner's true message.
-- Not touched: quotas, entitlements, billing, evidence, policies, the verification itself (auto_verify_official_notice),
--   the fill (093). No name, no SIREN is stored here: counts only.
-- Rollback: drop function public.claim_trial_verify(uuid), public.finish_trial_verify(uuid,int,int,int),
--   public.take_register_read(int); drop table prospectos_private.trial_verify_runs, prospectos_private.register_pace;
--   restore public.trial_fill_status(uuid) from 093.
begin;

-- 1. One verification at a time per project.
create table if not exists prospectos_private.trial_verify_runs(
 project_id uuid primary key references public.projects(id) on delete cascade,
 started_at timestamptz not null default now(),
 finished_at timestamptz,
 checked int not null default 0 check(checked>=0),
 verified int not null default 0 check(verified>=0),
 remaining int not null default 0 check(remaining>=0)
);
revoke all on table prospectos_private.trial_verify_runs from public,anon,authenticated;

create or replace function public.claim_trial_verify(p_project uuid) returns boolean
language plpgsql security definer set search_path='' as $$
declare taken uuid;
begin
 insert into prospectos_private.trial_verify_runs as r(project_id,started_at,finished_at,checked,verified,remaining)
 values(p_project,now(),null,0,0,0)
 on conflict(project_id) do update set started_at=now(),finished_at=null,checked=0,verified=0,remaining=0
  where r.finished_at is not null or r.started_at<now()-interval '3 minutes'
 returning project_id into taken;
 return taken is not null;
end $$;
revoke all on function public.claim_trial_verify(uuid) from public,anon,authenticated;
grant execute on function public.claim_trial_verify(uuid) to service_role;

create or replace function public.finish_trial_verify(p_project uuid,p_checked int,p_verified int,p_remaining int) returns void
language sql security definer set search_path='' as $$
 update prospectos_private.trial_verify_runs set finished_at=now(),checked=greatest(0,p_checked),verified=greatest(0,p_verified),
  remaining=greatest(0,p_remaining) where project_id=p_project;
$$;
revoke all on function public.finish_trial_verify(uuid,int,int,int) from public,anon,authenticated;
grant execute on function public.finish_trial_verify(uuid,int,int,int) to service_role;

-- 2. One limit of register reads, shared by every server.
create table if not exists prospectos_private.register_pace(
 window_start timestamptz primary key,
 reads int not null check(reads>0)
);
revoke all on table prospectos_private.register_pace from public,anon,authenticated;

create or replace function public.take_register_read(p_max int default 5) returns int
language plpgsql security definer set search_path='' as $$
declare t timestamptz:=clock_timestamp(); w timestamptz:=date_trunc('second',t); cap int:=greatest(1,least(coalesce(p_max,6),6)); n int;
begin
 insert into prospectos_private.register_pace as r(window_start,reads) values(w,1)
 on conflict(window_start) do update set reads=r.reads+1 where r.reads<cap
 returning reads into n;
 if n is null then return greatest(1,1000-floor(extract(epoch from (t-w))*1000)::int); end if;
 if n=1 then delete from prospectos_private.register_pace where window_start<w-interval '1 minute'; end if;
 return 0;
end $$;
revoke all on function public.take_register_read(int) from public,anon,authenticated;
grant execute on function public.take_register_read(int) to service_role;

-- 3. The banner's status: the target and the verification, added to 093's fields (same checks, same reading).
create or replace function public.trial_fill_status(p_project uuid) returns jsonb
language plpgsql stable security definer set search_path='' as $$
declare org uuid; ends timestamptz; prof public.watch_profiles; deps text[]; comms text[]; pcs text[]; seen int:=0; read_n int:=0; filled int;
 has_profile boolean:=false; run prospectos_private.trial_verify_runs; pending int:=0; verified_n int:=0;
begin
 select organization_id into org from public.projects where id=p_project;
 if org is null or not prospectos_private.is_member(org) then raise exception 'Project access required' using errcode='42501'; end if;
 select e.expires_at into ends from public.memberships m join public.account_entitlements e on e.user_id=m.user_id
  where m.organization_id=org and m.role='owner' and e.plan='BETA' and e.status='ACTIVE' order by e.expires_at desc limit 1;
 select count(*) into filled from public.signals s where s.project_id=p_project and s.raw_metadata->>'origin' in ('trial_fill','trial_topup');
 -- A notice's verification lives in notice_reviews (076/080): none yet = still to verify; its latest review CONFIRMED = verified.
 select count(*) filter (where r.action is null),count(*) filter (where r.action='CONFIRMED') into pending,verified_n
  from public.signals s left join lateral (select x.action from public.notice_reviews x where x.signal_id=s.id order by x.seq desc limit 1) r on true
  where s.project_id=p_project and s.raw_metadata->>'origin' in ('trial_fill','trial_topup');
 select * into prof from public.watch_profiles where project_id=p_project;
 if found then
  has_profile:=true;
  deps:=array(select jsonb_array_elements_text(coalesce(prof.zone->'departments','[]'::jsonb)));
  comms:=array(select jsonb_array_elements_text(coalesce(prof.zone->'communes','[]'::jsonb)));
  pcs:=array(select jsonb_array_elements_text(coalesce(prof.zone->'postal_codes','[]'::jsonb)));
  select count(*),count(c.siren) into seen,read_n from public.public_events e left join public.company_cache c on c.siren=e.siren
   where e.source='bodacc' and e.status='ACTIVE' and e.published_on>=current_date-30 and e.kind in ('TRANSFERT_SIEGE','VENTE_FONDS','CREATION')
    and (e.department=any(deps) or e.department||'|'||prospectos_private.fold_commune(e.commune)=any(comms) or e.postal_code=any(pcs));
 end if;
 select * into run from prospectos_private.trial_verify_runs where project_id=p_project;
 return jsonb_build_object('trial',ends is not null and ends>now(),'trial_ends_at',ends,'filled',filled,
  'departments',to_jsonb(coalesce(deps,'{}'::text[])),'zone_notices',seen,'zone_read',read_n,'has_profile',has_profile,
  'to_verify',pending,'verified',verified_n,
  'verify',case when run.project_id is null then null else jsonb_build_object(
   'running',run.finished_at is null and run.started_at>=now()-interval '3 minutes','finished_at',run.finished_at,'remaining',run.remaining) end);
end $$;
revoke all on function public.trial_fill_status(uuid) from public,anon;
grant execute on function public.trial_fill_status(uuid) to authenticated;

commit;
