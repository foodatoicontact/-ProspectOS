-- Démo « Agence IA, Paris et petite couronne » — remplissage unique (owner decision, 19 Dec. 2026).
--
-- Same logic as the Seine-et-Marne demo of 6 Dec. 2026: the companies are created in the OWNER's name, under RLS, and each
-- official BODACC notice is saved by public.save_signals — the very function the app uses — so the audit trail
-- (prospects.insert, signals.saved) carries the owner as actor. Nothing is verified here: the automatic verification
-- (/api/cron/auto-verify, migration 076) checks each notice against the register afterwards, as for any client.
--
-- Guards: runs ONLY on the agency demo project (fixed id AND name), refuses if the project already holds companies, and
-- writes nothing outside that project. Selection = the rule of watch_counts (077): active, not a sole trader, not opposed
-- to prospecting, activity in the profile's targets, head office in 75/92/93/94, published in the last 30 days; transfers
-- of a probable domiciliation left out; a merger only for the absorbing company. Mix: ~10 creations, ~10 takeovers,
-- 5 transfers, every merger available, one per activity division first (variety). No executive's name is read or stored.
--
-- Run once, in one transaction (statement by statement through the Supabase SQL editor or the Supabase tool), then check
-- the counts it returns. Rollback: delete the project's prospects (their signals and evidence cascade).
begin;

do $$
declare
 target constant uuid:='a90037e5-bfac-481f-9c02-717ad6ca8853';
 owner constant uuid:='fc671477-63f7-46c6-b0ea-527916458e12';
 pj public.projects; w public.watch_profiles; target_naf text[];
begin
 select * into pj from public.projects where id=target;
 if not found or pj.name<>'Démo, Agence IA, Paris et 30 km' then raise exception 'demo_fill_wrong_project'; end if;
 if exists(select 1 from public.prospects where project_id=target) then raise exception 'demo_fill_already_filled'; end if;
 select * into w from public.watch_profiles where project_id=target;
 if not found or w.trade_key<>'agence-ia' then raise exception 'demo_fill_no_profile'; end if;
 target_naf:=array(select distinct n from jsonb_array_elements(w.targets) t,jsonb_array_elements_text(t->'naf') n);

 create temp table demo_pick on commit drop as
 with ev as (
  select e.* from public.public_events e where e.source='bodacc' and e.status='ACTIVE' and e.published_on>=current_date-30
   and e.activity is not null and length(trim(e.activity)) between 3 and 300
 ), absorbed as (
  select distinct e.seller_siren s from public.public_events e where e.kind in ('FUSION','APPORT') and e.seller_siren is not null
 ), leads as (
  select 'REPRISE'::text k,ev.* from ev where ev.kind='VENTE_FONDS'
  union all
  select 'FUSION',ev.* from ev where ev.kind='FUSION' and ev.seller_kind='PM' and ev.seller_siren is not null and ev.seller_siren<>ev.siren
   and not exists(select 1 from absorbed a where a.s=ev.siren)
  union all
  select 'TRANSFERT',ev.* from ev where ev.kind='TRANSFERT_SIEGE' and not prospectos_private.domiciliation_probable(ev.address_key,ev.published_on)
  union all
  select 'CREATION',ev.* from ev where ev.kind='CREATION'
 ), z as (
  select l.k,l.siren,l.source_id,l.source_url,l.published_on,l.activity,coalesce(l.department,c.department) dep,
   coalesce(l.commune,c.commune) commune,c.name,c.naf,
   row_number() over (partition by l.siren order by l.published_on desc) per_company
  from leads l join public.company_cache c on c.siren=l.siren
  where c.active and not c.individual and not c.opposition and c.name is not null
   and exists(select 1 from unnest(target_naf) n where c.naf like n||'%')
   and coalesce(l.department,c.department)=any(array['75','92','93','94'])
 ), ranked as (
  select z.*,row_number() over (partition by k,left(naf,2) order by published_on desc) in_division from z where per_company=1
 ), ordered as (
  select r.*,row_number() over (partition by k order by in_division,published_on desc) n from ranked r
 )
 select * from ordered where n<=case k when 'CREATION' then 10 when 'REPRISE' then 10 when 'TRANSFERT' then 5 else 20 end;
 grant select on demo_pick to authenticated;

 -- From here on, the owner's identity: RLS and the audit triggers apply as in the app.
 perform set_config('request.jwt.claims',json_build_object('sub',owner,'role','authenticated')::text,true);
 set local role authenticated;
 declare r record; p uuid;
 begin
  for r in select * from demo_pick order by k,n loop
   insert into public.prospects(organization_id,project_id,name,siren,city) values(pj.organization_id,target,r.name,r.siren,r.commune) returning id into p;
   perform public.save_signals(p,null,jsonb_build_array(jsonb_build_object(
    'provider','bodacc','source_type','legal_announcement',
    'signal_type',case r.k when 'REPRISE' then 'acquisition' when 'FUSION' then 'acquisition' else 'new_site' end,
    'title',case r.k when 'CREATION' then 'Création d’entreprise publiée au BODACC' when 'REPRISE' then 'Reprise de fonds de commerce publiée au BODACC'
     when 'TRANSFERT' then 'Transfert de siège publié au BODACC' else 'Fusion (société absorbante) publiée au BODACC' end,
    'excerpt',trim(r.activity),'source_url',r.source_url,
    'event_date',r.published_on::text,'published_at',r.published_on::text,'observed_at',now()::text,
    'event_key','bodacc:'||r.source_id||':'||lower(r.k),
    'content_hash',encode(sha256(convert_to(r.source_id||'|'||r.k,'UTF8')),'hex'),
    'raw_metadata',jsonb_build_object('siren',r.siren,'notice_id',r.source_id,'origin','demo_agence_ia','location',jsonb_build_object('departments',jsonb_build_array(r.dep))))));
  end loop;
 end;
 reset role;
end $$;

-- The counts, by event (to report to the owner).
select s.title,count(*) from public.signals s where s.project_id='a90037e5-bfac-481f-9c02-717ad6ca8853' group by 1 order by 1;
commit;
