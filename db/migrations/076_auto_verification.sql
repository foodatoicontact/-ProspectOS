-- 076 — Vérification automatique officielle (owner decisions of 7 Dec. 2026). Verifying a fact ≠ deciding to contact: the
-- decision to contact stays human, nothing is ever sent. An official notice matched without ambiguity is verified by the
-- SYSTEM, with no action of the client, when ALL of these hold — checked here, in the database, whatever the caller says:
--  1. a BODACC notice carrying exactly the record's SIREN, and the public event of that same notice (public_events, source
--     bodacc, same id) naming the same company in the role the trade looks for (buyer for a takeover, absorbing company for
--     a merger, legal-person seller for a sale…);
--  2. the register read live less than 24 hours ago (public.company_cache, written by the server only): active, a legal
--     person;
--  3. rule 068: not opposed, not a sole trader, not ceased, status known; the record not excluded;
--  4. the event is one of the events saved with the project's watch profile (trade table v1);
--  5. the head office — the NEW address for a move — lies in the zone saved with the project (same test as watch_preview);
--  6. nobody reviewed this notice before (any journal row, a person's revocation included, stops the system for good).
-- The proof is recorded « vérifiée automatiquement »: evidence VERIFIED with verification_method AUTO_OFFICIAL and the rule
-- (OFFICIAL_NOTICE_V1), no person in verified_by; a journal row CONFIRMED by actor SYSTEM with the rule, the notice and the
-- register's reading; an audit event without actor. The signal row itself is NEVER changed by the system (its human review
-- columns stay empty); its state is read from the journal (src/notices/rules.ts withNoticeState).
-- The client keeps the hand: « Pas pertinent » / « Annuler » is a revocation (075 revoke_official_notice), append-only.
--
-- Also:
--  - guard_record (033): evidence VERIFIED still needs a person — except an AUTO_OFFICIAL insert made inside
--    auto_verify_official_notice (database owner, transaction flag set by that function only). Nobody, member or not, can
--    create, change or relabel an automatic proof otherwise; the method of an evidence never changes.
--  - append_event (schema): the system's writes are audited with no actor (payload.system = the rule), only under the
--    same transaction flag; everything else unchanged (a member is still required).
--  - confirm_official_notice (075): a person's confirmation after a system confirmation and its revocation no longer
--    touches the signal row (locked once journaled) — the journal carries the state.
--  - guard_outreach_provenance (075) and guard_outreach_intelligence (027, at creation): a signal confirmed in the journal
--    (person or system) and not revoked may be cited.
--  - projects.digest_excluded_at: a project left out of the morning recap (owner decision, 7 Dec. 2026), set by a member
--    with public.set_project_digest; morning_digest_signals (068) skips it.
--
-- Rollback: drop public.auto_verify_official_notice, public.set_project_digest, prospectos_private.notice_confirmed,
-- prospectos_private.system_registry_exclusion; restore guard_record (033), append_event (schema), confirm_official_notice
-- and guard_outreach_provenance (075), guard_outreach_intelligence (027), morning_digest_signals (068); then drop the columns evidence.verification_method,
-- evidence.verification_rule, notice_reviews.actor_kind, notice_reviews.rule, projects.digest_excluded_at (only once no
-- automatic proof exists: they are locked by 075) and set notice_reviews.actor_id not null.
begin;

-- 1. How an evidence was verified.
alter table public.evidence add column if not exists verification_method text not null default 'PERSON';
alter table public.evidence add column if not exists verification_rule text;
alter table public.evidence drop constraint if exists evidence_verification_method_check;
alter table public.evidence add constraint evidence_verification_method_check check (
 (verification_method='PERSON' and verification_rule is null)
 or (verification_method='AUTO_OFFICIAL' and status='VERIFIED' and verified_by is null and verification_rule ~ '^[A-Z0-9_]{1,40}$'));

-- The schema's rule « VERIFIED needs a person » (evidence_check) keeps holding for every proof but an automatic one, which
-- carries its rule instead (and the method check above says it has no person).
alter table public.evidence drop constraint if exists evidence_check;
alter table public.evidence add constraint evidence_check check(status not in ('VERIFIED','CONTRADICTED') or (
 (verified_by is not null or (verification_method='AUTO_OFFICIAL' and status='VERIFIED' and verification_rule is not null))
 and value is not null and length(trim(source_url)) > 0 and length(trim(excerpt)) > 0 and source_url is not null and excerpt is not null));

