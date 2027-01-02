-- 099 — The whole zone paid for, never a region left aside (owner request, 2 Jan. 2027: « toute la zone payée est prise en
-- compte, avec 2 régions, 5 régions ou la France entière. Jamais de région laissée de côté en silence »).
--
-- Found while testing a watch of two regions: « Aujourd'hui » kept whole regions up to 20 departments and dropped the others; and
-- the two lists took the best announcements of the zone as a whole, so a busy region could take every place.
--  1. prospectos_private.department_region: the region (INSEE code) of a department. The same table as src/discovery/geo-fr.ts
--     and src/domain/billing-catalog.ts (tests/watch-whole-zone-db.mjs compares the 101 departments).
--  2. public.watch_preview (077): 120 departments accepted instead of 20. Nothing else changes.
--  3. prospectos_private.trial_fill (093): when the zone is made of whole departments, its places are given to each region in
--     turn, each region's best first. A zone drawn around a town, or within one region: exactly the order of before.
--  4. public.watch_candidates (095): the Monday list gives its places to each region in turn too. One region: the same list as
--     before. The list stays sorted by priority, its size is unchanged, and places a region cannot fill go to the others.
-- No table, no row, no policy and no right changes: three functions keep their signature, their checks and their grants.
--
-- Rollback: run again watch_preview of 077, trial_fill of 093 and watch_candidates of 095, then
-- drop function prospectos_private.department_region(text).
begin;

create or replace function prospectos_private.department_region(p_department text) returns text
language sql immutable set search_path='' as $$
 select case
  when p_department in ('09','11','12','30','31','32','34','46','48','65','66','81','82') then '76'
  when p_department in ('16','17','19','23','24','33','40','47','64','79','86','87') then '75'
  when p_department in ('01','03','07','15','26','38','42','43','63','69','73','74') then '84'
  when p_department in ('08','10','51','52','54','55','57','67','68','88') then '44'
  when p_department in ('75','77','78','91','92','93','94','95') then '11'
  when p_department in ('21','25','39','58','70','71','89','90') then '27'
  when p_department in ('18','28','36','37','41','45') then '24'
  when p_department in ('04','05','06','13','83','84') then '93'
  when p_department in ('14','27','50','61','76') then '28'
  when p_department in ('02','59','60','62','80') then '32'
  when p_department in ('44','49','53','72','85') then '52'
  when p_department in ('22','29','35','56') then '53'
  when p_department in ('2A','2B') then '94'
  when p_department in ('971') then '01'
  when p_department in ('972') then '02'
  when p_department in ('973') then '03'
  when p_department in ('974') then '04'
  when p_department in ('976') then '06'
 end
$$;
revoke all on function prospectos_private.department_region(text) from public,anon,authenticated,service_role;

create or replace function public.watch_preview(p_project uuid,p_naf text[],p_departments text[],p_communes text[],p_postal_codes text[],p_events text[],p_days int)
returns jsonb language plpgsql stable security definer set search_path='' as $$
declare org uuid; c jsonb;
begin
 select organization_id into org from public.projects where id=p_project;
 if org is null or not prospectos_private.is_member(org) then raise exception 'Project access required' using errcode='42501'; end if;
 if p_days is null or p_days<1 or p_days>90 or p_events is null or cardinality(p_events) not between 1 and 6
  or not (p_events <@ array['REPRISE','CEDANT','FUSION','TRANSFERT','ETABLISSEMENT','CREATION']::text[])
  or cardinality(coalesce(p_naf,'{}'))>200 or cardinality(coalesce(p_departments,'{}'))>120 or cardinality(coalesce(p_communes,'{}'))>3000
  or cardinality(coalesce(p_postal_codes,'{}'))>60 or exists(select 1 from unnest(coalesce(p_postal_codes,'{}')) x where x !~ '^[0-9]{5}$')
  or (cardinality(coalesce(p_departments,'{}'))=0 and cardinality(coalesce(p_communes,'{}'))=0 and cardinality(coalesce(p_postal_codes,'{}'))=0)
 then raise exception 'watch_preview_invalid' using errcode='22023'; end if;
 c:=prospectos_private.watch_counts(p_naf,p_departments,p_communes,p_postal_codes,p_events,p_days);
 return jsonb_build_object('days',p_days,'events',c->'events','total',(c->>'total')::int);
