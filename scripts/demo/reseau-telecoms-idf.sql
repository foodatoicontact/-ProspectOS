-- Démo « Réseau, télécoms et sécurité, Île-de-France » — création et remplissage unique (owner decision, 22 Dec. 2026).
--
-- For an account executive of a network, telecom and IT-security integrator. Trade: « Intégrateurs réseau, télécoms et
-- sécurité » (integrateur-reseau, table v7). Same logic as scripts/demo/outils-internes-normandie.sql: everything is
-- written in the OWNER's name, under RLS; each official BODACC notice is saved by public.save_signals (the app's own
-- function), so the audit trail carries the owner. Nothing is verified here: the nightly automatic verification (076)
-- checks each notice against the register afterwards.
--
-- Guards: refuses if a project with this name already exists in the owner's demo organization; writes nothing outside
-- the project it creates. Selection = the rule of watch_counts (077): active, not a sole trader, not opposed to
-- prospecting, a name, published in the last 30 days, head office in Île-de-France (75 77 78 91 92 93 94 95).
-- Events (owner): head-office transfers only, a probable domiciliation left out. Size (owner): 20 employees or more by
-- the register's band, a company without a known band is left out; the companies of 50 employees or more first (all of
-- them), then the most recent of 20 to 49, 25 in all. No executive's name is read or stored.
-- The project is left out of the morning recap (public.set_project_digest, as a member would do it).
--
-- Dry run: the same text with « rollback; » instead of the final « commit; ». Rollback after applying: delete the
-- project (its profile, prospects, signals and evidence cascade).
begin;

do $$
declare
 org constant uuid:='4ea4f313-557b-4bfb-84ac-ea106a06e97b';
 owner constant uuid:='fc671477-63f7-46c6-b0ea-527916458e12';
 demo_name constant text:='Démo, Réseau, télécoms et sécurité, Île-de-France';
 deps constant text[]:=array['75','77','78','91','92','93','94','95'];
 -- Register bands (Sirene « tranche d'effectif »): 12 = 20-49, 21 = 50-99, 22 = 100-199, 31 and above = 200 or more.
 band_20_49 constant text[]:=array['12'];
 band_50_plus constant text[]:=array['21','22','31','32','41','42','51','52','53'];
 total constant int:=25;
 target uuid;
begin
 if exists(select 1 from public.projects where organization_id=org and name=demo_name) then raise exception 'demo_fill_already_exists'; end if;

 create temp table demo_pick on commit drop as
 with ev as (
  select e.* from public.public_events e where e.source='bodacc' and e.status='ACTIVE' and e.published_on>=current_date-30
   and e.kind='TRANSFERT_SIEGE' and e.activity is not null and length(trim(e.activity)) between 3 and 300
   and not prospectos_private.domiciliation_probable(e.address_key,e.published_on)
 ), z as (
  select ev.siren,ev.source_id,ev.source_url,ev.published_on,ev.activity,
   coalesce(ev.department,c.department) dep,coalesce(ev.commune,c.commune) commune,c.name,c.employee_band band,
   row_number() over (partition by ev.siren order by ev.published_on desc) per_company
  from ev join public.company_cache c on c.siren=ev.siren
  where c.active and not c.individual and not c.opposition and c.name is not null
   and coalesce(ev.department,c.department)=any(deps)
   and (c.employee_band=any(band_50_plus) or c.employee_band=any(band_20_49))
 ), ordered as (
  select z.*,row_number() over (order by (band=any(band_50_plus)) desc,published_on desc,siren) n from z where per_company=1
 )
 select * from ordered where n<=total;
 grant select on demo_pick to authenticated;

 -- From here on, the owner's identity: RLS and the audit triggers apply as in the app.
 perform set_config('request.jwt.claims',json_build_object('sub',owner,'role','authenticated')::text,true);
 set local role authenticated;
 insert into public.projects(organization_id,name,offer) values(org,demo_name,'') returning id into target;
 insert into public.watch_profiles(project_id,organization_id,trade_key,table_version,source,targets,events,zone,updated_by)
 values(target,org,'integrateur-reseau','v7-2026-12-22','PHRASE',
  jsonb_build_array(jsonb_build_object('key','toutes','naf','[]'::jsonb)),
  array['TRANSFERT']::text[],
  jsonb_build_object('communes','[]'::jsonb,'radius_km',0,'departments',to_jsonb(deps),'centre_label',null,'postal_codes','[]'::jsonb),owner);
 perform public.set_project_digest(target,false);
 declare r record; p uuid;
 begin
  for r in select * from demo_pick order by n loop
   insert into public.prospects(organization_id,project_id,name,siren,city) values(org,target,r.name,r.siren,r.commune) returning id into p;
   perform public.save_signals(p,null,jsonb_build_array(jsonb_build_object(
    'provider','bodacc','source_type','legal_announcement','signal_type','new_site',
    'title','Transfert de siège publié au BODACC',
    'excerpt',trim(r.activity),'source_url',r.source_url,
    'event_date',r.published_on::text,'published_at',r.published_on::text,'observed_at',now()::text,
    'event_key','bodacc:'||r.source_id||':transfert',
    'content_hash',encode(sha256(convert_to(r.source_id||'|TRANSFERT','UTF8')),'hex'),
    'raw_metadata',jsonb_build_object('siren',r.siren,'notice_id',r.source_id,'origin','demo_reseau_telecoms_idf','location',jsonb_build_object('departments',jsonb_build_array(r.dep))))));
  end loop;
 end;
 reset role;
end $$;

-- The counts (to report to the owner): by size band, by department, and the recap exclusion. Never a name.
select c.employee_band band,count(*) from public.prospects x join public.projects p on p.id=x.project_id join public.company_cache c on c.siren=x.siren
 where p.name='Démo, Réseau, télécoms et sécurité, Île-de-France' group by 1 order by 1;
select coalesce(s.raw_metadata->'location'->'departments'->>0,'?') dep,count(*) from public.signals s join public.projects p on p.id=s.project_id
 where p.name='Démo, Réseau, télécoms et sécurité, Île-de-France' group by 1 order by 1;
select p.id,p.digest_excluded_at is not null recap_off,(select count(*) from public.signals s where s.project_id=p.id) signals
 from public.projects p where p.name='Démo, Réseau, télécoms et sécurité, Île-de-France';
commit;
