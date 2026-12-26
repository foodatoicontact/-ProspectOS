-- Démo « Agence IA, Paris et petite couronne » — remplissage unique (owner decision, 19 Dec. 2026). Applied on 19 Dec. 2026:
-- the script now refuses to run again (demo_fill_already_filled).
-- Runs through .github/workflows/production-data.yml only, as the database role data_runner (docs/DATA_SCRIPTS.md): a dry
-- run first, then the application, each approved by the owner. The runner opens the transaction, gives the figures and
-- writes the line of the audit trail.
--
-- Guards: ONLY the agency demo project (fixed id and trade), refused if it already holds companies. Selection = the rule of
-- watch_counts (077): active, not a sole trader, not opposed to prospecting, activity in the profile's targets, head office
-- in 75/92/93/94, published in the last 30 days; a probable domiciliation left out; no merger. Mix: up to 10
-- creations, 10 takeovers, 5 transfers, one per activity division first. No executive's name is read or stored. Nothing is
-- verified here: the nightly automatic verification (076) checks each notice against the register afterwards.
do $script$
declare
 target constant uuid:='a90037e5-bfac-481f-9c02-717ad6ca8853';
 deps constant text[]:=array['75','92','93','94'];
 target_naf text[]; w_targets jsonb; w_trade text; r record; p uuid;
begin
 if data_runner.demo_project(target) is distinct from target then raise exception 'demo_fill_wrong_project'; end if;
 if exists(select 1 from public.prospects x where x.project_id=target) then raise exception 'demo_fill_already_filled'; end if;
 select w.targets,w.trade_key into w_targets,w_trade from public.watch_profiles w where w.project_id=target;
 if w_trade is distinct from 'agence-ia' then raise exception 'demo_fill_no_profile'; end if;
 target_naf:=array(select distinct n from jsonb_array_elements(w_targets) t,jsonb_array_elements_text(t->'naf') n);

 for r in
  with ev as (
   select e.siren,e.source_id,e.source_url,e.published_on,e.activity,e.department,e.commune,e.address_key,
    case e.kind when 'VENTE_FONDS' then 'REPRISE' when 'TRANSFERT_SIEGE' then 'TRANSFERT' else 'CREATION' end k
   from public.public_events e where e.source='bodacc' and e.status='ACTIVE' and e.kind in ('VENTE_FONDS','TRANSFERT_SIEGE','CREATION')
    and e.published_on>=current_date-30 and e.activity is not null and length(trim(e.activity)) between 3 and 300
  ), z as (
   select ev.k,ev.siren,ev.source_id,ev.source_url,ev.published_on,ev.activity,coalesce(ev.department,c.department) dep,
    coalesce(ev.commune,c.commune) commune,c.name,c.naf,row_number() over (partition by ev.siren order by ev.published_on desc) per_company
   from ev join public.company_cache c on c.siren=ev.siren
   where c.active and not c.individual and not c.opposition and c.name is not null
    and exists(select 1 from unnest(target_naf) n where c.naf like n||'%')
    and coalesce(ev.department,c.department)=any(deps)
    -- The company, not only this notice: one published at a probable domiciliation in the last 30 days is left out for every
    -- event. A notice of sale carries no address: a buyer without any other notice cannot be checked here.
    and not exists(select 1 from public.public_events d where d.siren=c.siren and d.source='bodacc' and d.status='ACTIVE' and d.published_on>=current_date-30
     and data_runner.domiciliation_probable(d.address_key,d.published_on))
  ), ranked as (
   select z.*,row_number() over (partition by z.k,left(z.naf,2) order by z.published_on desc,z.siren) in_division from z where z.per_company=1
  ), ordered as (
   select ranked.*,row_number() over (partition by ranked.k order by ranked.in_division,ranked.published_on desc,ranked.siren) n from ranked
  )
  select * from ordered where n<=case k when 'TRANSFERT' then 5 else 10 end order by k,n
 loop
   insert into public.prospects(organization_id,project_id,name,siren,city) values(data_runner.org(),target,r.name,r.siren,r.commune) returning id into p;
   perform data_runner.save_signals(p,jsonb_build_array(jsonb_build_object(
    'provider','bodacc','source_type','legal_announcement',
    'signal_type',case r.k when 'REPRISE' then 'acquisition' else 'new_site' end,
    'title',case r.k when 'CREATION' then 'Création d’entreprise publiée au BODACC' when 'REPRISE' then 'Reprise de fonds de commerce publiée au BODACC'
     else 'Transfert de siège publié au BODACC' end,
    'excerpt',trim(r.activity),'source_url',r.source_url,
    'event_date',r.published_on::text,'published_at',r.published_on::text,'observed_at',now()::text,
    'event_key','bodacc:'||r.source_id||':'||lower(r.k),
    'content_hash',encode(sha256(convert_to(r.source_id||'|'||r.k,'UTF8')),'hex'),
    'raw_metadata',jsonb_build_object('siren',r.siren,'notice_id',r.source_id,'origin','demo_agence_ia','location',jsonb_build_object('departments',jsonb_build_array(r.dep))))));
 end loop;
end $script$;
