-- 098 — Lien de démo « Aujourd'hui » : la raison d'appeler sur chaque fiche (owner decision of 22 Dec. 2026, option 1).
-- The card of a demo said « Correspond à votre cible. » for a company created or that bought a business: read_demo_today (087)
-- did not return the event the verification had confirmed, so the page could not say it — nor why to call.
--
-- public.read_demo_today is re-created from 087 with two changes:
--   1. ONE key more, « confirmations »: for the companies the page already shows, the type of the event the verification
--      CONFIRMED (a creation, a purchase: the ones the page could not say) and the address of its official notice. Nothing
--      else is returned: no reason, no actor, no register record, no person;
--   2. a REVOKED confirmation takes its event off the page (owner request, 23 Dec. 2026) without waiting for the next
--      computation of « Aujourd'hui »: the company whose confirmations were all revoked is left out, and a revoked proof is
--      never quoted — 087 reads as definer, so the member policy of 075 that hides revoked evidence did not apply here.
-- The LATEST review of a notice decides: confirmed again, the company is back. An unknown, expired or revoked link returns
-- nothing, as before. The function stays readable by the server only (service_role).
--
-- Both ways round: the code before this migration ignores the key; the code after it shows today's sentence as long as the
-- key is absent. Nothing is written, no table, column, policy, quota or billing object changes.
--
-- Rollback: re-create public.read_demo_today exactly as in 087 (db/rollbacks/098_demo_today_reason.down.sql). The code needs no change.
begin;

create or replace function public.read_demo_today(p_token_hash text,p_with_tenders boolean default false) returns jsonb
language plpgsql stable security definer set search_path='' as $$
declare s public.demo_shares; pname text; trade text; rows jsonb; prospect_ids uuid[]; notices text[];
 withdrawn uuid[]; revoked_evidence uuid[];