-- 2. Who confirmed a notice: a person, or the system under a named rule.
alter table public.notice_reviews add column if not exists actor_kind text not null default 'PERSON';
alter table public.notice_reviews add column if not exists rule text;
alter table public.notice_reviews alter column actor_id drop not null;
alter table public.notice_reviews drop constraint if exists notice_reviews_actor_check;
alter table public.notice_reviews add constraint notice_reviews_actor_check check (
 (actor_kind='PERSON' and actor_id is not null and rule is null)
 or (actor_kind='SYSTEM' and action='CONFIRMED' and actor_id is null and rule ~ '^[A-Z0-9_]{1,40}$'));

-- 3. A project left out of the morning recap.
alter table public.projects add column if not exists digest_excluded_at timestamptz;

-- The system's transaction flag: set (transaction-local) by auto_verify_official_notice only.
create or replace function prospectos_private.system_actor() returns text
language sql stable set search_path='' as $$ select nullif(current_setting('prospectos.system_actor',true),'') $$;
revoke all on function prospectos_private.system_actor() from public,anon;
-- Read by guard_record, which runs as the caller: it only reads the transaction flag.
grant execute on function prospectos_private.system_actor() to authenticated,service_role;

-- 4. guard_record (033) + the automatic proof.
create or replace function prospectos_private.guard_record() returns trigger language plpgsql security invoker set search_path = '' as $$
begin
 if TG_OP = 'UPDATE' and (new.id <> old.id or new.organization_id <> old.organization_id) then
 raise exception 'Identity and tenant are immutable' using errcode='42501'; end if;
 if TG_TABLE_NAME = 'prospects' then new.updated_at := now(); end if;
 if TG_TABLE_NAME = 'evidence' then
  if TG_OP = 'UPDATE' and (new.verification_method is distinct from old.verification_method or new.verification_rule is distinct from old.verification_rule) then
   raise exception 'auto_verification_refused' using errcode='42501'; end if;
  if new.verification_method = 'AUTO_OFFICIAL' then
   -- Only an insert made inside auto_verify_official_notice (database owner, its own transaction flag naming this rule).
   if TG_OP <> 'INSERT' or current_user in ('authenticated','anon','service_role') or auth.uid() is not null
      or prospectos_private.system_actor() is distinct from new.verification_rule or new.status <> 'VERIFIED' then
    raise exception 'auto_verification_refused' using errcode='42501'; end if;
   new.verified_by := null; new.declared_by := null;
   return new;
  end if;
  if new.status in ('VERIFIED','CONTRADICTED') then
   if auth.uid() is null then raise exception 'Human authentication required' using errcode='42501'; end if;
   new.verified_by := auth.uid();
  else new.verified_by := null; end if;
  if new.status = 'USER_DECLARED' then
   if auth.uid() is null then raise exception 'Human authentication required' using errcode='42501'; end if;
   new.declared_by := auth.uid();
  else new.declared_by := null; end if;
 end if;
 if TG_TABLE_NAME = 'outreach' and TG_OP = 'UPDATE' then
  if old.status in ('USED','DISCARDED') and (new.status is distinct from old.status or new.content is distinct from old.content) then
   raise exception 'A finalized outreach draft (USED/DISCARDED) is immutable' using errcode='42501';
  end if;
 end if;
 return new;
end $$;
revoke all on function prospectos_private.guard_record() from public;

-- 5. append_event (schema) + the system's writes, audited without an actor.
create or replace function prospectos_private.append_event() returns trigger language plpgsql security definer set search_path = '' as $$
declare rowdata jsonb; tenant uuid; subject uuid; sys text:=prospectos_private.system_actor();
begin
 rowdata := case when TG_OP = 'DELETE' then to_jsonb(old) else to_jsonb(new) end;
 tenant := (rowdata->>'organization_id')::uuid;
 if auth.uid() is null and sys is not null then
  subject := case when TG_TABLE_NAME='prospects' then (rowdata->>'id')::uuid else (rowdata->>'prospect_id')::uuid end;
  insert into public.events(organization_id,prospect_id,actor_id,kind,payload)
  values(tenant,subject,null,TG_TABLE_NAME||'.'||lower(TG_OP),jsonb_build_object('record_id',rowdata->>'id','status',rowdata->>'status','system',sys));
  return null;
 end if;
 if auth.uid() is null or not exists(select 1 from public.memberships where organization_id=tenant and user_id=auth.uid()) then
 raise exception 'Authenticated tenant member required for audit' using errcode='42501'; end if;
 subject := case when TG_TABLE_NAME='prospects' then (rowdata->>'id')::uuid else (rowdata->>'prospect_id')::uuid end;
 insert into public.events(organization_id,prospect_id,actor_id,kind,payload)
 values(tenant,subject,auth.uid(),TG_TABLE_NAME||'.'||lower(TG_OP),jsonb_build_object('record_id',rowdata->>'id','status',rowdata->>'status'));
 return null;
