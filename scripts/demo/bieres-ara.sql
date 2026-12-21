-- Démo « Bières légères, Auvergne-Rhône-Alpes » — création et remplissage unique (owner decision, 20 Dec. 2026).
--
-- For a craft brewer of light beers (Lyon) selling to bars, restaurants and wine shops. Trade: « Brasseurs et
-- fournisseurs de boissons » (fournisseurs-boissons, table v6). Same logic as scripts/demo/outils-internes-normandie.sql:
-- everything is written in the OWNER's name, under RLS; each official BODACC notice is saved by public.save_signals (the
-- app's own function), so the audit trail carries the owner. Nothing is verified here: the nightly automatic
-- verification (076) checks each notice against the register afterwards.
--
-- Guards: refuses if a project with this name already exists in the owner's demo organization; writes nothing outside
-- the project it creates. Selection = the rule of watch_counts (077): active, not a sole trader, not opposed to
-- prospecting, a name, published in the last 30 days, head office in a read department of Auvergne-Rhône-Alpes
-- (01 03 07 15 26 38 42 43 63 69 73 74). Activities by EXACT code (owner): 56.10A restaurants and brasseries, 56.30Z bars
-- and cafés, 47.25Z wine and beverage shops, 47.29Z delicatessens — never 56.10C fast food. Events (owner): takeovers of
-- a business first (up to 20), then creations (up to 10). No transfer, no merger. No executive's name is read or stored.
-- The project is left out of the morning recap (public.set_project_digest, as a member would do it).
--
-- Dry run: the same text with « rollback; » instead of the final « commit; ». Rollback after applying: delete the
-- project (its profile, prospects, signals and evidence cascade).
begin;

do $$
declare
 org constant uuid:='4ea4f313-557b-4bfb-84ac-ea106a06e97b';
 owner constant uuid:='fc671477-63f7-46c6-b0ea-527916458e12';
 demo_name constant text:='Démo, Bières légères, Auvergne-Rhône-Alpes';
 deps constant text[]:=array['01','03','07','15','26','38','42','43','63','69','73','74'];
 codes constant text[]:=array['56.10A','56.30Z','47.25Z','47.29Z'];
 -- Owner decision (21 Dec. 2026), after the dry run: three notices whose declared activity is far from the target despite
 -- their activity code (two tobacco-newsagents, one potato-fritter maker) are left out, by SIREN. No general rule yet.
 excluded constant text[]:=array['419926043','832162960','897985982'];
 target uuid;
begin
 if exists(select 1 from public.projects where organization_id=org and name=demo_name) then raise exception 'demo_fill_already_exists'; end if;

 create temp table demo_pick on commit drop as
 with ev as (
  select e.* from public.public_events e where e.source='bodacc' and e.status='ACTIVE' and e.published_on>=current_date-30
   and e.activity is not null and length(trim(e.activity)) between 3 and 300 and e.kind in ('VENTE_FONDS','CREATION')
 ), z as (
  select case ev.kind when 'VENTE_FONDS' then 'REPRISE' else 'CREATION' end k,ev.siren,ev.source_id,ev.source_url,ev.published_on,ev.activity,
   coalesce(ev.department,c.department) dep,coalesce(ev.commune,c.commune) commune,c.name,c.naf,
   row_number() over (partition by ev.siren order by ev.published_on desc) per_company
  from ev join public.company_cache c on c.siren=ev.siren
  where c.active and not c.individual and not c.opposition and c.name is not null
   and left(c.naf,6)=any(codes) and coalesce(ev.department,c.department)=any(deps)
   and not (ev.siren=any(excluded))
 ), ordered as (
  select z.*,row_number() over (partition by k order by published_on desc) n from z where per_company=1
 )
 select * from ordered where n<=case k when 'REPRISE' then 20 else 10 end;
 grant select on demo_pick to authenticated;

 -- From here on, the owner's identity: RLS and the audit triggers apply as in the app.
 perform set_config('request.jwt.claims',json_build_object('sub',owner,'role','authenticated')::text,true);
 set local role authenticated;
 insert into public.projects(organization_id,name,offer) values(org,demo_name,'') returning id into target;
 insert into public.watch_profiles(project_id,organization_id,trade_key,table_version,source,targets,events,zone,updated_by)
 values(target,org,'fournisseurs-boissons','v6-2026-12-20','PHRASE',
  jsonb_build_array(jsonb_build_object('key','restaurants-bars','naf',jsonb_build_array('56.10A','56.30Z')),
   jsonb_build_object('key','cavistes','naf',jsonb_build_array('47.25Z')),
   jsonb_build_object('key','epiceries-fines','naf',jsonb_build_array('47.29Z'))),
  array['REPRISE','CREATION']::text[],
  jsonb_build_object('communes','[]'::jsonb,'radius_km',0,'departments',to_jsonb(deps),'centre_label',null,'postal_codes','[]'::jsonb),owner);
 perform public.set_project_digest(target,false);
 declare r record; p uuid;
 begin
  for r in select * from demo_pick order by k desc,n loop
   insert into public.prospects(organization_id,project_id,name,siren,city) values(org,target,r.name,r.siren,r.commune) returning id into p;
   perform public.save_signals(p,null,jsonb_build_array(jsonb_build_object(
    'provider','bodacc','source_type','legal_announcement',
    'signal_type',case r.k when 'REPRISE' then 'acquisition' else 'new_site' end,
    'title',case r.k when 'CREATION' then 'Création d’entreprise publiée au BODACC' else 'Reprise de fonds de commerce publiée au BODACC' end,
    'excerpt',trim(r.activity),'source_url',r.source_url,
    'event_date',r.published_on::text,'published_at',r.published_on::text,'observed_at',now()::text,
    'event_key','bodacc:'||r.source_id||':'||lower(r.k),
    'content_hash',encode(sha256(convert_to(r.source_id||'|'||r.k,'UTF8')),'hex'),
    'raw_metadata',jsonb_build_object('siren',r.siren,'notice_id',r.source_id,'origin','demo_bieres_ara','location',jsonb_build_object('departments',jsonb_build_array(r.dep))))));
  end loop;
 end;
 reset role;
end $$;

-- The counts (to report to the owner): by event, by department, and the recap exclusion.
select s.title,count(*) from public.signals s join public.projects p on p.id=s.project_id
 where p.name='Démo, Bières légères, Auvergne-Rhône-Alpes' group by 1 order by 1;
select coalesce(s.raw_metadata->'location'->'departments'->>0,'?') dep,count(*) from public.signals s join public.projects p on p.id=s.project_id
 where p.name='Démo, Bières légères, Auvergne-Rhône-Alpes' group by 1 order by 1;
select p.id,p.digest_excluded_at is not null recap_off from public.projects p where p.name='Démo, Bières légères, Auvergne-Rhône-Alpes';
commit;