end $$;
revoke all on function public.watch_preview(uuid,text[],text[],text[],text[],text[],int) from public,anon;
grant execute on function public.watch_preview(uuid,text[],text[],text[],text[],text[],int) to authenticated;

create or replace function prospectos_private.trial_fill(p_project uuid,p_limit int,p_origin text) returns jsonb
language plpgsql security definer set search_path='' as $$
declare
 prof public.watch_profiles; t_naf text[]; deps text[]; comms text[]; pcs text[]; evs text[];
 r record; p uuid; added int:=0; by_event jsonb:='{}'::jsonb; seen int; read_n int; whole boolean;
begin
 if p_limit is null or p_limit<1 or p_limit>20 or p_origin not in ('trial_fill','trial_topup') then raise exception 'trial_fill_invalid' using errcode='22023'; end if;
 select * into prof from public.watch_profiles where project_id=p_project;
 if not found then return jsonb_build_object('state','no_profile','added',0); end if;
 t_naf:=array(select distinct n from jsonb_array_elements(prof.targets) t,jsonb_array_elements_text(t->'naf') n);
 deps:=array(select jsonb_array_elements_text(coalesce(prof.zone->'departments','[]'::jsonb)));
 comms:=array(select jsonb_array_elements_text(coalesce(prof.zone->'communes','[]'::jsonb)));
 pcs:=array(select jsonb_array_elements_text(coalesce(prof.zone->'postal_codes','[]'::jsonb)));
 whole:=cardinality(comms)=0 and cardinality(pcs)=0;
 evs:=array(select x from unnest(prof.events) x where x in ('TRANSFERT','REPRISE','CREATION'));
 if cardinality(t_naf)=0 or cardinality(evs)=0 or (cardinality(deps)=0 and cardinality(comms)=0 and cardinality(pcs)=0) then
  return jsonb_build_object('state','no_profile','added',0);
 end if;

 -- The zone's notices these 30 days, and how many the night already read in the register (for the honest message).
 select count(*),count(c.siren) into seen,read_n from public.public_events e left join public.company_cache c on c.siren=e.siren
  where e.source='bodacc' and e.status='ACTIVE' and e.published_on>=current_date-30 and e.kind in ('TRANSFERT_SIEGE','VENTE_FONDS','CREATION')
   and (e.department=any(deps) or e.department||'|'||prospectos_private.fold_commune(e.commune)=any(comms) or e.postal_code=any(pcs));

 for r in
  with ev as (
   select e.* from public.public_events e where e.source='bodacc' and e.status='ACTIVE' and e.published_on>=current_date-30
    and e.activity is not null and length(trim(e.activity)) between 3 and 300
  ), leads as (
   select 'TRANSFERT'::text k,1 o,ev.* from ev where ev.kind='TRANSFERT_SIEGE' and not prospectos_private.domiciliation_probable(ev.address_key,ev.published_on)
   union all
   select 'REPRISE',2,ev.* from ev where ev.kind='VENTE_FONDS'
   union all
   select 'CREATION',3,ev.* from ev where ev.kind='CREATION'
  ), z as (
   select l.k,l.o,l.siren,l.source_id,l.source_url,l.published_on,l.activity,coalesce(l.department,c.department) dep,
    coalesce(l.commune,c.commune) commune,c.name,
    row_number() over (partition by l.siren order by l.o,l.published_on desc) per_company
   from leads l join public.company_cache c on c.siren=l.siren
   where l.k=any(evs) and c.active and not c.individual and not c.opposition and c.name is not null
    and exists(select 1 from unnest(t_naf) n where c.naf like n||'%')
    and (coalesce(l.department,c.department)=any(deps)
     or coalesce(l.department,c.department)||'|'||prospectos_private.fold_commune(coalesce(l.commune,c.commune))=any(comms)
     or l.postal_code=any(pcs))
    and not exists(select 1 from public.prospects x where x.project_id=p_project and x.siren=l.siren)
  ), turns as (
   -- One company of each region, then a second of each… A zone drawn around a town is not split: one single queue, as before.
   select z.*,row_number() over (partition by case when whole then prospectos_private.department_region(z.dep) end order by z.o,z.published_on desc,z.siren) turn
   from z where z.per_company=1
  )
  select * from turns order by turn,o,published_on desc,siren limit p_limit
 loop
  insert into public.prospects(organization_id,project_id,name,siren,city) values(prof.organization_id,p_project,r.name,r.siren,r.commune) returning id into p;
  perform public.save_signals(p,null,jsonb_build_array(jsonb_build_object(
   'provider','bodacc','source_type','legal_announcement',
   'signal_type',case r.k when 'REPRISE' then 'acquisition' else 'new_site' end,
   'title',case r.k when 'CREATION' then 'Création d’entreprise publiée au BODACC' when 'REPRISE' then 'Reprise de fonds de commerce publiée au BODACC'
    else 'Transfert de siège publié au BODACC' end,
   'excerpt',trim(r.activity),'source_url',r.source_url,
   'event_date',r.published_on::text,'published_at',r.published_on::text,'observed_at',now()::text,
   'event_key','bodacc:'||r.source_id||':'||lower(r.k),
   'content_hash',encode(sha256(convert_to(r.source_id||'|'||r.k,'UTF8')),'hex'),
   'raw_metadata',jsonb_build_object('siren',r.siren,'notice_id',r.source_id,'origin',p_origin,'location',jsonb_build_object('departments',jsonb_build_array(r.dep))))));
  added:=added+1;
  by_event:=jsonb_set(by_event,array[r.k],to_jsonb(coalesce((by_event->>r.k)::int,0)+1));
 end loop;
 return jsonb_build_object('state','done','added',added,'by_event',by_event,'zone_notices',seen,'zone_read',read_n);