end $$;
revoke all on function prospectos_private.append_event() from public;

-- 6. A notice confirmed in the journal (person or system) — the latest row decides.
create or replace function prospectos_private.notice_confirmed(p_signal uuid) returns boolean
language sql stable security definer set search_path='' as $$
 select coalesce((select r.action='CONFIRMED' from public.notice_reviews r where r.signal_id=p_signal order by r.seq desc limit 1),false)
$$;
revoke all on function prospectos_private.notice_confirmed(uuid) from public,anon;
grant execute on function prospectos_private.notice_confirmed(uuid) to authenticated;

-- 7. Rule 068 applied by the system (same effect as sync_registry_opposition, audited without an actor).
create or replace function prospectos_private.system_registry_exclusion(p_prospect uuid,p_reason text) returns void
language plpgsql security definer set search_path='' as $$
begin
 if prospectos_private.system_actor() is null or p_reason not in ('OPPOSED','SOLE_TRADER','CEASED') then
  raise exception 'Invalid request' using errcode='22023'; end if;
 perform set_config('prospectos.registry_sync','on',true);
 update public.prospects set registry_exclusion=p_reason,registry_excluded_at=coalesce(registry_excluded_at,now()) where id=p_prospect;
 update public.monitored_prospects set paused_reason='registry_opposition' where prospect_id=p_prospect and paused_reason is distinct from 'registry_opposition';
 perform set_config('prospectos.registry_sync','',true);
end $$;
revoke all on function prospectos_private.system_registry_exclusion(uuid,text) from public,anon,authenticated;

-- 8. The automatic verification. Server only (service_role). Returns {ok:true, review_id, evidence_ids} or
--    {ok:false, reason}; a refusal for rule 068 excludes the record (as 068 does) and is audited.
create or replace function public.auto_verify_official_notice(p_signal_id uuid,p_event_criteria text[] default '{}',
 p_zone_criteria text[] default '{}',p_activity_criteria text[] default '{}',p_activity jsonb default null)
returns jsonb language plpgsql security definer set search_path='' as $$
declare rule constant text:='OFFICIAL_NOTICE_V1';
 s public.signals; pr public.prospects; c public.company_cache; e public.public_events; w public.watch_profiles;
 notice_id text; ev_key text; reason text; keys text[]; all_keys text[]; target text; target_naf text[]; category text;
 crit text; ev uuid; evs uuid[]:='{}'; review uuid; observed timestamptz; reg jsonb; place text; zone_excerpt text; act_excerpt text;
