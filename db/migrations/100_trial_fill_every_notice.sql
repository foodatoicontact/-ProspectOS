-- 100 — Remplissage de l'essai : toutes les annonces de la zone (owner decision, 26 Dec. 2026).
--
-- Why: prospectos_private.trial_fill (093) only took the notices that state an activity in 3 to 300 characters. Most
-- head-office moves state none, and a creation often lists more: in 30 days, the Rhône showed 24 companies out of 149.
-- The activity that decides is the register's code, already checked; the notice's text is only quoted.
--
--  1. prospectos_private.trial_fill: the filter on the text is removed. The signal's excerpt stays the notice's own activity
--     when it has one; else it says what the notice states: its date, its event, its address. Nothing is invented.
--  2. The probable domiciliation is judged after the zone and the target: same result, far fewer checks.
-- Same signature, same grants, same order, same limits, same exclusions (opposed, sole trader, ceased, unread, already in the
-- project), same events. Not touched: any table, evidence, quotas, billing, policies, the count of « Votre cible » (077).
-- Rollback: restore prospectos_private.trial_fill from 093.
begin;

create or replace function prospectos_private.trial_fill(p_project uuid,p_limit int,p_origin text) returns jsonb
language plpgsql security definer set search_path='' as $$
declare
 prof public.watch_profiles; t_naf text[]; deps text[]; comms text[]; pcs text[]; evs text[];
 r record; p uuid; added int:=0; by_event jsonb:='{}'::jsonb; seen int; read_n int;
begin
 if p_limit is null or p_limit<1 or p_limit>20 or p_origin not in ('trial_fill','trial_topup') then raise exception 'trial_fill_invalid' using errcode='22023'; end if;
 select * into prof from public.watch_profiles where project_id=p_project;
 if not found then return jsonb_build_object('state','no_profile','added',0); end if;
 t_naf:=array(select distinct n from jsonb_array_elements(prof.targets) t,jsonb_array_elements_text(t->'naf') n);
 deps:=array(select jsonb_array_elements_text(coalesce(prof.zone->'departments','[]'::jsonb)));
 comms:=array(select jsonb_array_elements_text(coalesce(prof.zone->'communes','[]'::jsonb)));
 pcs:=array(select jsonb_array_elements_text(coalesce(prof.zone->'postal_codes','[]'::jsonb)));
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
  ), leads as (
   select 'TRANSFERT'::text k,1 o,ev.* from ev where ev.kind='TRANSFERT_SIEGE'
   union all
   select 'REPRISE',2,ev.* from ev where ev.kind='VENTE_FONDS'
   union all
   select 'CREATION',3,ev.* from ev where ev.kind='CREATION'
  ), found as materialized (
   select l.k,l.o,l.siren,l.source_id,l.source_url,l.published_on,l.activity,l.address_key,l.postal_code,l.commune place,coalesce(l.department,c.department) dep,
    coalesce(l.commune,c.commune) commune,c.name
   from leads l join public.company_cache c on c.siren=l.siren
   where l.k=any(evs) and c.active and not c.individual and not c.opposition and c.name is not null
    and exists(select 1 from unnest(t_naf) n where c.naf like n||'%')
    and (coalesce(l.department,c.department)=any(deps)
     or coalesce(l.department,c.department)||'|'||prospectos_private.fold_commune(coalesce(l.commune,c.commune))=any(comms)
     or l.postal_code=any(pcs))
    and not exists(select 1 from public.prospects x where x.project_id=p_project and x.siren=l.siren)
  ), z as (
   -- The probable domiciliation is judged on the zone's own moves, not on every move of France (093 did, 3 of its 4 seconds).
   select f.*,row_number() over (partition by f.siren order by f.o,f.published_on desc) per_company from found f
    where f.k<>'TRANSFERT' or not prospectos_private.domiciliation_probable(f.address_key,f.published_on)
  )
  select * from z where per_company=1 order by o,published_on desc,siren limit p_limit
 loop
  insert into public.prospects(organization_id,project_id,name,siren,city) values(prof.organization_id,p_project,r.name,r.siren,r.commune) returning id into p;
  perform public.save_signals(p,null,jsonb_build_array(jsonb_build_object(
   'provider','bodacc','source_type','legal_announcement',
   'signal_type',case r.k when 'REPRISE' then 'acquisition' else 'new_site' end,
   'title',case r.k when 'CREATION' then 'Création d’entreprise publiée au BODACC' when 'REPRISE' then 'Reprise de fonds de commerce publiée au BODACC'
    else 'Transfert de siège publié au BODACC' end,
   -- The notice's own words when it gives an activity; else what it states: its date, its event and its address.
   'excerpt',case when length(trim(coalesce(r.activity,'')))>=3 then trim(r.activity) else
    'Annonce officielle BODACC du '||to_char(r.published_on,'DD/MM/YYYY')||' : '||case r.k when 'CREATION' then 'création d’entreprise' when 'REPRISE' then 'reprise d’un fonds de commerce' else 'transfert de siège' end
    ||coalesce(', '||nullif(btrim(coalesce(r.postal_code,'')||' '||coalesce(r.place,'')),''),'')||'.' end,'source_url',r.source_url,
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
commit;
