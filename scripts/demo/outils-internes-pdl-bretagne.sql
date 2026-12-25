-- Démo « Outils internes et applis web, Pays de la Loire et Bretagne » — création et remplissage unique (owner decision,
-- 20 Dec. 2026: the same demo as Normandy once these two regions have at least 15 read and contactable companies; reached
-- on 23 Dec. 2026). Same trade, same target sentence, same mix; only the zone changes.
--
-- For a freelance developer of internal tools and web apps (SMEs, remote). Trade: « Agence digitale et IA » (agence-ia,
-- table v4), the closest one: its « why now » sentences speak of tools and process, not of a website and Google listing.
-- Same logic as scripts/demo/agence-ia-fill.sql: everything is written in the OWNER's name, under RLS; each official
-- BODACC notice is saved by public.save_signals (the app's own function), so the audit trail carries the owner. Nothing is
-- verified here: the nightly automatic verification (076) checks each notice against the register afterwards.
--
-- Guards: refuses if a project with this name already exists in the owner's demo organization; writes nothing outside
-- the project it creates. Selection = the rule of watch_counts (077): active, not a sole trader, not opposed to
-- prospecting, activity in the profile's targets, head office in 44/49/53/72/85 and 22/29/35/56, published in the last 30 days;
-- transfers of a probable domiciliation left out. Mix (owner): takeovers first (up to 12), then transfers (up to 8), a
-- few creations (up to 5); one per activity division first (variety). No merger. No executive's name is read or stored.
-- The project is left out of the morning recap (public.set_project_digest, as a member would do it).
--
-- Dry run: the same text with « rollback; » instead of the final « commit; ». Rollback after applying: delete the
-- project (its profile, prospects, signals and evidence cascade).
begin;

do $$
declare
 org constant uuid:='4ea4f313-557b-4bfb-84ac-ea106a06e97b';
 owner constant uuid:='fc671477-63f7-46c6-b0ea-527916458e12';
 demo_name constant text:='Démo, Outils internes et applis web, Pays de la Loire et Bretagne';
 src public.watch_profiles; target uuid; target_naf text[];
begin
 if exists(select 1 from public.projects where organization_id=org and name=demo_name) then raise exception 'demo_fill_already_exists'; end if;
 -- The targets of the agence-ia trade, copied from the existing agency demo profile (same table version).
 select * into src from public.watch_profiles where project_id='a90037e5-bfac-481f-9c02-717ad6ca8853';
 if not found or src.trade_key<>'agence-ia' or src.organization_id<>org then raise exception 'demo_fill_no_source_profile'; end if;
 target_naf:=array(select distinct n from jsonb_array_elements(src.targets) t,jsonb_array_elements_text(t->'naf') n);

 create temp table demo_pick on commit drop as
 with ev as (
  select e.* from public.public_events e where e.source='bodacc' and e.status='ACTIVE' and e.published_on>=current_date-30
   and e.activity is not null and length(trim(e.activity)) between 3 and 300
 ), leads as (
  select 'REPRISE'::text k,ev.* from ev where ev.kind='VENTE_FONDS'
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
   and coalesce(l.department,c.department)=any(array['44','49','53','72','85','22','29','35','56'])
 ), ranked as (
  select z.*,row_number() over (partition by k,left(naf,2) order by published_on desc) in_division from z where per_company=1
 ), ordered as (
  select r.*,row_number() over (partition by k order by in_division,published_on desc) n from ranked r
 )
 select * from ordered where n<=case k when 'REPRISE' then 12 when 'TRANSFERT' then 8 else 5 end;
 grant select on demo_pick to authenticated;

 -- From here on, the owner's identity: RLS and the audit triggers apply as in the app.
 perform set_config('request.jwt.claims',json_build_object('sub',owner,'role','authenticated')::text,true);
 set local role authenticated;
 insert into public.projects(organization_id,name,offer) values(org,demo_name,'') returning id into target;
 insert into public.watch_profiles(project_id,organization_id,trade_key,table_version,source,targets,events,zone,updated_by)
 values(target,org,'agence-ia',src.table_version,src.source,src.targets,src.events,
  jsonb_build_object('communes','[]'::jsonb,'radius_km',0,'departments',jsonb_build_array('44','49','53','72','85','22','29','35','56'),'centre_label',null,'postal_codes','[]'::jsonb),owner);
 perform public.set_project_digest(target,false);
 declare r record; p uuid;
 begin
  for r in select * from demo_pick order by k,n loop
   insert into public.prospects(organization_id,project_id,name,siren,city) values(org,target,r.name,r.siren,r.commune) returning id into p;
   perform public.save_signals(p,null,jsonb_build_array(jsonb_build_object(
    'provider','bodacc','source_type','legal_announcement',
    'signal_type',case r.k when 'REPRISE' then 'acquisition' else 'new_site' end,
    'title',case r.k when 'CREATION' then 'Création d’entreprise publiée au BODACC' when 'REPRISE' then 'Reprise de fonds de commerce publiée au BODACC'
     else 'Transfert de siège publié au BODACC' end,
    'excerpt',trim(r.activity),'source_url',r.source_url,
    'event_date',r.published_on::text,'published_at',r.published_on::text,'observed_at',now()::text,
    'event_key','bodacc:'||r.source_id||':'||lower(r.k),
    'content_hash',encode(sha256(convert_to(r.source_id||'|'||r.k,'UTF8')),'hex'),
    'raw_metadata',jsonb_build_object('siren',r.siren,'notice_id',r.source_id,'origin','demo_outils_internes_normandie','location',jsonb_build_object('departments',jsonb_build_array(r.dep))))));
  end loop;
 end;
 reset role;
end $$;

-- The counts (to report to the owner): by event, by department, and the recap exclusion.
select s.title,count(*) from public.signals s join public.projects p on p.id=s.project_id
 where p.name='Démo, Outils internes et applis web, Pays de la Loire et Bretagne' group by 1 order by 1;
select coalesce(s.raw_metadata->'location'->'departments'->>0,'?') dep,count(*) from public.signals s join public.projects p on p.id=s.project_id
 where p.name='Démo, Outils internes et applis web, Pays de la Loire et Bretagne' group by 1 order by 1;
select p.id,p.digest_excluded_at is not null recap_off from public.projects p where p.name='Démo, Outils internes et applis web, Pays de la Loire et Bretagne';
commit;