begin
 select * into s from public.signals where id=p_signal_id for update;
 if not found then return jsonb_build_object('ok',false,'reason','NOT_FOUND'); end if;
 select * into pr from public.prospects where id=s.prospect_id and organization_id=s.organization_id;
 -- 6. Nobody reviewed it before; still to verify.
 if exists(select 1 from public.notice_reviews r where r.signal_id=s.id) then return jsonb_build_object('ok',false,'reason','ALREADY_REVIEWED'); end if;
 if s.status<>'PENDING_REVIEW' then return jsonb_build_object('ok',false,'reason','NOT_PENDING'); end if;
 -- 1. An official notice of the record's own SIREN, and its public event naming that company.
 if s.provider is distinct from 'bodacc' or s.source_type is distinct from 'legal_announcement'
    or s.source_url !~ '^https://www\.bodacc\.fr/' or length(trim(coalesce(s.excerpt,'')))=0
    or pr.siren is null or pr.siren !~ '^[0-9]{9}$' or (s.raw_metadata->>'siren') is distinct from pr.siren then
  return jsonb_build_object('ok',false,'reason','NOT_OFFICIAL');
 end if;
 notice_id:=substring(s.source_url from 'id:([A-Z]{1,2}[0-9]{6,14})');
 select * into e from public.public_events x where x.source='bodacc' and x.source_id=notice_id and x.status='ACTIVE';
 if not found then return jsonb_build_object('ok',false,'reason','NO_PUBLIC_EVENT'); end if;
 ev_key:=case
  when e.kind='TRANSFERT_SIEGE' and e.siren=pr.siren then 'TRANSFERT'
  when e.kind in ('ETABLISSEMENT','CREATION') and e.siren=pr.siren then e.kind
  when e.kind='VENTE_FONDS' and e.siren=pr.siren then 'REPRISE'
  when e.kind='VENTE_FONDS' and e.seller_siren=pr.siren and e.seller_kind='PM' and e.seller_siren<>e.siren then 'CEDANT'
  when e.kind='FUSION' and e.siren=pr.siren and e.seller_kind='PM' and e.seller_siren is not null and e.seller_siren<>e.siren
   and not exists(select 1 from public.public_events a where a.kind in ('FUSION','APPORT') and a.seller_siren=pr.siren) then 'FUSION'
 end;
 if ev_key is null then return jsonb_build_object('ok',false,'reason','EVENT_NOT_MATCHED'); end if;
 -- 4. The client's trade lists this event.
 select * into w from public.watch_profiles where project_id=s.project_id and organization_id=s.organization_id;
 if not found then return jsonb_build_object('ok',false,'reason','NO_PROFILE'); end if;
 if not ev_key=any(w.events) then return jsonb_build_object('ok',false,'reason','EVENT_NOT_ELIGIBLE','event',ev_key); end if;
 -- 5. The head office (the new address for a move: the notice's own address) in the zone saved with the project.
 if not (coalesce(e.department,'')=any(array(select jsonb_array_elements_text(coalesce(w.zone->'departments','[]'))))
  or coalesce(e.department,'')||'|'||prospectos_private.fold_commune(coalesce(e.commune,''))=any(array(select jsonb_array_elements_text(coalesce(w.zone->'communes','[]'))))
  or coalesce(e.postal_code,'')=any(array(select jsonb_array_elements_text(coalesce(w.zone->'postal_codes','[]'))))) then
  return jsonb_build_object('ok',false,'reason','OUT_OF_ZONE');
 end if;
 -- 2–3. The register, read live, and rule 068.
 select * into c from public.company_cache where siren=pr.siren and fetched_at>now()-interval '24 hours';
 reason:=case when not found then 'UNKNOWN_STATUS' when c.opposition then 'OPPOSED' when c.individual then 'SOLE_TRADER'
  when not c.active then 'CEASED' else pr.registry_exclusion end;
 if reason is not null then
  perform set_config('prospectos.system_actor',rule,true);
  if reason in ('OPPOSED','SOLE_TRADER','CEASED') and pr.registry_excluded_at is null then perform prospectos_private.system_registry_exclusion(pr.id,reason); end if;
  insert into public.events(organization_id,prospect_id,actor_id,kind,payload)
  values(s.organization_id,s.prospect_id,null,'notice.auto_refused',jsonb_build_object('signal_id',s.id,'reason',reason,'rule',rule));
  perform set_config('prospectos.system_actor','',true);
  return jsonb_build_object('ok',false,'reason',reason);
 end if;
 -- The criteria: the project's own keys, each once; the activity only with a target of the profile, by exact code.
 select coalesce(array_agg(x->>'key'),'{}') into keys from public.icps i, jsonb_array_elements(i.criteria) x
  where i.project_id=s.project_id and i.organization_id=s.organization_id and jsonb_typeof(i.criteria)='array';
 if coalesce(array_length(keys,1),0)=0 then keys:=array['target_fit','need_fit','commercial_signal','contactability']; end if;
 all_keys:=coalesce(p_event_criteria,'{}')||coalesce(p_zone_criteria,'{}')||coalesce(p_activity_criteria,'{}');
 if exists(select 1 from unnest(all_keys) k where not k=any(keys))
    or (select count(*) from unnest(all_keys))<>(select count(distinct k) from unnest(all_keys) k) then
  return jsonb_build_object('ok',false,'reason','CRITERIA_INVALID');
 end if;
 if coalesce(array_length(p_activity_criteria,1),0)>0 then
  target:=p_activity->>'target'; category:=coalesce(p_activity->>'category','ACTIVITY');
  select array(select jsonb_array_elements_text(t->'naf')) into target_naf from jsonb_array_elements(w.targets) t where t->>'key'=target;
  if target is null or target_naf is null or c.naf is null or c.naf !~ '^[0-9]{2}\.[0-9]{2}[A-Z]$'
     or length(coalesce(p_activity->>'label',''))not between 1 and 80
     or (category='ACTIVITY' and not (cardinality(target_naf)=0 or exists(select 1 from unnest(target_naf) n where c.naf like n||'%')))
     or (category='HEAD_OFFICE' and (target<>'tertiaire' or ev_key<>'TRANSFERT' or length(coalesce(p_activity->>'sentence',''))not between 20 and 200))
     or category not in ('ACTIVITY','HEAD_OFFICE') then
   return jsonb_build_object('ok',false,'reason','ACTIVITY_INVALID');
  end if;
 end if;
 -- The proofs, verified automatically: the notice's own words, its date and link; the zone from the notice's address;
 -- the activity from the register.
 perform set_config('prospectos.system_actor',rule,true);
 observed:=coalesce(s.event_date::timestamptz,s.published_at,s.observed_at);
 place:=trim(both ' ' from coalesce(e.postal_code,'')||' '||coalesce(e.commune,''));
 zone_excerpt:='Annonce officielle BODACC'||coalesce(' du '||to_char(e.published_on,'DD/MM/YYYY'),'')||' — '
  ||case when ev_key='TRANSFERT' then 'nouvelle adresse du siège' else 'adresse' end||' : '||place||' — dans la zone enregistrée du projet.';
 act_excerpt:='Registre national des entreprises — SIREN '||pr.siren||' — activité principale (code NAF) : '||coalesce(c.naf,'')||' — '
  ||case when category='HEAD_OFFICE' then (p_activity->>'sentence')||' — classée : bureaux / siège administratif.' else 'cible : '||coalesce(p_activity->>'label','')||'.' end;
 foreach crit in array coalesce(p_event_criteria,'{}') loop
  insert into public.evidence(organization_id,prospect_id,criterion,value,status,source_url,excerpt,observed_at,verification_method,verification_rule)
  values(s.organization_id,s.prospect_id,crit,true,'VERIFIED',s.source_url,s.excerpt,observed,'AUTO_OFFICIAL',rule) returning id into ev;
  evs:=evs||ev;
 end loop;
 foreach crit in array coalesce(p_zone_criteria,'{}') loop
  insert into public.evidence(organization_id,prospect_id,criterion,value,status,source_url,excerpt,observed_at,verification_method,verification_rule)
  values(s.organization_id,s.prospect_id,crit,true,'VERIFIED',s.source_url,zone_excerpt,observed,'AUTO_OFFICIAL',rule) returning id into ev;
  evs:=evs||ev;
 end loop;
 foreach crit in array coalesce(p_activity_criteria,'{}') loop
  insert into public.evidence(organization_id,prospect_id,criterion,value,status,source_url,excerpt,observed_at,verification_method,verification_rule)
  values(s.organization_id,s.prospect_id,crit,true,'VERIFIED','https://annuaire-entreprises.data.gouv.fr/entreprise/'||pr.siren,act_excerpt,c.fetched_at,'AUTO_OFFICIAL',rule)
  returning id into ev;
  evs:=evs||ev;
 end loop;
 reg:=jsonb_build_object('siren',c.siren,'naf',c.naf,'active',c.active,'individual',c.individual,'opposition',c.opposition,'fetched_at',c.fetched_at,
  'event',ev_key,'zone_address',jsonb_build_object('department',e.department,'commune',e.commune,'postal_code',e.postal_code),
  'activity',case when coalesce(array_length(p_activity_criteria,1),0)>0 then p_activity end);
 insert into public.notice_reviews(organization_id,project_id,prospect_id,signal_id,action,evidence_ids,notice,registry,actor_id,actor_kind,rule)
 values(s.organization_id,s.project_id,s.prospect_id,s.id,'CONFIRMED',evs,
  jsonb_build_object('title',s.title,'excerpt',s.excerpt,'source_url',s.source_url,'published_at',s.published_at,'event_date',s.event_date),reg,null,'SYSTEM',rule)
 returning id into review;
 insert into public.events(organization_id,prospect_id,actor_id,kind,payload)
 values(s.organization_id,s.prospect_id,null,'notice.auto_verified',jsonb_build_object('signal_id',s.id,'review_id',review,'evidence_ids',to_jsonb(evs),'rule',rule,'registry',reg));
 perform set_config('prospectos.system_actor','',true);
 return jsonb_build_object('ok',true,'review_id',review,'evidence_ids',to_jsonb(evs),'event',ev_key);
end $$;
revoke all on function public.auto_verify_official_notice(uuid,text[],text[],text[],jsonb) from public,anon,authenticated;
grant execute on function public.auto_verify_official_notice(uuid,text[],text[],text[],jsonb) to service_role;

-- 9. confirm_official_notice (075): the signal row is reviewed only on the very first journal row.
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
 if s.provider is distinct from 'bodacc' or s.source_type is distinct from 'legal_announcement'
    or s.source_url !~ '^https://www\.bodacc\.fr/' or length(trim(coalesce(s.excerpt,'')))=0
    or pr.siren is null or pr.siren !~ '^[0-9]{9}$' or (s.raw_metadata->>'siren') is distinct from pr.siren then
  raise exception 'notice_not_official' using errcode='22023';
 end if;
 select r.action into latest from public.notice_reviews r where r.signal_id=s.id order by r.seq desc limit 1;
 if latest='CONFIRMED' then raise exception 'notice_already_confirmed' using errcode='22023'; end if;
 if latest is null and s.status<>'PENDING_REVIEW' then raise exception 'notice_not_pending' using errcode='22023'; end if;
 select * into c from public.company_cache where siren=pr.siren and fetched_at>now()-prospectos_private.notice_registry_max_age();
 reason:=case when not found then 'UNKNOWN_STATUS' when c.opposition then 'OPPOSED' when c.individual then 'SOLE_TRADER'
  when not c.active then 'CEASED' else pr.registry_exclusion end;
 if reason is not null then
  insert into public.events(organization_id,prospect_id,actor_id,kind,payload)
  values(s.organization_id,s.prospect_id,auth.uid(),'notice.confirm_refused',jsonb_build_object('signal_id',s.id,'reason',reason));
  return jsonb_build_object('ok',false,'reason',reason);
 end if;
 select coalesce(array_agg(x->>'key'),'{}') into keys from public.icps i, jsonb_array_elements(i.criteria) x
  where i.project_id=s.project_id and i.organization_id=s.organization_id and jsonb_typeof(i.criteria)='array';
 if coalesce(array_length(keys,1),0)=0 then keys:=array['target_fit','need_fit','commercial_signal','contactability']; end if;
 if exists(select 1 from unnest(coalesce(p_notice_criteria,'{}')||coalesce(p_registry_criteria,'{}')) k where not k=any(keys))
    or (select count(*) from unnest(coalesce(p_notice_criteria,'{}')||coalesce(p_registry_criteria,'{}')) k)
       <>(select count(distinct k) from unnest(coalesce(p_notice_criteria,'{}')||coalesce(p_registry_criteria,'{}')) k)
    or (coalesce(array_length(p_registry_criteria,1),0)>0 and c.naf is null) then
  raise exception 'notice_criteria_invalid' using errcode='22023';
 end if;
 -- The human verification of the notice: on the very first journal row only (afterwards the signal is locked).
 if s.status='PENDING_REVIEW' and latest is null then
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

-- 10. Outreach (075): a signal confirmed in the journal (person or system) and not revoked may be cited.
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
     and s.prospect_id=new.prospect_id and (s.status='VERIFIED' or prospectos_private.notice_confirmed(s.id))) or prospectos_private.notice_revoked(ref::uuid) then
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

