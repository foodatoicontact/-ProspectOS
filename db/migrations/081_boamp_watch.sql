-- 081 — Veille des marchés publics BOAMP (table BOAMP v1, owner decisions of 7 and 12 Dec. 2026).
--
-- The BOAMP (DILA, Licence Ouverte) publishes about 300 calls for tenders a day. Twice a day at most, the server reads the
-- new ones (src/tenders/collect.ts), keeps those that belong to one of the four trades of the table (fire safety, cleaning,
-- insurance brokerage, building works matched lot by lot: src/tenders/table.ts) and stores a CLOSED list of fields:
--   idweb, published_on, deadline, title, buyer_org (an organisation's name — never a person, a phone or an e-mail: the
--   raw notice is read in memory and dropped), family, contract_types, departments (the place of performance as the notice
--   declares it, never the buyer's address; empty = not declared), place_source, pub_departments (where the notice
--   was published), trades, corps, lots, source_url (the official notice), table_version, cancelled_on / rectified_on
--   (an ANNULATION or a RECTIFICATIF published later), collected_at.
--
-- 1. public.boamp_notices: server only (RLS on, no policy, no grant to a browser role), like public_events (045).
-- 2. public.save_boamp_notices(jsonb) / public.mark_boamp_links(text[],text[]): service_role only. Saving also deletes
--    the notices closed for more than 30 days: nothing is kept once it is useless.
-- 3. watch_profiles.boamp_corps: the trades of the building a BTP client chose on the confirmation screen (pre-selected
--    from its activity code and its site, editable). Null for other trades. RLS of 072 unchanged.
-- 4. public.boamp_for_project(project): for a MEMBER of the project's organization only — the open notices (deadline ahead,
--    not cancelled) of its trade, in its zone, sorted by deadline; for BTP only the chosen trades of the building (« Entreprise
--    générale » only when ticked). A notice without a declared place is listed only when it was published in the zone,
--    AFTER every notice whose place is certain, and says « Publié dans votre département, lieu d'exécution non précisé »;
--    the place is never deduced.
--
-- Nothing else changes: no evidence, prospect, billing, entitlement or policy object is touched.
-- Rollback: drop function public.boamp_for_project(uuid); drop function public.mark_boamp_links(text[],text[]);
--           drop function public.save_boamp_notices(jsonb); alter table public.watch_profiles drop column boamp_corps;
--           drop table public.boamp_notices;
begin;

create table if not exists public.boamp_notices (
 idweb text primary key check (idweb ~ '^\d{2}-\d{1,8}$'),
 published_on date not null,
 deadline timestamptz not null,
 title text not null check (length(title) between 1 and 300),
 buyer_org text not null check (length(buyer_org) between 1 and 200),
 family text not null check (family in ('FNS','JOUE','MAPA')),
 contract_types text[] not null default '{}' check (contract_types <@ array['TRAVAUX','SERVICES','FOURNITURES']::text[]),
 departments text[] not null default '{}' check (cardinality(departments)<=101),
 place_source text check (place_source in ('code_postal','nuts','departement','region')),
 pub_departments text[] not null default '{}' check (cardinality(pub_departments)<=101),
 trades text[] not null check (cardinality(trades) between 1 and 4
  and trades <@ array['securite-incendie','nettoyage','courtage-assurance','btp-second-oeuvre']::text[]),
 corps text[] not null default '{}',
 lots jsonb not null default '[]' check (jsonb_typeof(lots)='array' and jsonb_array_length(lots)<=40),
 source_url text not null,
 table_version text not null check (length(table_version) between 1 and 40),
 cancelled_on date,
 rectified_on date,
 collected_at timestamptz not null default now(),
 check (source_url = 'https://www.boamp.fr/pages/avis/?q=idweb:'||idweb),
 check ((departments='{}')=(place_source is null))
);
create index if not exists boamp_notices_open on public.boamp_notices (deadline) where cancelled_on is null;
alter table public.boamp_notices enable row level security;
revoke all on public.boamp_notices from public,anon,authenticated;

alter table public.watch_profiles add column if not exists boamp_corps text[];
alter table public.watch_profiles drop constraint if exists watch_profiles_boamp_corps_check;
alter table public.watch_profiles add constraint watch_profiles_boamp_corps_check check (boamp_corps is null or (cardinality(boamp_corps)<=16
 and boamp_corps <@ array['demolition','terrassement','gros-oeuvre','charpente-couverture','etancheite','facade','menuiserie','serrurerie',
  'platrerie','isolation','carrelage','sols','peinture','electricite','cvc-plomberie','entreprise-generale']::text[]));

