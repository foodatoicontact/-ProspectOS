-- 075 — « Confirmer l'entreprise » from an official notice, and « Annuler la confirmation », append-only (owner decisions,
-- 6 Dec. 2026). Never around the rule « vérifié par une personne »: it is made fast. A person reads, on one screen, the
-- exact excerpt of the BODACC notice tied to the record's own SIREN, its official link and the register's card, and
-- confirms with one click. That click is the human verification.
--
-- 1. public.notice_reviews: the journal of confirmations and revocations. Append-only (no update, no delete, for anyone):
--    a revocation is a NEW row; a confirmation after a revocation is a NEW row with NEW evidence — the old one is never
--    reactivated. The state of a notice is its latest row (seq). Members of the organization read it; nobody writes it
--    directly (only the two functions below).
-- 2. public.confirm_official_notice(signal, notice criteria, registry criteria) — as the member (auth.uid()):
--    - the signal must be an official notice (provider bodacc, legal announcement, bodacc.fr link) whose SIREN
--      (raw_metadata.siren, written by the server that matched it) is the record's own SIREN;
--    - rule 068 is checked again, on the register read LIVE by the server just before (public.company_cache, written only
--      by the server, fetched less than 15 minutes ago): opposed, sole trader, ceased or no fresh reading (unknown) →
--      REFUSED with the reason, and the refusal itself is audited (event notice.confirm_refused);
--    - otherwise, in one transaction: the signal becomes VERIFIED by this person (first confirmation only), one VERIFIED
--      evidence per criterion the notice documents (excerpt and link of the notice, its date) and per criterion the
--      register documents (its activity code, the register's page, the reading's date) — verified_by = this person by
--      the existing guard —, the journal row (with a copy of the notice and the register's reading) and an audit event.
-- 3. public.revoke_official_notice(signal, reason) — a NEW journal row REVOKED naming the evidence it withdraws, and an
--    audit event. Nothing is updated, nothing is deleted.
-- 4. What a revocation does, without touching any verified evidence:
--    - evidence named by a REVOKED row is no longer readable by members (RLS tenant_read): every score, list, the engine
--      and the outreach guard (security invoker, 036) stop counting it — the journal keeps its copy;
--    - prospectos_private.notice_revoked(signal): the outreach guard refuses to approve a message citing a revoked notice;
--      the engine reads the notice as « à vérifier » again (withNoticeState, src/notices/rules.ts).
-- 5. Locks: evidence created by a confirmation can never be updated or deleted; a confirmed notice's signal can never be
--    changed or deleted (review_signal reset/reject included) — the journal is the only way.
-- Nothing else changes: other evidence keeps its current rules (the observation review is a separate decision).
--
-- Rollback: drop the two functions, the triggers evidence_confirmed_lock / signal_confirmed_lock / notice_reviews_append_only
-- (and outreach_candidates_notice_guard if present), restore tenant_read on public.evidence
-- (using (prospectos_private.is_member(organization_id))), re-apply 036 for guard_outreach_provenance, drop
-- prospectos_private.notice_revoked / evidence_revoked, then drop table public.notice_reviews.
begin;

create table if not exists public.notice_reviews(
 id uuid primary key default gen_random_uuid(),
 seq bigint generated always as identity,
 organization_id uuid not null,
 project_id uuid not null,
 prospect_id uuid not null,
 signal_id uuid not null references public.signals(id),
 action text not null check(action in ('CONFIRMED','REVOKED')),
 evidence_ids uuid[] not null default '{}',
 revokes uuid references public.notice_reviews(id),
 notice jsonb,
 registry jsonb,
 reason text check(reason is null or length(reason) between 1 and 300),
 actor_id uuid not null references auth.users(id),
 created_at timestamptz not null default now(),
 foreign key(prospect_id,organization_id) references public.prospects(id,organization_id),
 check((action='CONFIRMED' and revokes is null and notice is not null and registry is not null and reason is null)
    or (action='REVOKED' and revokes is not null))
);
create unique index if not exists notice_reviews_seq_idx on public.notice_reviews(seq);
create index if not exists notice_reviews_signal_idx on public.notice_reviews(signal_id,seq desc);
create index if not exists notice_reviews_project_idx on public.notice_reviews(organization_id,project_id);
create index if not exists notice_reviews_evidence_idx on public.notice_reviews using gin(evidence_ids);

alter table public.notice_reviews enable row level security;
drop policy if exists notice_reviews_read on public.notice_reviews;
create policy notice_reviews_read on public.notice_reviews for select to authenticated using(prospectos_private.is_member(organization_id));
revoke all on public.notice_reviews from public,anon,authenticated;
grant select on public.notice_reviews to authenticated;

-- Append-only, for everyone (the functions below only insert).
create or replace function prospectos_private.notice_reviews_append_only() returns trigger
language plpgsql security invoker set search_path='' as $$
begin
 raise exception 'notice_reviews_append_only' using errcode='P0001';
end $$;
revoke all on function prospectos_private.notice_reviews_append_only() from public,anon,authenticated;
drop trigger if exists notice_reviews_append_only on public.notice_reviews;
create trigger notice_reviews_append_only before update or delete on public.notice_reviews
 for each row execute function prospectos_private.notice_reviews_append_only();

-- State helpers. Latest row wins.
create or replace function prospectos_private.notice_revoked(p_signal uuid) returns boolean
language sql stable security definer set search_path='' as $$
 select coalesce((select r.action='REVOKED' from public.notice_reviews r where r.signal_id=p_signal order by r.seq desc limit 1),false)
$$;
create or replace function prospectos_private.evidence_revoked(p_evidence uuid) returns boolean
language sql stable security definer set search_path='' as $$
 select exists(select 1 from public.notice_reviews r where r.action='REVOKED' and p_evidence=any(r.evidence_ids))
$$;
revoke all on function prospectos_private.notice_revoked(uuid) from public,anon;
revoke all on function prospectos_private.evidence_revoked(uuid) from public,anon;
grant execute on function prospectos_private.notice_revoked(uuid) to authenticated;
grant execute on function prospectos_private.evidence_revoked(uuid) to authenticated;

-- Revoked evidence is no longer readable by members: the row itself is untouched, byte for byte.
drop policy if exists tenant_read on public.evidence;
create policy tenant_read on public.evidence for select to authenticated
 using (prospectos_private.is_member(organization_id) and not prospectos_private.evidence_revoked(id));

-- Locks: evidence created by a confirmation, and the signal of a confirmed notice, are never changed nor deleted.
create or replace function prospectos_private.evidence_confirmed_lock() returns trigger
language plpgsql security definer set search_path='' as $$
begin
 if exists(select 1 from public.notice_reviews r where old.id=any(r.evidence_ids)) then
  raise exception 'confirmed_evidence_immutable' using errcode='P0001';
 end if;
 return case when TG_OP='DELETE' then old else new end;
end $$;
revoke all on function prospectos_private.evidence_confirmed_lock() from public,anon,authenticated;
drop trigger if exists evidence_confirmed_lock on public.evidence;
create trigger evidence_confirmed_lock before update or delete on public.evidence
 for each row execute function prospectos_private.evidence_confirmed_lock();

create or replace function prospectos_private.signal_confirmed_lock() returns trigger
language plpgsql security definer set search_path='' as $$
begin
 if exists(select 1 from public.notice_reviews r where r.signal_id=old.id) and (TG_OP='DELETE'
    or (new.status,new.reviewed_by,new.reviewed_at,new.rejection_reason,new.purge_after,new.title,new.excerpt,new.source_url,
        new.raw_metadata,new.prospect_id,new.organization_id,new.project_id,new.signal_type,new.published_at,new.event_date)
       is distinct from
       (old.status,old.reviewed_by,old.reviewed_at,old.rejection_reason,old.purge_after,old.title,old.excerpt,old.source_url,
        old.raw_metadata,old.prospect_id,old.organization_id,old.project_id,old.signal_type,old.published_at,old.event_date)) then
  raise exception 'confirmed_notice_immutable' using errcode='P0001';
 end if;
 return case when TG_OP='DELETE' then old else new end;
end $$;
revoke all on function prospectos_private.signal_confirmed_lock() from public,anon,authenticated;
drop trigger if exists signal_confirmed_lock on public.signals;
create trigger signal_confirmed_lock before update or delete on public.signals
 for each row execute function prospectos_private.signal_confirmed_lock();

-- How many minutes a register reading stays « live » for a confirmation.
create or replace function prospectos_private.notice_registry_max_age() returns interval
language sql immutable set search_path='' as $$ select interval '15 minutes' $$;

create or replace function public.confirm_official_notice(p_signal_id uuid,p_notice_criteria text[] default '{}',p_registry_criteria text[] default '{}')
returns jsonb language plpgsql security definer set search_path='' as $$
declare s public.signals; pr public.prospects; c public.company_cache; reason text; latest text; keys text[];
 crit text; ev uuid; evs uuid[]:='{}'; review uuid; observed timestamptz; reg jsonb;
begin
 if auth.uid() is null then raise exception 'Not authenticated' using errcode='42501'; end if;
 select * into s from public.signals where id=p_signal_id for update;
 if not found then raise exception 'Signal not found' using errcode='P0002'; end if;
 perform prospectos_private.require_member(s.organization_id);
 if not coalesce((select prospectos_private.write_access_open()),true) then raise exception 'Access ended' using errcode='42501'; end if;
 select * into pr from public.prospects where id=s.prospect_id and organization_id=s.organization_id;
 if not found then raise exception 'Prospect not found' using errcode='P0002'; end if;
 -- An official notice of the record's own SIREN, and nothing else.
 if s.provider is distinct from 'bodacc' or s.source_type is distinct from 'legal_announcement'
    or s.source_url !~ '^https://www\.bodacc\.fr/' or length(trim(coalesce(s.excerpt,'')))=0
    or pr.siren is null or pr.siren !~ '^[0-9]{9}$' or (s.raw_metadata->>'siren') is distinct from pr.siren then
  raise exception 'notice_not_official' using errcode='22023';
 end if;
 select r.action into latest from public.notice_reviews r where r.signal_id=s.id order by r.seq desc limit 1;
 if latest='CONFIRMED' then raise exception 'notice_already_confirmed' using errcode='22023'; end if;
 if latest is null and s.status<>'PENDING_REVIEW' then raise exception 'notice_not_pending' using errcode='22023'; end if;
 -- Rule 068, on the register read live by the server.
 select * into c from public.company_cache where siren=pr.siren and fetched_at>now()-prospectos_private.notice_registry_max_age();
 reason:=case when not found then 'UNKNOWN_STATUS' when c.opposition then 'OPPOSED' when c.individual then 'SOLE_TRADER'
  when not c.active then 'CEASED' else pr.registry_exclusion end;
 if reason is not null then
  insert into public.events(organization_id,prospect_id,actor_id,kind,payload)
  values(s.organization_id,s.prospect_id,auth.uid(),'notice.confirm_refused',jsonb_build_object('signal_id',s.id,'reason',reason));
  return jsonb_build_object('ok',false,'reason',reason);
 end if;
 -- The criteria must be the project's own (its ICP, or the default criteria when it has none).
 select coalesce(array_agg(x->>'key'),'{}') into keys from public.icps i, jsonb_array_elements(i.criteria) x
  where i.project_id=s.project_id and i.organization_id=s.organization_id and jsonb_typeof(i.criteria)='array';
 if coalesce(array_length(keys,1),0)=0 then keys:=array['target_fit','need_fit','commercial_signal','contactability']; end if;
 if exists(select 1 from unnest(coalesce(p_notice_criteria,'{}')||coalesce(p_registry_criteria,'{}')) k where not k=any(keys))
    or (select count(*) from unnest(coalesce(p_notice_criteria,'{}')||coalesce(p_registry_criteria,'{}')) k)
       <>(select count(distinct k) from unnest(coalesce(p_notice_criteria,'{}')||coalesce(p_registry_criteria,'{}')) k)
    or (coalesce(array_length(p_registry_criteria,1),0)>0 and c.naf is null) then
  raise exception 'notice_criteria_invalid' using errcode='22023';
 end if;
 -- The human verification of the notice (first confirmation only; afterwards the signal is locked).
 if s.status='PENDING_REVIEW' then
  update public.signals set status='VERIFIED',reviewed_by=auth.uid(),reviewed_at=now(),rejection_reason=null,purge_after=null
   where id=s.id returning * into s;
 end if;
 observed:=coalesce(s.event_date::timestamptz,s.published_at,s.observed_at);
 foreach crit in array coalesce(p_notice_criteria,'{}') loop
  insert into public.evidence(organization_id,prospect_id,criterion,value,status,source_url,excerpt,observed_at)
  values(s.organization_id,s.prospect_id,crit,true,'VERIFIED',s.source_url,s.excerpt,observed) returning id into ev;
  evs:=evs||ev;
 end loop;
 foreach crit in array coalesce(p_registry_criteria,'{}') loop
  insert into public.evidence(organization_id,prospect_id,criterion,value,status,source_url,excerpt,observed_at)
  values(s.organization_id,s.prospect_id,crit,true,'VERIFIED','https://annuaire-entreprises.data.gouv.fr/entreprise/'||pr.siren,
   'Registre national des entreprises — SIREN '||pr.siren||' — activité principale (code NAF) : '||c.naf||' — entreprise active.',c.fetched_at)
  returning id into ev;
  evs:=evs||ev;
 end loop;
 reg:=jsonb_build_object('siren',c.siren,'naf',c.naf,'active',c.active,'individual',c.individual,'opposition',c.opposition,'fetched_at',c.fetched_at);
 insert into public.notice_reviews(organization_id,project_id,prospect_id,signal_id,action,evidence_ids,notice,registry,actor_id)
 values(s.organization_id,s.project_id,s.prospect_id,s.id,'CONFIRMED',evs,
  jsonb_build_object('title',s.title,'excerpt',s.excerpt,'source_url',s.source_url,'published_at',s.published_at,'event_date',s.event_date),reg,auth.uid())
 returning id into review;
 insert into public.events(organization_id,prospect_id,actor_id,kind,payload)
 values(s.organization_id,s.prospect_id,auth.uid(),'notice.confirmed',jsonb_build_object('signal_id',s.id,'review_id',review,'evidence_ids',to_jsonb(evs),'registry',reg));
 return jsonb_build_object('ok',true,'review_id',review,'evidence_ids',to_jsonb(evs));
end $$;
revoke all on function public.confirm_official_notice(uuid,text[],text[]) from public,anon;
grant execute on function public.confirm_official_notice(uuid,text[],text[]) to authenticated;

create or replace function public.revoke_official_notice(p_signal_id uuid,p_reason text default null)
returns jsonb language plpgsql security definer set search_path='' as $$
declare s public.signals; last public.notice_reviews; review uuid; why text:=nullif(trim(coalesce(p_reason,'')),'');
begin
 if auth.uid() is null then raise exception 'Not authenticated' using errcode='42501'; end if;
 select * into s from public.signals where id=p_signal_id;
 if not found then raise exception 'Signal not found' using errcode='P0002'; end if;
 perform prospectos_private.require_member(s.organization_id);
 if not coalesce((select prospectos_private.write_access_open()),true) then raise exception 'Access ended' using errcode='42501'; end if;
 if why is not null and length(why)>300 then raise exception 'Invalid reason' using errcode='22023'; end if;
 select * into last from public.notice_reviews r where r.signal_id=s.id order by r.seq desc limit 1 for update;
 if not found or last.action<>'CONFIRMED' then raise exception 'notice_not_confirmed' using errcode='22023'; end if;
 insert into public.notice_reviews(organization_id,project_id,prospect_id,signal_id,action,evidence_ids,revokes,reason,actor_id)
 values(s.organization_id,s.project_id,s.prospect_id,s.id,'REVOKED',last.evidence_ids,last.id,why,auth.uid()) returning id into review;
 insert into public.events(organization_id,prospect_id,actor_id,kind,payload)
 values(s.organization_id,s.prospect_id,auth.uid(),'notice.revoked',jsonb_build_object('signal_id',s.id,'review_id',review,'revokes',last.id,'evidence_ids',to_jsonb(last.evidence_ids),'reason',why));
 return jsonb_build_object('ok',true,'review_id',review);
end $$;
revoke all on function public.revoke_official_notice(uuid,text) from public,anon;
grant execute on function public.revoke_official_notice(uuid,text) to authenticated;

-- Outreach: a message citing a revoked notice, or a revoked evidence, is never approved nor copied (036 + this check).
create or replace function prospectos_private.guard_outreach_provenance() returns trigger
language plpgsql security invoker set search_path='' as $$
declare ref text;
begin
 for ref in select jsonb_array_elements_text(case when jsonb_typeof(new.public_content_ids)='array' then new.public_content_ids else '[]' end) loop
  if ref !~* '^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$' then
   raise exception 'outreach_source_not_verified' using errcode='P0001', detail='public_content';
  end if;
  if not exists(select 1 from public.prospect_public_content c where c.id=ref::uuid and c.organization_id=new.organization_id
     and c.prospect_id=new.prospect_id and c.status='VERIFIED') then
   raise exception 'outreach_source_not_verified' using errcode='P0001', detail='public_content';
  end if;
 end loop;
 for ref in select jsonb_array_elements_text(case when jsonb_typeof(new.signal_ids)='array' then new.signal_ids else '[]' end) loop
  if ref !~* '^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$' then
   raise exception 'outreach_source_not_verified' using errcode='P0001', detail='signal';
  end if;
  if not exists(select 1 from public.signals s where s.id=ref::uuid and s.organization_id=new.organization_id
     and s.prospect_id=new.prospect_id and s.status='VERIFIED') or prospectos_private.notice_revoked(ref::uuid) then
   raise exception 'outreach_source_not_verified' using errcode='P0001', detail='signal';
  end if;
 end loop;
 for ref in select jsonb_array_elements_text(case when jsonb_typeof(new.evidence_ids)='array' then new.evidence_ids else '[]' end) loop
  if ref !~* '^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$' then
   raise exception 'outreach_source_not_verified' using errcode='P0001', detail='evidence';
  end if;
  if not exists(select 1 from public.evidence e where e.id=ref::uuid and e.organization_id=new.organization_id
     and e.prospect_id=new.prospect_id and e.status='VERIFIED') or prospectos_private.evidence_revoked(ref::uuid) then
   raise exception 'outreach_source_not_verified' using errcode='P0001', detail='evidence';
  end if;
 end loop;
 return new;
end $$;
revoke all on function prospectos_private.guard_outreach_provenance() from public,anon,authenticated;

-- Self-outreach candidates (035), where that table exists: same refusal for a revoked notice or evidence.
create or replace function prospectos_private.outreach_candidates_notice_guard() returns trigger
language plpgsql security definer set search_path='' as $$
begin
 if prospectos_private.notice_revoked(new.signal_id)
    or exists(select 1 from unnest(coalesce(new.evidence_ids,'{}'::uuid[])) x where prospectos_private.evidence_revoked(x)) then
  raise exception 'outreach_signal_not_verified' using errcode='22023';
 end if;
 return new;
end $$;
revoke all on function prospectos_private.outreach_candidates_notice_guard() from public,anon,authenticated;
do $$ begin
 if to_regclass('public.outreach_candidates') is not null then
  execute 'drop trigger if exists outreach_candidates_notice_guard on public.outreach_candidates';
  execute 'create trigger outreach_candidates_notice_guard before insert on public.outreach_candidates for each row execute function prospectos_private.outreach_candidates_notice_guard()';
 end if;
end $$;

commit;