-- 10b. Outreach (027, at creation): the same reading — a signal confirmed in the journal and not revoked may be cited.
create or replace function prospectos_private.guard_outreach_intelligence() returns trigger
language plpgsql security invoker set search_path='' as $$
declare ref text;
begin
 if TG_OP='INSERT' then
  new.created_by:=auth.uid(); new.last_edited_by:=null; new.last_edited_at:=null;
  if new.generated_content is null then new.generated_content:=new.content;
  elsif new.generated_content is distinct from new.content then
   raise exception 'generated_content must equal content when a message is created' using errcode='22023';
  end if;
  if new.style_profile_id is not null and not exists(select 1 from public.outreach_style_profiles s
     where s.id=new.style_profile_id and s.organization_id=new.organization_id and s.user_id=auth.uid()) then
   raise exception 'Invalid style profile reference' using errcode='23503';
  end if;
  for ref in select jsonb_array_elements_text(case when jsonb_typeof(new.public_content_ids)='array' then new.public_content_ids else '[]' end) loop
   if not exists(select 1 from public.prospect_public_content c where c.id=ref::uuid and c.organization_id=new.organization_id
      and c.prospect_id=new.prospect_id and c.status='VERIFIED') then
    raise exception 'Invalid public content reference' using errcode='23503';
   end if;
  end loop;
  for ref in select jsonb_array_elements_text(case when jsonb_typeof(new.signal_ids)='array' then new.signal_ids else '[]' end) loop
   if not exists(select 1 from public.signals s where s.id=ref::uuid and s.organization_id=new.organization_id
      and s.prospect_id=new.prospect_id and (s.status='VERIFIED' or (prospectos_private.notice_confirmed(s.id) and not prospectos_private.notice_revoked(s.id)))) then
    raise exception 'Invalid signal reference' using errcode='23503';
   end if;
  end loop;
  return new;
 end if;
 if new.generated_content is distinct from old.generated_content or new.created_by is distinct from old.created_by
    or new.style_profile_id is distinct from old.style_profile_id or new.angle is distinct from old.angle
    or new.public_content_ids is distinct from old.public_content_ids or new.signal_ids is distinct from old.signal_ids
    or new.evidence_ids is distinct from old.evidence_ids or new.provider is distinct from old.provider
    or new.prospect_id is distinct from old.prospect_id or new.created_at is distinct from old.created_at then
  raise exception 'Outreach provenance is immutable' using errcode='42501';
 end if;
 if new.content is distinct from old.content then
  if old.status='APPROVED' then raise exception 'An approved outreach message is locked' using errcode='42501'; end if;
  new.last_edited_by:=auth.uid(); new.last_edited_at:=now();
 else
  if new.last_edited_by is distinct from old.last_edited_by or new.last_edited_at is distinct from old.last_edited_at then
   raise exception 'Outreach provenance is immutable' using errcode='42501';
  end if;
 end if;
 return new;
