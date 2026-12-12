-- 085 — Zone of the BOAMP watch (owner decision of 12 Dec. 2026, before BOAMP_WATCH_ENABLED is switched on).
--
-- 081 listed a notice when any department it touched was a department of ANY commune of the client's zone: for « 77 and
-- 30 km », a notice in Essonne or Val-de-Marne far from the 30 km was listed with those of Seine-et-Marne. Now:
--  1. a notice whose place of performance gives a postal code (with or without its commune) is in the zone only by the
--     SAME rule as the fiches (src/autoverify/rules.ts inZone): its department is the client's main department, or its
--     postal code is one of the zone's arrondissements (Paris, Lyon, Marseille), or « département|commune » is one of the
--     zone's communes (prospectos_private.fold_commune, 072). A postal code without a commune outside the main department
--     cannot be placed in the zone: it goes to the neighbours;
--  2. a place declared by department only (NUTS, a department's name) is in the zone when it is the main department;
--  3. a notice without any declared place is in the zone when it was published in the main department, with the mention
--     « lieu d'exécution non précisé », after every notice whose place is certain;
--  4. everything else that touches a department of the zone (a commune outside it, a region, a place-less notice published
--     in a neighbouring department) is returned apart, as « neighbours », shown folded under the block. Nothing is hidden,
--     nothing is mixed with the zone; the block's counter counts the zone only.
--
-- boamp_notices.exec_places: the places of performance read next to their postal code ([{cp, dep, commune}], at most 20;
-- null = not read yet — such a row is placed by its department only, never in the zone by a commune). The collector reads
-- those rows again (boamp_places_to_read) and fills it.
--
-- Nothing else changes: no evidence, prospect, billing, entitlement or policy object is touched.
-- Rollback: re-run 081's save_boamp_notices and boamp_for_project; drop function public.boamp_places_to_read(int);
--           drop function prospectos_private.boamp_place_in_zone(jsonb,text[],text,text[],text[],jsonb);
--           alter table public.boamp_notices drop column exec_places.
begin;

alter table public.boamp_notices add column if not exists exec_places jsonb;
alter table public.boamp_notices drop constraint if exists boamp_notices_exec_places_check;
alter table public.boamp_notices add constraint boamp_notices_exec_places_check
 check (exec_places is null or (jsonb_typeof(exec_places)='array' and jsonb_array_length(exec_places)<=20));

create or replace function public.save_boamp_notices(p jsonb) returns jsonb
language plpgsql security definer set search_path='' as $$
declare n int; purged int;
begin
 if jsonb_typeof(p)<>'array' or jsonb_array_length(p)>2000 then raise exception 'boamp_invalid' using errcode='22023'; end if;
 insert into public.boamp_notices as b (idweb,published_on,deadline,title,buyer_org,family,contract_types,departments,place_source,
  pub_departments,trades,corps,lots,source_url,table_version,exec_places)
 select x->>'idweb',(x->>'published_on')::date,(x->>'deadline')::timestamptz,x->>'title',x->>'buyer_org',x->>'family',
  coalesce(array(select jsonb_array_elements_text(x->'contract_types')),'{}'),coalesce(array(select jsonb_array_elements_text(x->'departments')),'{}'),
  x->>'place_source',coalesce(array(select jsonb_array_elements_text(x->'pub_departments')),'{}'),
  array(select jsonb_array_elements_text(x->'trades')),coalesce(array(select jsonb_array_elements_text(x->'corps')),'{}'),
  coalesce(x->'lots','[]'::jsonb),x->>'source_url',x->>'table_version',
  -- Only the three closed keys of a place are kept, whatever the payload carries.
  case when jsonb_typeof(x->'exec_places')='array' then coalesce((select jsonb_agg(jsonb_build_object('cp',e->>'cp','dep',e->>'dep','commune',e->>'commune'))
   from (select e from jsonb_array_elements(x->'exec_places') e where e->>'cp' ~ '^\d{5}$' limit 20) q),'[]'::jsonb) end
 from jsonb_array_elements(p) x
 on conflict (idweb) do update set deadline=excluded.deadline,title=excluded.title,buyer_org=excluded.buyer_org,
  contract_types=excluded.contract_types,departments=excluded.departments,place_source=excluded.place_source,
  pub_departments=excluded.pub_departments,trades=excluded.trades,corps=excluded.corps,lots=excluded.lots,
  table_version=excluded.table_version,exec_places=coalesce(excluded.exec_places,b.exec_places),collected_at=now();
 get diagnostics n=row_count;
 delete from public.boamp_notices where deadline<now()-interval '30 days';
 get diagnostics purged=row_count;
 return jsonb_build_object('saved',n,'purged',purged);
end $$;
revoke all on function public.save_boamp_notices(jsonb) from public,anon,authenticated;
grant execute on function public.save_boamp_notices(jsonb) to service_role;

-- The open notices whose places of performance were stored before 085: the collector reads them again, by idweb.
create or replace function public.boamp_places_to_read(p_limit int) returns text[]
language sql stable security definer set search_path='' as $$
 select coalesce(array(select idweb from public.boamp_notices where exec_places is null and cancelled_on is null and deadline>now()
  order by deadline, idweb limit least(greatest(coalesce(p_limit,0),0),500)),'{}')
$$;
revoke all on function public.boamp_places_to_read(int) from public,anon,authenticated;
grant execute on function public.boamp_places_to_read(int) to service_role;

-- In the zone or not, by the rule of the fiches (see the header). Pure: the notice's places and the profile's zone.
create or replace function prospectos_private.boamp_place_in_zone(p_exec jsonb,p_departments text[],p_source text,
 p_pub text[],p_main text[],p_zone jsonb) returns boolean
language sql immutable set search_path='' as $$
 select case
  when jsonb_typeof(p_exec)='array' and jsonb_array_length(p_exec)>0 then exists(
   select 1 from jsonb_array_elements(p_exec) e
   where e->>'dep'=any(p_main)
    or e->>'cp' in (select jsonb_array_elements_text(coalesce(p_zone->'postal_codes','[]')))
    or (e->>'commune' is not null
     and (e->>'dep')||'|'||prospectos_private.fold_commune(e->>'commune') not in ('75|paris','69|lyon','13|marseille')
     and (e->>'dep')||'|'||prospectos_private.fold_commune(e->>'commune') in (select jsonb_array_elements_text(coalesce(p_zone->'communes','[]')))))
  when p_departments<>'{}' and p_source in ('nuts','departement','code_postal') then p_departments && p_main
  when p_departments<>'{}' then false -- a region: not precise enough for the zone
  else p_pub && p_main
 end
$$;
revoke all on function prospectos_private.boamp_place_in_zone(jsonb,text[],text,text[],text[],jsonb) from public,anon,authenticated;

create or replace function public.boamp_for_project(p_project uuid) returns jsonb
language plpgsql stable security definer set search_path='' as $$
declare org uuid; w record; depts text[]; main text[]; want text[]; zone_rows jsonb; near_rows jsonb;
begin
 select organization_id into org from public.projects where id=p_project;
 if org is null or not prospectos_private.is_member(org) then raise exception 'Project access required' using errcode='42501'; end if;
 select trade_key,zone,boamp_corps into w from public.watch_profiles where project_id=p_project;
 if not found then return jsonb_build_object('supported',false,'reason','NO_PROFILE'); end if;
 if w.trade_key not in ('securite-incendie','nettoyage','courtage-assurance','btp-second-oeuvre') then
  return jsonb_build_object('supported',false,'reason','TRADE'); end if;
 if w.trade_key='btp-second-oeuvre' and coalesce(cardinality(w.boamp_corps),0)=0 then
  return jsonb_build_object('supported',true,'needs_corps',true,'notices','[]'::jsonb,'neighbours','[]'::jsonb); end if;
 want:=case when w.trade_key='btp-second-oeuvre' then w.boamp_corps else null end;
 select coalesce(array(select jsonb_array_elements_text(coalesce(w.zone->'departments','[]'))),'{}') into main;
 select array(select distinct d from (
   select unnest(main) d
   union all select split_part(c,'|',1) from jsonb_array_elements_text(coalesce(w.zone->'communes','[]')) c
   union all select prospectos_private.boamp_postal_department(pc) from jsonb_array_elements_text(coalesce(w.zone->'postal_codes','[]')) pc
  ) z where d is not null and d<>'') into depts;
 with open as (
  select b.*,prospectos_private.boamp_place_in_zone(b.exec_places,b.departments,b.place_source,b.pub_departments,main,w.zone) as in_zone
  from public.boamp_notices b
  where b.cancelled_on is null and b.deadline>now() and w.trade_key=any(b.trades)
   and (want is null or b.corps && want)
   and (b.departments && depts or (b.departments='{}' and b.pub_departments && depts))
 ), card as (
  select o.in_zone,(o.departments='{}') as unplaced,o.deadline,o.idweb,jsonb_build_object('idweb',o.idweb,'title',o.title,'buyer_org',o.buyer_org,
   'published_on',o.published_on,'deadline',o.deadline,'departments',o.departments,'place_known',o.departments<>'{}',
   'place_source',o.place_source,'exec_places',coalesce(o.exec_places,'[]'::jsonb),'pub_departments',o.pub_departments,
   'contract_types',o.contract_types,'corps',o.corps,'lots',o.lots,'source_url',o.source_url,'rectified',o.rectified_on is not null) j
  from open o
 )
 select coalesce((select jsonb_agg(j order by unplaced,deadline,idweb) from (select * from card where in_zone order by unplaced,deadline,idweb limit 30) z),'[]'::jsonb),
        coalesce((select jsonb_agg(j order by unplaced,deadline,idweb) from (select * from card where not in_zone order by unplaced,deadline,idweb limit 30) n),'[]'::jsonb)
 into zone_rows,near_rows;
 return jsonb_build_object('supported',true,'needs_corps',false,'trade',w.trade_key,'corps',to_jsonb(want),'notices',zone_rows,'neighbours',near_rows);
end $$;
revoke all on function public.boamp_for_project(uuid) from public,anon;
grant execute on function public.boamp_for_project(uuid) to authenticated,service_role;

commit;
