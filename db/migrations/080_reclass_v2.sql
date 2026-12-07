-- 080 — Table v2 and the correction of automatic proofs classified under the former rules (owner decisions, 7 Dec. 2026).
-- (078 is reserved for app_failures, 079 for the former address of a head-office move.)
--
-- 1. Table v2, for every trade (src/onboarding/target-table.ts TABLE_RECLASS, src/autoverify/rules.ts), checked again here:
--    - bakeries-pastry shops (10.71C, 10.71D) are shops open to the public: target « boulangeries », else « commerces »,
--      else « toutes les sociétés »; never « industrie » nor another target;
--    - distance selling (47.91A, 47.91B) is never a priority target: category DISTANCE_SELLING, the office target
--      (« bureaux / entrepôt »), else « toutes les sociétés ».
--    And (#154) a moved head office declared 70.10Z is « bureaux / siège administratif » (HEAD_OFFICE, already accepted).
--    New automatic proofs carry the rule OFFICIAL_NOTICE_V2; a V1 proof keeps its rule.
-- 2. public.revoke_auto_notice(project, signal, reason) — server only (service_role), on ONE project:
--    - only a notice whose latest row is a CONFIRMED by the SYSTEM, whose every proof is AUTO_OFFICIAL, and that no person
--      ever reviewed (a person's confirmation or revocation is never touched);
--    - the reason from a closed list (prospectos_private.system_revoke_reasons(): 'reclassement_regle_v2'), never free text;
--    - once per notice and reason;
--    - append-only: a NEW journal row REVOKED (actor SYSTEM, no person) naming the proofs it withdraws, and one audit event
--      notice.auto_revoked. No proof is updated or deleted: each stays identical, byte for byte (075 locks and RLS).
-- 3. auto_verify_official_notice: a notice revoked by the system for a closed reason may be verified again (new journal
--    row, NEW proofs, one audit event notice.auto_verified naming the revocation) — never one a person reviewed.
-- Nothing else changes: no billing, no policy, no person's proof, no other function.
--
-- Rollback: re-apply 076 section 8 (auto_verify_official_notice, rule V1, no re-verification), drop function
-- public.revoke_auto_notice(uuid,uuid,text) and prospectos_private.system_revoke_reasons(), restore the constraint
-- notice_reviews_actor_check of 076 (only possible while no SYSTEM REVOKED row exists: the journal is append-only).
begin;

-- The closed list of the system's revocation reasons.
create or replace function prospectos_private.system_revoke_reasons() returns text[]
language sql immutable set search_path='' as $$ select array['reclassement_regle_v2']::text[] $$;
revoke all on function prospectos_private.system_revoke_reasons() from public,anon,authenticated;

-- The journal: a revocation by the system, with a closed reason and no person.
alter table public.notice_reviews drop constraint if exists notice_reviews_actor_check;
alter table public.notice_reviews add constraint notice_reviews_actor_check check (
 (actor_kind='PERSON' and actor_id is not null and rule is null)
 or (actor_kind='SYSTEM' and action='CONFIRMED' and actor_id is null and rule ~ '^[A-Z0-9_]{1,40}$')
 or (actor_kind='SYSTEM' and action='REVOKED' and actor_id is null and rule ~ '^[A-Z0-9_]{1,40}$' and reason in ('reclassement_regle_v2')));

create or replace function public.revoke_auto_notice(p_project_id uuid,p_signal_id uuid,p_reason text)
returns jsonb language plpgsql security definer set search_path='' as $$
declare s public.signals; last public.notice_reviews; review uuid;
begin
 if p_reason is null or not p_reason=any(prospectos_private.system_revoke_reasons()) then
  return jsonb_build_object('ok',false,'reason','REASON_INVALID'); end if;
 select * into s from public.signals where id=p_signal_id and project_id=p_project_id for update;
 if not found then return jsonb_build_object('ok',false,'reason','NOT_FOUND'); end if;
 if exists(select 1 from public.notice_reviews r where r.signal_id=s.id and r.actor_kind<>'SYSTEM') then
  return jsonb_build_object('ok',false,'reason','REVIEWED_BY_A_PERSON'); end if;
 if exists(select 1 from public.notice_reviews r where r.signal_id=s.id and r.action='REVOKED' and r.reason=p_reason) then
  return jsonb_build_object('ok',false,'reason','ALREADY_REVOKED'); end if;
 select * into last from public.notice_reviews r where r.signal_id=s.id order by r.seq desc limit 1 for update;
 if not found or last.action<>'CONFIRMED' or last.actor_kind<>'SYSTEM' then
  return jsonb_build_object('ok',false,'reason','NOT_AUTO_CONFIRMED'); end if;
 if cardinality(last.evidence_ids)=0 or exists(select 1 from unnest(last.evidence_ids) x where not exists(
    select 1 from public.evidence e where e.id=x and e.organization_id=s.organization_id and e.verification_method='AUTO_OFFICIAL')) then
  return jsonb_build_object('ok',false,'reason','NOT_AUTO_CONFIRMED'); end if;
 insert into public.notice_reviews(organization_id,project_id,prospect_id,signal_id,action,evidence_ids,revokes,reason,actor_id,actor_kind,rule)
 values(s.organization_id,s.project_id,s.prospect_id,s.id,'REVOKED',last.evidence_ids,last.id,p_reason,null,'SYSTEM',last.rule) returning id into review;
 insert into public.events(organization_id,prospect_id,actor_id,kind,payload)
 values(s.organization_id,s.prospect_id,null,'notice.auto_revoked',jsonb_build_object('signal_id',s.id,'review_id',review,'revokes',last.id,
  'evidence_ids',to_jsonb(last.evidence_ids),'reason',p_reason,'rule',last.rule));
 return jsonb_build_object('ok',true,'review_id',review,'evidence_ids',to_jsonb(last.evidence_ids));
end $$;
revoke all on function public.revoke_auto_notice(uuid,uuid,text) from public,anon,authenticated;
grant execute on function public.revoke_auto_notice(uuid,uuid,text) to service_role;

create or replace function public.auto_verify_official_notice(p_signal_id uuid,p_event_criteria text[] default '{}',
 p_zone_criteria text[] default '{}',p_activity_criteria text[] default '{}',p_activity jsonb default null)
returns jsonb language plpgsql security definer set search_path='' as $$
declare rule constant text:='OFFICIAL_NOTICE_V2';
 s public.signals; pr public.prospects; c public.company_cache; e public.public_events; w public.watch_profiles;
 notice_id text; ev_key text; reason text; keys text[]; all_keys text[]; target text; target_naf text[]; category text;
 crit text; ev uuid; evs uuid[]:='{}'; review uuid; observed timestamptz; reg jsonb; place text; zone_excerpt text; act_excerpt text;
 last public.notice_reviews; shop boolean; distance boolean; act_ok boolean;
begin
 select * into s from public.signals where id=p_signal_id for update;
 if not found then return jsonb_build_object('ok',false,'reason','NOT_FOUND'); end if;
 select * into pr from public.prospects where id=s.prospect_id and organization_id=s.organization_id;
 -- 6. Nobody reviewed it before; still to verify. 080: or its latest row is a reclassification by the system (a closed
 --    reason) and no person ever reviewed it — a person's decision is never overridden.
 select * into last from public.notice_reviews r where r.signal_id=s.id order by r.seq desc limit 1;
 if found and not (last.action='REVOKED' and last.actor_kind='SYSTEM' and last.reason=any(prospectos_private.system_revoke_reasons())
    and not exists(select 1 from public.notice_reviews r where r.signal_id=s.id and r.actor_kind<>'SYSTEM')) then
  return jsonb_build_object('ok',false,'reason','ALREADY_REVIEWED');
 end if;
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
  -- Table v2 (080): bakeries-pastry shops are shops (« boulangeries », else « commerces », else « toutes »), never another
  -- target; distance selling is never a priority target (DISTANCE_SELLING: the office target, else « toutes »).
  shop:=c.naf in ('10.71C','10.71D'); distance:=c.naf in ('47.91A','47.91B');
  act_ok:=case category
   when 'ACTIVITY' then not distance and case when shop then target in ('boulangeries','commerces') or cardinality(target_naf)=0
    else cardinality(target_naf)=0 or exists(select 1 from unnest(target_naf) n where c.naf like n||'%') end
   when 'DISTANCE_SELLING' then distance and (target='tertiaire' or cardinality(target_naf)=0)
   when 'HEAD_OFFICE' then target='tertiaire' and ev_key='TRANSFERT' and length(coalesce(p_activity->>'sentence','')) between 20 and 200
   else false end;
  if target is null or target_naf is null or c.naf is null or c.naf !~ '^[0-9]{2}\.[0-9]{2}[A-Z]$'
     or length(coalesce(p_activity->>'label',''))not between 1 and 80 or not coalesce(act_ok,false) then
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
  ||case when category='HEAD_OFFICE' then (p_activity->>'sentence')||' — classée : bureaux / siège administratif.'
   when category='DISTANCE_SELLING' then 'vente à distance — classée en cible secondaire : bureaux / entrepôt.'
   else 'cible : '||coalesce(p_activity->>'label','')||'.' end;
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
 values(s.organization_id,s.prospect_id,null,'notice.auto_verified',jsonb_build_object('signal_id',s.id,'review_id',review,'evidence_ids',to_jsonb(evs),'rule',rule,'registry',reg)
  ||case when last.id is not null then jsonb_build_object('after_revocation',last.id,'revocation_reason',last.reason) else '{}'::jsonb end);
 perform set_config('prospectos.system_actor','',true);
 return jsonb_build_object('ok',true,'review_id',review,'evidence_ids',to_jsonb(evs),'event',ev_key);
end $$;
revoke all on function public.auto_verify_official_notice(uuid,text[],text[],text[],jsonb) from public,anon,authenticated;
grant execute on function public.auto_verify_official_notice(uuid,text[],text[],text[],jsonb) to service_role;

commit;