end $$;
revoke all on function prospectos_private.trial_fill(uuid,int,text) from public,anon,authenticated,service_role;

create or replace function public.watch_candidates(p_watch_id uuid,p_departments text[],p_kinds text[],p_naf_prefixes text[],p_since date,p_limit int)
returns jsonb language plpgsql stable security definer set search_path='' as $$
declare rows jsonb;
begin
 if p_limit is null or p_limit<1 or p_limit>900 or p_since is null or cardinality(p_departments)<1 then
  raise exception 'Invalid candidates request' using errcode='22023'; end if;
 with ev as (
  select e.* from public.public_events e
  where e.published_on>=p_since and e.kind=any(p_kinds) and e.status='ACTIVE'
 ), cand as (
  select distinct on (ev.siren) ev.siren,ev.id event_id,ev.kind,ev.published_on,ev.source_url,ev.activity,
   coalesce(ev.department,c.department) department,coalesce(ev.commune,c.commune) commune,c.name,c.naf,c.employee_band,
   prospectos_private.lead_kind_rank(ev.kind) kind_rank,
   case when ev.kind='TRANSFERT_SIEGE' and prospectos_private.group_transfer(ev.id) then 'GROUP'
    when ev.kind in ('TRANSFERT_SIEGE','CREATION') and prospectos_private.domiciliation_probable(ev.address_key,ev.published_on) then 'DOMICILIATION' end address_flag
  from ev join public.company_cache c on c.siren=ev.siren
  where c.active and not c.individual and not c.opposition and coalesce(ev.department,c.department)=any(p_departments)
   and (cardinality(p_naf_prefixes)=0 or exists (select 1 from unnest(p_naf_prefixes) n where c.naf like n||'%'))
   and not exists (select 1 from public.watch_deliveries d, jsonb_array_elements(d.items) it
    where d.subscription_id=p_watch_id and it->>'siren'=ev.siren)
  order by ev.siren,prospectos_private.lead_kind_rank(ev.kind),ev.published_on desc
 )
 select coalesce(jsonb_agg(jsonb_build_object('siren',x.siren,'event_id',x.event_id,'kind',x.kind,'event_on',x.published_on,'source_url',x.source_url,
   'name',x.name,'naf',x.naf,'employee_band',x.employee_band,'department',x.department,'commune',x.commune,'activity',x.activity,'address_flag',x.address_flag)
   order by x.address_flag is not null,x.kind_rank,x.published_on desc,nullif(x.employee_band,'NN') desc nulls last,x.siren),'[]')
 into rows from (select t.* from (select cand.*,
   row_number() over (partition by prospectos_private.department_region(cand.department) order by address_flag is not null,kind_rank,published_on desc,nullif(employee_band,'NN') desc nulls last,siren) turn from cand) t
  order by turn,address_flag is not null,kind_rank,published_on desc,nullif(employee_band,'NN') desc nulls last,siren limit p_limit) x;
 return rows;
end $$;
revoke all on function public.watch_candidates(uuid,text[],text[],text[],date,int) from public,anon,authenticated;
grant execute on function public.watch_candidates(uuid,text[],text[],text[],date,int) to service_role;

commit;