create or replace function public.save_boamp_notices(p jsonb) returns jsonb
language plpgsql security definer set search_path='' as $$
declare n int; purged int;
begin
 if jsonb_typeof(p)<>'array' or jsonb_array_length(p)>2000 then raise exception 'boamp_invalid' using errcode='22023'; end if;
 insert into public.boamp_notices as b (idweb,published_on,deadline,title,buyer_org,family,contract_types,departments,place_source,
  pub_departments,trades,corps,lots,source_url,table_version)
 select x->>'idweb',(x->>'published_on')::date,(x->>'deadline')::timestamptz,x->>'title',x->>'buyer_org',x->>'family',
  coalesce(array(select jsonb_array_elements_text(x->'contract_types')),'{}'),coalesce(array(select jsonb_array_elements_text(x->'departments')),'{}'),
  x->>'place_source',coalesce(array(select jsonb_array_elements_text(x->'pub_departments')),'{}'),
  array(select jsonb_array_elements_text(x->'trades')),coalesce(array(select jsonb_array_elements_text(x->'corps')),'{}'),
  coalesce(x->'lots','[]'::jsonb),x->>'source_url',x->>'table_version'
 from jsonb_array_elements(p) x
 on conflict (idweb) do update set deadline=excluded.deadline,title=excluded.title,buyer_org=excluded.buyer_org,
  contract_types=excluded.contract_types,departments=excluded.departments,place_source=excluded.place_source,
  pub_departments=excluded.pub_departments,trades=excluded.trades,corps=excluded.corps,lots=excluded.lots,
  table_version=excluded.table_version,collected_at=now();
 get diagnostics n=row_count;
 delete from public.boamp_notices where deadline<now()-interval '30 days';
 get diagnostics purged=row_count;
 return jsonb_build_object('saved',n,'purged',purged);
end $$;
revoke all on function public.save_boamp_notices(jsonb) from public,anon,authenticated;
grant execute on function public.save_boamp_notices(jsonb) to service_role;

-- An ANNULATION hides the notice it cancels; a RECTIFICATIF is shown on the card (« Avis rectifié : voir l'avis officiel »).
create or replace function public.mark_boamp_links(p_cancelled text[],p_rectified text[]) returns jsonb
language plpgsql security definer set search_path='' as $$
declare c int; r int;
begin
 if cardinality(coalesce(p_cancelled,'{}'))>2000 or cardinality(coalesce(p_rectified,'{}'))>2000 then raise exception 'boamp_invalid' using errcode='22023'; end if;
 update public.boamp_notices set cancelled_on=coalesce(cancelled_on,current_date) where idweb=any(coalesce(p_cancelled,'{}'));
 get diagnostics c=row_count;
 update public.boamp_notices set rectified_on=current_date where idweb=any(coalesce(p_rectified,'{}'));
 get diagnostics r=row_count;
 return jsonb_build_object('cancelled',c,'rectified',r);
end $$;
revoke all on function public.mark_boamp_links(text[],text[]) from public,anon,authenticated;
grant execute on function public.mark_boamp_links(text[],text[]) to service_role;

-- A department of the zone from a postal code (same rule as src/tenders/place.ts).
create or replace function prospectos_private.boamp_postal_department(p text) returns text
language sql immutable set search_path='' as $$
 select case when p !~ '^\d{5}$' then null
  when p like '97%' then left(p,3)
  when p like '20%' then case when left(p,3) in ('200','201') then '2A' when left(p,3) in ('202','206') then '2B' end
  else left(p,2) end
$$;
revoke all on function prospectos_private.boamp_postal_department(text) from public,anon,authenticated;

create or replace function public.boamp_for_project(p_project uuid) returns jsonb
language plpgsql stable security definer set search_path='' as $$
declare org uuid; w record; depts text[]; want text[]; rows jsonb;
begin
 select organization_id into org from public.projects where id=p_project;
 if org is null or not prospectos_private.is_member(org) then raise exception 'Project access required' using errcode='42501'; end if;
 select trade_key,zone,boamp_corps into w from public.watch_profiles where project_id=p_project;
 if not found then return jsonb_build_object('supported',false,'reason','NO_PROFILE'); end if;
 if w.trade_key not in ('securite-incendie','nettoyage','courtage-assurance','btp-second-oeuvre') then
  return jsonb_build_object('supported',false,'reason','TRADE'); end if;
 if w.trade_key='btp-second-oeuvre' and coalesce(cardinality(w.boamp_corps),0)=0 then
  return jsonb_build_object('supported',true,'needs_corps',true,'notices','[]'::jsonb); end if;
 want:=case when w.trade_key='btp-second-oeuvre' then w.boamp_corps else null end;
 select array(select distinct d from (
   select jsonb_array_elements_text(coalesce(w.zone->'departments','[]')) d
   union all select split_part(c,'|',1) from jsonb_array_elements_text(coalesce(w.zone->'communes','[]')) c
   union all select prospectos_private.boamp_postal_department(pc) from jsonb_array_elements_text(coalesce(w.zone->'postal_codes','[]')) pc
  ) z where d is not null and d<>'') into depts;
 with open as (
  select b.* from public.boamp_notices b
  where b.cancelled_on is null and b.deadline>now() and w.trade_key=any(b.trades)
   and (want is null or b.corps && want)
 ), listed as (
  select o.* from open o where o.departments && depts or (o.departments='{}' and o.pub_departments && depts)
  order by (o.departments='{}') asc, o.deadline asc, o.idweb limit 30
 )
 select coalesce(jsonb_agg(jsonb_build_object('idweb',l.idweb,'title',l.title,'buyer_org',l.buyer_org,'published_on',l.published_on,
   'deadline',l.deadline,'departments',l.departments,'place_known',l.departments<>'{}','contract_types',l.contract_types,
   'corps',l.corps,'lots',l.lots,'source_url',l.source_url,'rectified',l.rectified_on is not null) order by (l.departments='{}'),l.deadline,l.idweb),'[]'::jsonb)
 into rows from listed l;
 return jsonb_build_object('supported',true,'needs_corps',false,'trade',w.trade_key,'corps',to_jsonb(want),'notices',rows);
end $$;
revoke all on function public.boamp_for_project(uuid) from public,anon;
grant execute on function public.boamp_for_project(uuid) to authenticated,service_role;

commit;