begin
 if p_token_hash is null or p_token_hash !~ '^[0-9a-f]{64}$' then return null; end if;
 select * into s from public.demo_shares d where d.token_hash=p_token_hash and d.revoked_at is null and d.expires_at>now() and d.kind='today';
 if not found then return null; end if;
 select p.name into pname from public.projects p where p.id=s.project_id and p.organization_id=s.organization_id;
 select w.trade_key into trade from public.watch_profiles w where w.project_id=s.project_id and w.organization_id=s.organization_id;
 -- 098: the companies whose confirmations were all revoked, and the proofs of the revoked ones.
 select coalesce(array_agg(w.prospect_id),'{}') into withdrawn from (select l.prospect_id from (
   select distinct on (r.prospect_id,prospectos_private.notice_id_of(g.source_url)) r.prospect_id,r.action
   from public.notice_reviews r join public.signals g on g.id=r.signal_id where r.project_id=s.project_id and r.organization_id=s.organization_id
   order by r.prospect_id,prospectos_private.notice_id_of(g.source_url),r.seq desc) l group by l.prospect_id having not bool_or(l.action='CONFIRMED')) w;
 select coalesce(array_agg(distinct x),'{}') into revoked_evidence from public.notice_reviews r cross join lateral unnest(r.evidence_ids) x
  where r.project_id=s.project_id and r.organization_id=s.organization_id and r.action='REVOKED';
 -- The recommendations « Aujourd'hui » shows, without the write refresh_nba_states would make: a row whose time has passed is
 -- left out; a snoozed row whose time has come is PENDING again.
 select coalesce(jsonb_agg(jsonb_build_object('id',a.id,'project_id',a.project_id,'prospect_id',a.prospect_id,'recommended_action',a.recommended_action,
   'rule',a.rule,'state','PENDING','opportunity_score',a.opportunity_score,'fit_score',a.fit_score,'fit_basis',a.fit_basis,'intent_score',a.intent_score,
   'timing_score',a.timing_score,'freshness_score',a.freshness_score,'evidence_quality_score',a.evidence_quality_score,'primary_kind',a.primary_kind,
   'primary_signal_type',a.primary_signal_type,'primary_evidence_status',a.primary_evidence_status,'signal_age_days',a.signal_age_days,
   'primary_detail',a.primary_detail,'scores',a.scores,'explanation',a.explanation,'computed_at',a.computed_at,
   'prospects',jsonb_build_object('name',q.name,'siren',case when q.siren is null then null else 'known' end))
   order by a.opportunity_score desc,a.prospect_id),'[]'::jsonb),
  coalesce(array_agg(distinct a.prospect_id),'{}')
 into rows,prospect_ids
 from (select * from public.nba_actions x where x.project_id=s.project_id and x.organization_id=s.organization_id
        and (x.state='PENDING' or (x.state='SNOOZED' and x.snoozed_until<=now())) and (x.expires_at is null or x.expires_at>now())
       order by x.opportunity_score desc limit 500) a
 join public.prospects q on q.id=a.prospect_id and q.organization_id=s.organization_id and q.registry_excluded_at is null and not (q.id=any(withdrawn));
 select coalesce(array_agg(distinct prospectos_private.notice_id_of(g.source_url)) filter (where prospectos_private.notice_id_of(g.source_url) is not null),'{}')
 into notices from public.signals g where g.project_id=s.project_id and g.organization_id=s.organization_id and g.provider='bodacc' and g.prospect_id=any(prospect_ids);
 return jsonb_build_object(
  'project',jsonb_build_object('name',pname),'expires_at',s.expires_at,'trade_key',trade,'rows',rows,
  'evidence',coalesce((select jsonb_agg(jsonb_build_object('prospect_id',e.prospect_id,'excerpt',e.excerpt,'source_url',e.source_url,'created_at',e.created_at) order by e.created_at,e.id)
    from public.evidence e where e.organization_id=s.organization_id and e.prospect_id=any(prospect_ids) and e.status='VERIFIED' and e.verification_method='AUTO_OFFICIAL' and not (e.id=any(revoked_evidence))),'[]'::jsonb),
  'transfers',coalesce((select jsonb_object_agg(e.source_id,jsonb_build_object(
    'status',o.status,'source',o.source,
    'former',case when o.status='FOUND' then jsonb_build_object('commune',o.commune,'postal_code',o.postal_code,'department',o.department) end,
    'new',jsonb_build_object('commune',e.commune,'postal_code',e.postal_code,'department',e.department),
    'source_url',o.source_url,'source_published_on',o.source_published_on))
   from public.public_events e join public.transfer_origins o on o.public_event_id=e.id
   where e.source='bodacc' and e.kind='TRANSFERT_SIEGE' and e.source_id=any(notices)),'{}'::jsonb),
  'tenders',case when p_with_tenders then prospectos_private.boamp_feed(s.project_id) else null end,
  -- 098: the latest review of each notice — confirmed: its event and its address; revoked: nothing.
  'confirmations',coalesce((select jsonb_agg(jsonb_build_object('prospect_id',c.prospect_id,'event',c.event,'source_url',c.source_url) order by c.prospect_id,c.source_url)
    from (select distinct on (r.prospect_id,prospectos_private.notice_id_of(g.source_url)) r.prospect_id,r.action,r.registry->>'event' as event,g.source_url
      from public.notice_reviews r join public.signals g on g.id=r.signal_id
      where r.project_id=s.project_id and r.organization_id=s.organization_id and r.prospect_id=any(prospect_ids)
      order by r.prospect_id,prospectos_private.notice_id_of(g.source_url),r.seq desc) c
    where c.action='CONFIRMED' and c.event in ('REPRISE','CREATION') and prospectos_private.notice_id_of(c.source_url) is not null),'[]'::jsonb));
end $$;
revoke all on function public.read_demo_today(text,boolean) from public,anon,authenticated;
grant execute on function public.read_demo_today(text,boolean) to service_role;

commit;
