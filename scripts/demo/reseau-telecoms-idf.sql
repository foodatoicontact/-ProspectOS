-- Démo « Réseau, télécoms et sécurité, Île-de-France » — création et remplissage unique (owner decisions of 22 Dec. 2026).
-- Runs through .github/workflows/production-data.yml only, as the database role data_runner (docs/DATA_SCRIPTS.md): a dry
-- run first, then the application, each approved by the owner. The runner opens the transaction, gives the figures and
-- writes the line of the audit trail.
--
-- For an account executive of a network, telecom and IT-security integrator. Trade: « Intégrateurs réseau, télécoms et
-- sécurité » (integrateur-reseau).
-- Guards: refused if a demo with this name already exists; writes nothing outside the project it creates. Selection = the
-- rule of watch_counts (077): active, not a sole trader, not opposed to prospecting, a name, published in the last 30 days,
-- head office in Île-de-France. Head-office transfers only, a probable domiciliation left out. Size (owner): 20 employees or
-- more by the register's band, a company without a known band is left out; those of 50 or more first, then the most recent
-- of 20 to 49, 25 in all. No executive's name is read or stored. The project never sends the morning recap. Nothing is
-- verified here: the nightly automatic verification (076) checks each notice against the register afterwards.
do $script$
declare
 demo_name constant text:='Démo, Réseau, télécoms et sécurité, Île-de-France';
 deps constant text[]:=array['75','77','78','91','92','93','94','95'];
 -- Register bands (Sirene « tranche d'effectif »): 12 = 20-49, 21 = 50-99, 22 = 100-199, 31 and above = 200 or more.
 band_20_49 constant text:='12';
 band_50_plus constant text[]:=array['21','22','31','32','41','42','51','52','53'];
 total constant int:=25;
 target uuid; r record; p uuid;
begin
 if exists(select 1 from public.projects x where x.name=demo_name) then raise exception 'demo_fill_already_exists'; end if;
 insert into public.projects(organization_id,name,offer,is_demo) values(data_runner.org(),demo_name,'',true) returning id into target;
 insert into public.watch_profiles(project_id,organization_id,trade_key,table_version,source,targets,events,zone,updated_by)
 values(target,data_runner.org(),'integrateur-reseau','v10-2026-12-23','PHRASE',
  jsonb_build_array(jsonb_build_object('key','toutes','naf','[]'::jsonb)),array['TRANSFERT']::text[],
  jsonb_build_object('communes','[]'::jsonb,'radius_km',0,'departments',to_jsonb(deps),'centre_label',null,'postal_codes','[]'::jsonb),data_runner.actor());
 perform data_runner.exclude_from_digest(target);
 for r in
  with z as (
   select 'TRANSFERT'::text k,e.siren,e.source_id,e.source_url,e.published_on,e.activity,coalesce(e.department,c.department) dep,
    coalesce(e.commune,c.commune) commune,c.name,c.employee_band band,row_number() over (partition by e.siren order by e.published_on desc) per_company
   from public.public_events e join public.company_cache c on c.siren=e.siren
   where e.source='bodacc' and e.status='ACTIVE' and e.kind='TRANSFERT_SIEGE' and e.published_on>=current_date-30
    and e.activity is not null and length(trim(e.activity)) between 3 and 300
    and c.active and not c.individual and not c.opposition and c.name is not null
    and coalesce(e.department,c.department)=any(deps) and (c.employee_band=band_20_49 or c.employee_band=any(band_50_plus))
    -- The company, not only this notice: one published at a probable domiciliation in the last 30 days is left out for every
    -- event. A notice of sale carries no address: a buyer without any other notice cannot be checked here.
    and not exists(select 1 from public.public_events d where d.siren=c.siren and d.source='bodacc' and d.status='ACTIVE' and d.published_on>=current_date-30
     and data_runner.domiciliation_probable(d.address_key,d.published_on))
  ), ordered as (
   select z.*,row_number() over (order by (z.band=any(band_50_plus)) desc,z.published_on desc,z.siren) n from z where z.per_company=1
  )
  select * from ordered where n<=total order by n
 loop
   insert into public.prospects(organization_id,project_id,name,siren,city) values(data_runner.org(),target,r.name,r.siren,r.commune) returning id into p;
   perform data_runner.save_signals(p,jsonb_build_array(jsonb_build_object(
    'provider','bodacc','source_type','legal_announcement',
    'signal_type','new_site',
    'title','Transfert de siège publié au BODACC',
    'excerpt',trim(r.activity),'source_url',r.source_url,
    'event_date',r.published_on::text,'published_at',r.published_on::text,'observed_at',now()::text,
    'event_key','bodacc:'||r.source_id||':'||lower(r.k),
    'content_hash',encode(sha256(convert_to(r.source_id||'|'||r.k,'UTF8')),'hex'),
    'raw_metadata',jsonb_build_object('siren',r.siren,'notice_id',r.source_id,'origin','demo_reseau_telecoms_idf','location',jsonb_build_object('departments',jsonb_build_array(r.dep))))));
 end loop;
end $script$;