end $$;
revoke all on function prospectos_private.guard_outreach_intelligence() from public,anon,authenticated;

-- 11. The morning recap: a project left out by its members.
create or replace function public.set_project_digest(p_project uuid,p_included boolean) returns jsonb
language plpgsql security definer set search_path='' as $$
declare pj public.projects;
begin
 if auth.uid() is null then raise exception 'Not authenticated' using errcode='42501'; end if;
 select * into pj from public.projects where id=p_project for update;
 if not found then raise exception 'Project not found' using errcode='P0002'; end if;
 perform prospectos_private.require_member(pj.organization_id);
 if p_included is null then raise exception 'Invalid request' using errcode='22023'; end if;
 update public.projects set digest_excluded_at=case when p_included then null else coalesce(digest_excluded_at,now()) end where id=pj.id;
 insert into public.events(organization_id,prospect_id,actor_id,kind,payload)
 values(pj.organization_id,null,auth.uid(),case when p_included then 'project.digest_included' else 'project.digest_excluded' end,jsonb_build_object('project_id',pj.id));
 return jsonb_build_object('project_id',pj.id,'included',p_included);
end $$;
revoke all on function public.set_project_digest(uuid,boolean) from public,anon;
grant execute on function public.set_project_digest(uuid,boolean) to authenticated;

create or replace function public.morning_digest_signals(p_user uuid,p_since timestamptz,p_limit int)
returns table(signal_id uuid,project_name text,prospect_name text,signal_type text,title text,excerpt text,source_url text,published_at timestamptz,created_at timestamptz)
language sql stable security definer set search_path='' as $$
 select s.id,pr.name,p.name,s.signal_type,s.title,s.excerpt,s.source_url,s.published_at,s.created_at
 from public.signals s
 join public.prospects p on p.id=s.prospect_id
 join public.projects pr on pr.id=s.project_id
 where p_user is not null and p_since is not null
  and s.organization_id in (select m.organization_id from public.memberships m where m.user_id=p_user)
  and exists(select 1 from public.morning_digest_subscriptions d where d.user_id=p_user and d.enabled)
  and s.status='PENDING_REVIEW' and s.created_at>p_since
  and p.registry_excluded_at is null
  and pr.digest_excluded_at is null
 order by s.created_at desc
 limit least(greatest(coalesce(p_limit,20),1),30)
$$;
revoke all on function public.morning_digest_signals(uuid,timestamptz,int) from public,anon,authenticated;
grant execute on function public.morning_digest_signals(uuid,timestamptz,int) to service_role;

commit;
