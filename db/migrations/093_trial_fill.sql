-- 093 — Remplissage automatique de l'essai, et lecture brute de l'opposition (owner decisions, 20 Dec. 2026, option A).
--
-- Why: a new trial account confirmed « Votre cible » (watch_profiles) and then found an empty « Aujourd'hui ». The trial is
-- now the trial of the watch: as soon as the target is confirmed, the screen receives up to 20 REAL companies of the zone,
-- taken from the official notices the night already read in the register — the same selection as the demo scripts, done
-- by the application for the member, under the member's identity (RLS, audit). During the trial only, a nightly top-up
-- adds at most 10 new companies per week. Subscribers are served by the watch (#177): never a second mechanism.
--
--  1. company_cache keeps the register's two RAW fields behind the opposition verdict (owner, 20 Dec. 2026):
--     statut_diffusion ('O' diffusible, 'P' partial = an opposition was filed, source SIRENE) and
--     opposition_diffusion_commerciale (true / false / null = absent from the RNE). The verdict `opposition` is unchanged
--     (true when either says so); the raw values only make it auditable. upsert_company_cache stores them when given.
--  2. prospectos_private.trial_open(org): the organization's owner is on an ACTIVE, unexpired trial (plan BETA = trial).
--  3. prospectos_private.trial_fill(project, limit, origin): the selection and the writes, shared. Selection = the rule of
--     watch_counts (077) restricted to the three events the trial shows — head-office transfer (a probable domiciliation
--     left out), takeover of a business (buyer), creation — published these last 30 days, in the profile's zone, activity
--     in the profile's targets; company active, not a sole trader, not opposed, name known; one per company; never a
--     company already in the project. Order: transfers, then takeovers, then creations (the most contactable first),
--     newest first. Each company = one prospect + one official BODACC signal through public.save_signals (the app's own
--     function), marked raw_metadata.origin. Nothing is verified here: the nightly automatic verification (076) checks
--     each notice against the register. No executive's name is read or stored. Quotas are NOT consumed.
--     It also returns the share of the zone's notices already read in the register (30 days), for the honest message
--     (« lecture en cours ») the server shows when few companies were found.
--  4. public.fill_trial_today(project): the member, once per project (the first fill), trial only, up to 20.
--  5. public.trial_topup_projects() / public.trial_topup(project): the nightly top-up (service role), trial only, at most
--     10 per ISO week per project; written under the identity of the organization's owner (the audit names a member).
--  7. The day-6 reminder: one e-mail and one notification (TRIAL_DAY6, the « fin de l'essai » preference), two days
--     before the end; prospectos_private.trial_reminders records it (and an unsubscribe). Never twice, never a demo /
--     internal / test account.
--  6. Demo projects (the owner's demo organization, projects left out of the recap) and internal / test accounts are never
--     topped up; a demo is filled by its versioned script only.
--  8. public.trial_fill_status(project): for the banner — trial end, companies brought, share of the zone already read.
-- Not touched: quotas, entitlements, billing, evidence, policies, existing functions other than upsert_company_cache.
-- Rollback: drop function public.trial_fill_status(uuid), public.claim_trial_day6(int), public.finish_trial_day6(uuid,boolean),
--   public.trial_reminder_opt_out(uuid); drop table prospectos_private.trial_reminders; restore queue_user_push and the
--   user_push_queue kind check from 057; drop function public.trial_topup(uuid), public.trial_topup_projects(), public.fill_trial_today(uuid),
--   prospectos_private.trial_fill(uuid,int,text), prospectos_private.trial_open(uuid); restore upsert_company_cache from
--   045; alter table public.company_cache drop column statut_diffusion, drop column opposition_diffusion_commerciale.
begin;

-- 1. The raw opposition fields.
alter table public.company_cache add column if not exists statut_diffusion text;
alter table public.company_cache add column if not exists opposition_diffusion_commerciale boolean;
alter table public.company_cache drop constraint if exists company_cache_statut_diffusion_check;
alter table public.company_cache add constraint company_cache_statut_diffusion_check check (statut_diffusion is null or statut_diffusion ~ '^[A-Z]$');

create or replace function public.upsert_company_cache(p_rows jsonb) returns int
language plpgsql security definer set search_path='' as $$
declare n int;
begin
 if p_rows is null or jsonb_typeof(p_rows)<>'array' or jsonb_array_length(p_rows)>5000 then raise exception 'Invalid rows' using errcode='22023'; end if;
 insert into public.company_cache(siren,name,naf,legal_form,employee_band,active,individual,opposition,department,commune,fetched_at,expires_at,
  statut_diffusion,opposition_diffusion_commerciale)
 select r->>'siren',case when (r->>'individual')::boolean then null else nullif(left(r->>'name',200),'') end,nullif(r->>'naf',''),nullif(r->>'legal_form',''),
  nullif(r->>'employee_band',''),(r->>'active')::boolean,(r->>'individual')::boolean,(r->>'opposition')::boolean,nullif(r->>'department',''),
  nullif(left(r->>'commune',120),''),now(),now()+interval '30 days',
  case when r->>'statut_diffusion' ~ '^[A-Z]$' then r->>'statut_diffusion' end,
  case jsonb_typeof(r->'opposition_diffusion_commerciale') when 'boolean' then (r->>'opposition_diffusion_commerciale')::boolean end
 from jsonb_array_elements(p_rows) r
 on conflict(siren) do update set name=excluded.name,naf=excluded.naf,legal_form=excluded.legal_form,employee_band=excluded.employee_band,
  active=excluded.active,individual=excluded.individual,opposition=excluded.opposition,department=excluded.department,commune=excluded.commune,
  fetched_at=excluded.fetched_at,expires_at=excluded.expires_at,
  statut_diffusion=excluded.statut_diffusion,opposition_diffusion_commerciale=excluded.opposition_diffusion_commerciale;
 get diagnostics n=row_count;
 return n;
end $$;
revoke all on function public.upsert_company_cache(jsonb) from public,anon,authenticated;
grant execute on function public.upsert_company_cache(jsonb) to service_role;

-- 2. Is this organization on its trial? (the owner's entitlement: BETA = the 7-day trial, active, not expired)
create or replace function prospectos_private.trial_open(p_org uuid) returns boolean
language sql stable security definer set search_path='' as $$
 select exists(select 1 from public.memberships m join public.account_entitlements e on e.user_id=m.user_id
  where m.organization_id=p_org and m.role='owner' and e.plan='BETA' and e.status='ACTIVE' and e.expires_at>now())
$$;
revoke all on function prospectos_private.trial_open(uuid) from public,anon,authenticated,service_role;

-- 3. The selection and the writes (called only by the two functions below; the caller's identity is already set).
create or replace function prospectos_private.trial_fill(p_project uuid,p_limit int,p_origin text) returns jsonb
language plpgsql security definer set search_path='' as $$
declare
 prof public.watch_profiles; t_naf text[]; deps text[]; comms text[]; pcs text[]; evs text[];
 r record; p uuid; added int:=0; by_event jsonb:='{}'::jsonb; seen int; read_n int;
begin
 if p_limit is null or p_limit<1 or p_limit>20 or p_origin not in ('trial_fill','trial_topup') then raise exception 'trial_fill_invalid' using errcode='22023'; end if;
 select * into prof from public.watch_profiles where project_id=p_project;
 if not found then return jsonb_build_object('state','no_profile','added',0); end if;
 t_naf:=array(select distinct n from jsonb_array_elements(prof.targets) t,jsonb_array_elements_text(t->'naf') n);
 deps:=array(select jsonb_array_elements_text(coalesce(prof.zone->'departments','[]'::jsonb)));
 comms:=array(select jsonb_array_elements_text(coalesce(prof.zone->'communes','[]'::jsonb)));
 pcs:=array(select jsonb_array_elements_text(coalesce(prof.zone->'postal_codes','[]'::jsonb)));
 evs:=array(select x from unnest(prof.events) x where x in ('TRANSFERT','REPRISE','CREATION'));
 if cardinality(t_naf)=0 or cardinality(evs)=0 or (cardinality(deps)=0 and cardinality(comms)=0 and cardinality(pcs)=0) then
  return jsonb_build_object('state','no_profile','added',0);
 end if;

 -- The zone's notices these 30 days, and how many the night already read in the register (for the honest message).
 select count(*),count(c.siren) into seen,read_n from public.public_events e left join public.company_cache c on c.siren=e.siren
  where e.source='bodacc' and e.status='ACTIVE' and e.published_on>=current_date-30 and e.kind in ('TRANSFERT_SIEGE','VENTE_FONDS','CREATION')
   and (e.department=any(deps) or e.department||'|'||prospectos_private.fold_commune(e.commune)=any(comms) or e.postal_code=any(pcs));

 for r in
  with ev as (
   select e.* from public.public_events e where e.source='bodacc' and e.status='ACTIVE' and e.published_on>=current_date-30
    and e.activity is not null and length(trim(e.activity)) between 3 and 300
  ), leads as (
   select 'TRANSFERT'::text k,1 o,ev.* from ev where ev.kind='TRANSFERT_SIEGE' and not prospectos_private.domiciliation_probable(ev.address_key,ev.published_on)
   union all
   select 'REPRISE',2,ev.* from ev where ev.kind='VENTE_FONDS'
   union all
   select 'CREATION',3,ev.* from ev where ev.kind='CREATION'
  ), z as (
   select l.k,l.o,l.siren,l.source_id,l.source_url,l.published_on,l.activity,coalesce(l.department,c.department) dep,
    coalesce(l.commune,c.commune) commune,c.name,
    row_number() over (partition by l.siren order by l.o,l.published_on desc) per_company
   from leads l join public.company_cache c on c.siren=l.siren
   where l.k=any(evs) and c.active and not c.individual and not c.opposition and c.name is not null
    and exists(select 1 from unnest(t_naf) n where c.naf like n||'%')
    and (coalesce(l.department,c.department)=any(deps)
     or coalesce(l.department,c.department)||'|'||prospectos_private.fold_commune(coalesce(l.commune,c.commune))=any(comms)
     or l.postal_code=any(pcs))
    and not exists(select 1 from public.prospects x where x.project_id=p_project and x.siren=l.siren)
  )
  select * from z where per_company=1 order by o,published_on desc,siren limit p_limit
 loop
  insert into public.prospects(organization_id,project_id,name,siren,city) values(prof.organization_id,p_project,r.name,r.siren,r.commune) returning id into p;
  perform public.save_signals(p,null,jsonb_build_array(jsonb_build_object(
   'provider','bodacc','source_type','legal_announcement',
   'signal_type',case r.k when 'REPRISE' then 'acquisition' else 'new_site' end,
   'title',case r.k when 'CREATION' then 'Création d’entreprise publiée au BODACC' when 'REPRISE' then 'Reprise de fonds de commerce publiée au BODACC'
    else 'Transfert de siège publié au BODACC' end,
   'excerpt',trim(r.activity),'source_url',r.source_url,
   'event_date',r.published_on::text,'published_at',r.published_on::text,'observed_at',now()::text,
   'event_key','bodacc:'||r.source_id||':'||lower(r.k),
   'content_hash',encode(sha256(convert_to(r.source_id||'|'||r.k,'UTF8')),'hex'),
   'raw_metadata',jsonb_build_object('siren',r.siren,'notice_id',r.source_id,'origin',p_origin,'location',jsonb_build_object('departments',jsonb_build_array(r.dep))))));
  added:=added+1;
  by_event:=jsonb_set(by_event,array[r.k],to_jsonb(coalesce((by_event->>r.k)::int,0)+1));
 end loop;
 return jsonb_build_object('state','done','added',added,'by_event',by_event,'zone_notices',seen,'zone_read',read_n);
end $$;
revoke all on function prospectos_private.trial_fill(uuid,int,text) from public,anon,authenticated,service_role;

-- 4. The first fill, by the member, right after « C'est bon ».
create or replace function public.fill_trial_today(p_project uuid) returns jsonb
language plpgsql security definer set search_path='' as $$
declare org uuid;
begin
 select organization_id into org from public.projects where id=p_project;
 if org is null or not prospectos_private.is_member(org) then raise exception 'Project access required' using errcode='42501'; end if;
 if not prospectos_private.trial_open(org) then return jsonb_build_object('state','not_trial','added',0); end if;
 if exists(select 1 from public.signals s where s.project_id=p_project and s.raw_metadata->>'origin' in ('trial_fill','trial_topup')) then
  return jsonb_build_object('state','already_filled','added',0);
 end if;
 return prospectos_private.trial_fill(p_project,20,'trial_fill');
end $$;
revoke all on function public.fill_trial_today(uuid) from public,anon;
grant execute on function public.fill_trial_today(uuid) to authenticated;

-- 5. The nightly top-up: the projects still on trial that were filled once, not a demo, not a test / internal account.
create or replace function public.trial_topup_projects() returns setof uuid
language sql stable security definer set search_path='' as $$
 select p.id from public.projects p join public.watch_profiles w on w.project_id=p.id
 where prospectos_private.trial_open(p.organization_id) and prospectos_private.measured_org(p.organization_id)
  and p.digest_excluded_at is null
  and exists(select 1 from public.signals s where s.project_id=p.id and s.raw_metadata->>'origin'='trial_fill')
$$;
revoke all on function public.trial_topup_projects() from public,anon,authenticated;
grant execute on function public.trial_topup_projects() to service_role;

create or replace function public.trial_topup(p_project uuid) returns jsonb
language plpgsql security definer set search_path='' as $$
declare org uuid; owner_id uuid; done_week int; room int;
begin
 select organization_id into org from public.projects where id=p_project;
 if org is null then raise exception 'Project not found' using errcode='P0002'; end if;
 if not prospectos_private.trial_open(org) or not prospectos_private.measured_org(org)
  or exists(select 1 from public.projects where id=p_project and digest_excluded_at is not null) then
  return jsonb_build_object('state','not_trial','added',0);
 end if;
 select count(*) into done_week from public.signals s where s.project_id=p_project and s.raw_metadata->>'origin'='trial_topup'
  and s.created_at>=date_trunc('week',now());
 room:=10-done_week;
 if room<=0 then return jsonb_build_object('state','week_full','added',0); end if;
 -- Written under the identity of the organization's owner, so RLS and the audit name a member (this transaction only).
 select m.user_id into owner_id from public.memberships m where m.organization_id=org and m.role='owner' order by m.created_at limit 1;
 if owner_id is null then return jsonb_build_object('state','no_owner','added',0); end if;
 perform set_config('request.jwt.claims',json_build_object('sub',owner_id,'role','authenticated')::text,true);
 perform set_config('request.jwt.claim.sub',owner_id::text,true);
 return prospectos_private.trial_fill(p_project,room,'trial_topup');
end $$;
revoke all on function public.trial_topup(uuid) from public,anon,authenticated;
grant execute on function public.trial_topup(uuid) to service_role;

-- 7. The day-6 reminder (owner, 20 Dec. 2026): ONE e-mail and, for who enabled it, ONE notification, two days before the
--    end of the trial; never a second one, never to a demo, an internal or a test account. An unsubscribe link records
--    the refusal. The server claims the batch, sends, then marks each one; a failed send is released for the next day
--    only while the trial still has more than a day left.
create table if not exists prospectos_private.trial_reminders (
 organization_id uuid primary key references public.organizations(id) on delete cascade,
 user_id uuid not null references auth.users(id) on delete cascade,
 claimed_at timestamptz not null default now(),
 sent_at timestamptz,
 opted_out_at timestamptz
);
revoke all on prospectos_private.trial_reminders from public,anon,authenticated;

alter table prospectos_private.user_push_queue drop constraint if exists user_push_queue_kind_check;
alter table prospectos_private.user_push_queue add constraint user_push_queue_kind_check check(kind in ('DELIVERY','SIGNALS','TRIAL_ENDED','TRIAL_DAY6'));

create or replace function prospectos_private.queue_user_push(p_user uuid,p_kind text,p_url text,p_key text) returns boolean
language plpgsql security definer set search_path='' as $$
declare s public.user_app_settings; v bigint;
begin
 if p_user is null or not exists(select 1 from public.push_subscriptions where user_id=p_user) then return false; end if;
 select * into s from public.user_app_settings where user_id=p_user;
 if not found then return false; end if;
 if (p_kind='DELIVERY' and not s.push_delivery) or (p_kind='SIGNALS' and not s.push_signals)
  or (p_kind in ('TRIAL_ENDED','TRIAL_DAY6') and not s.push_trial) then return false; end if;
 insert into prospectos_private.user_push_queue(user_id,kind,url,dedupe_key) values(p_user,p_kind,p_url,p_key)
 on conflict (dedupe_key) do nothing returning id into v;
 return v is not null;
end $$;
revoke all on function prospectos_private.queue_user_push(uuid,text,text,text) from public,anon,authenticated;

create or replace function public.claim_trial_day6(p_limit int) returns jsonb
language plpgsql security definer set search_path='' as $$
declare out jsonb:='[]'::jsonb; r record;
begin
 if p_limit is null or p_limit<1 or p_limit>200 then raise exception 'Invalid limit' using errcode='22023'; end if;
 for r in
  select m.organization_id org,m.user_id uid,u.email,e.expires_at,
   (select w.zone->'departments' from public.watch_profiles w join public.projects p on p.id=w.project_id
     where w.organization_id=m.organization_id and p.digest_excluded_at is null order by w.updated_at desc limit 1) departments
  from public.memberships m join public.account_entitlements e on e.user_id=m.user_id join auth.users u on u.id=m.user_id
  where m.role='owner' and e.plan='BETA' and e.status='ACTIVE' and e.expires_at>now()+interval '24 hours' and e.expires_at<=now()+interval '48 hours'
   and prospectos_private.measured_org(m.organization_id)
   and not exists(select 1 from prospectos_private.trial_reminders t where t.organization_id=m.organization_id)
  order by e.expires_at limit p_limit
 loop
  insert into prospectos_private.trial_reminders(organization_id,user_id) values(r.org,r.uid) on conflict do nothing;
  if found then
   perform prospectos_private.queue_user_push(r.uid,'TRIAL_DAY6','/app#aujourdhui','trial_day6:'||r.uid);
   out:=out||jsonb_build_object('organization_id',r.org,'user_id',r.uid,'email',r.email,'expires_at',r.expires_at,
    'departments',coalesce(r.departments,'[]'::jsonb));
  end if;
 end loop;
 return out;
end $$;

create or replace function public.finish_trial_day6(p_org uuid,p_sent boolean) returns void
language plpgsql security definer set search_path='' as $$
begin
 if p_sent then update prospectos_private.trial_reminders set sent_at=now() where organization_id=p_org;
 -- Not sent: released, so the next day's run may try once more (only while still inside the window).
 else delete from prospectos_private.trial_reminders where organization_id=p_org and sent_at is null and opted_out_at is null; end if;
end $$;

-- The unsubscribe link (signed by the server): the account never receives a trial reminder again.
create or replace function public.trial_reminder_opt_out(p_user uuid) returns void
language plpgsql security definer set search_path='' as $$
begin
 insert into prospectos_private.trial_reminders(organization_id,user_id,opted_out_at)
 select m.organization_id,p_user,now() from public.memberships m where m.user_id=p_user and m.role='owner'
 on conflict(organization_id) do update set opted_out_at=coalesce(prospectos_private.trial_reminders.opted_out_at,now());
end $$;

revoke all on function public.claim_trial_day6(int),public.finish_trial_day6(uuid,boolean),public.trial_reminder_opt_out(uuid) from public,anon,authenticated;
grant execute on function public.claim_trial_day6(int),public.finish_trial_day6(uuid,boolean),public.trial_reminder_opt_out(uuid) to service_role;

-- 8. What the « Aujourd'hui » banner needs (the member only): the trial's end, how many companies the trial brought, and
--    the share of the zone's notices already read in the register (the honest « lecture en cours » message).
create or replace function public.trial_fill_status(p_project uuid) returns jsonb
language plpgsql stable security definer set search_path='' as $$
declare org uuid; ends timestamptz; prof public.watch_profiles; deps text[]; comms text[]; pcs text[]; seen int:=0; read_n int:=0; filled int;
begin
 select organization_id into org from public.projects where id=p_project;
 if org is null or not prospectos_private.is_member(org) then raise exception 'Project access required' using errcode='42501'; end if;
 select e.expires_at into ends from public.memberships m join public.account_entitlements e on e.user_id=m.user_id
  where m.organization_id=org and m.role='owner' and e.plan='BETA' and e.status='ACTIVE' order by e.expires_at desc limit 1;
 select count(*) into filled from public.signals s where s.project_id=p_project and s.raw_metadata->>'origin' in ('trial_fill','trial_topup');
 select * into prof from public.watch_profiles where project_id=p_project;
 if found then
  deps:=array(select jsonb_array_elements_text(coalesce(prof.zone->'departments','[]'::jsonb)));
  comms:=array(select jsonb_array_elements_text(coalesce(prof.zone->'communes','[]'::jsonb)));
  pcs:=array(select jsonb_array_elements_text(coalesce(prof.zone->'postal_codes','[]'::jsonb)));
  select count(*),count(c.siren) into seen,read_n from public.public_events e left join public.company_cache c on c.siren=e.siren
   where e.source='bodacc' and e.status='ACTIVE' and e.published_on>=current_date-30 and e.kind in ('TRANSFERT_SIEGE','VENTE_FONDS','CREATION')
    and (e.department=any(deps) or e.department||'|'||prospectos_private.fold_commune(e.commune)=any(comms) or e.postal_code=any(pcs));
 end if;
 return jsonb_build_object('trial',ends is not null and ends>now(),'trial_ends_at',ends,'filled',filled,
  'departments',to_jsonb(coalesce(deps,'{}'::text[])),'zone_notices',seen,'zone_read',read_n);
end $$;
revoke all on function public.trial_fill_status(uuid) from public,anon;
grant execute on function public.trial_fill_status(uuid) to authenticated;

commit;
