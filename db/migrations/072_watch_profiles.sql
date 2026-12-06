-- 072 — Profil de veille d'un projet (PR C, étape C1 ; owner decisions of 6 Dec. 2026).
--
-- What the client confirmed on the screen « Vous êtes [métier] à [ville]. On vous propose les entreprises de [cibles] autour
-- de [zone] qui viennent de [événements]. » — one profile per project:
--   source        how it was found: SITE (legal notice of the client's site), NAME (name → candidates, one click),
--                 PHRASE (« Je vends … à … dans … »), QUESTIONS (the three questions);
--   client_siren  the client's own SIREN when it was found (never a guess: null otherwise);
--   table_version the version of the trade table used (src/onboarding/target-table.ts), trade_key its line;
--   targets       the target families retained, with their internal activity-code prefixes;
--   zone          departments + the communes within 30 km of the client's establishments ('dep|folded name');
--   events        the events retained, in the order of pertinence of the trade.
-- Rights (owner decision): read and written only by the members of the organization that owns the project (RLS on
-- organization_id, which the composite foreign key ties to the project). Nobody else, not even through the API.
--
-- public.watch_preview: the counts shown on the confirmation screen — for each event, how many CONTACTABLE companies of the
-- targets and zone the last p_days brought (rule 068: known to the register, active, not a sole trader, not opposed), and
-- how many were left out because they refused prospecting. Counts only: never a name, never a SIREN. FUSION counts the
-- absorbing company only, never a company that appears as absorbed (seller) in a merger or a contribution; a notice whose
-- two sides are the same company is ambiguous and left out. CEDANT counts the company that sold (a legal person only).
--
-- Nothing else changes: no existing table, policy, entitlement, billing or evidence object is touched.
-- Rollback: drop function public.watch_preview(uuid,text[],text[],text[],text[],int);
--           drop function prospectos_private.fold_commune(text); drop table public.watch_profiles;
begin;

create table if not exists public.watch_profiles (
 project_id uuid primary key,
 organization_id uuid not null,
 source text not null check (source in ('SITE','NAME','PHRASE','QUESTIONS')),
 client_siren text check (client_siren ~ '^\d{9}$'),
 table_version text not null check (length(table_version) between 1 and 40),
 trade_key text not null check (trade_key ~ '^[a-z0-9-]{1,40}$'),
 targets jsonb not null check (jsonb_typeof(targets)='array' and jsonb_array_length(targets) between 1 and 30),
 zone jsonb not null check (jsonb_typeof(zone)='object'),
 events text[] not null check (cardinality(events) between 1 and 6
  and events <@ array['REPRISE','CEDANT','FUSION','TRANSFERT','ETABLISSEMENT','CREATION']::text[]),
 created_at timestamptz not null default now(),
 updated_at timestamptz not null default now(),
 updated_by uuid default auth.uid(),
 foreign key (project_id,organization_id) references public.projects(id,organization_id) on delete cascade
);
alter table public.watch_profiles enable row level security;
revoke all on public.watch_profiles from public,anon,authenticated;
grant select,insert,update,delete on public.watch_profiles to authenticated;
drop policy if exists watch_profiles_read on public.watch_profiles;
drop policy if exists watch_profiles_insert on public.watch_profiles;
drop policy if exists watch_profiles_update on public.watch_profiles;
drop policy if exists watch_profiles_delete on public.watch_profiles;
create policy watch_profiles_read on public.watch_profiles for select to authenticated using (prospectos_private.is_member(organization_id));
create policy watch_profiles_insert on public.watch_profiles for insert to authenticated with check (prospectos_private.is_member(organization_id));
create policy watch_profiles_update on public.watch_profiles for update to authenticated
 using (prospectos_private.is_member(organization_id)) with check (prospectos_private.is_member(organization_id));
create policy watch_profiles_delete on public.watch_profiles for delete to authenticated using (prospectos_private.is_member(organization_id));

-- A commune name as the zone stores it: lower case, no accents, single spaces (same rule as src/onboarding/zone.ts).
create or replace function prospectos_private.fold_commune(p text) returns text
language sql immutable set search_path='' as $$
 select btrim(regexp_replace(lower(translate(coalesce(p,''),'ÀÂÄÁÃÉÈÊËÎÏÍÔÖÓÕÙÛÜÚÇŸàâäáãéèêëîïíôöóõùûüúçÿ','AAAAAEEEEIIIOOOOUUUUCYaaaaaeeeeiiioooouuuucy')),'[^a-z0-9]+',' ','g'))
$$;
revoke all on function prospectos_private.fold_commune(text) from public,anon,authenticated;

create or replace function public.watch_preview(p_project uuid,p_naf text[],p_departments text[],p_communes text[],p_events text[],p_days int)
returns jsonb language plpgsql stable security definer set search_path='' as $$
declare org uuid; r jsonb;
begin
 select organization_id into org from public.projects where id=p_project;
 if org is null or not prospectos_private.is_member(org) then raise exception 'Project access required' using errcode='42501'; end if;
 if p_days is null or p_days<1 or p_days>90 or p_events is null or cardinality(p_events) not between 1 and 6
  or not (p_events <@ array['REPRISE','CEDANT','FUSION','TRANSFERT','ETABLISSEMENT','CREATION']::text[])
  or cardinality(coalesce(p_naf,'{}'))>200 or cardinality(coalesce(p_departments,'{}'))>20 or cardinality(coalesce(p_communes,'{}'))>3000
  or (cardinality(coalesce(p_departments,'{}'))=0 and cardinality(coalesce(p_communes,'{}'))=0)
 then raise exception 'watch_preview_invalid' using errcode='22023'; end if;
 with ev as (
  select e.* from public.public_events e where e.status='ACTIVE' and e.published_on>=current_date-p_days
 ), absorbed as (
  select distinct e.seller_siren s from public.public_events e where e.kind in ('FUSION','APPORT') and e.seller_siren is not null
 ), leads as (
  select 'REPRISE'::text k,ev.siren lead,ev.department,ev.commune from ev where ev.kind='VENTE_FONDS'
  union all
  select 'CEDANT',ev.seller_siren,ev.department,ev.commune from ev
   where ev.kind='VENTE_FONDS' and ev.seller_kind='PM' and ev.seller_siren is not null and ev.seller_siren<>ev.siren
  union all
  select 'FUSION',ev.siren,ev.department,ev.commune from ev
   where ev.kind='FUSION' and ev.seller_kind='PM' and ev.seller_siren is not null and ev.seller_siren<>ev.siren
    and not exists(select 1 from absorbed a where a.s=ev.siren)
  union all
  select case ev.kind when 'TRANSFERT_SIEGE' then 'TRANSFERT' else ev.kind end,ev.siren,ev.department,ev.commune from ev
   where ev.kind in ('TRANSFERT_SIEGE','ETABLISSEMENT','CREATION')
 ), z as (
  select l.k,l.lead,c.active,c.individual,c.opposition from leads l
  join public.company_cache c on c.siren=l.lead
  where l.k=any(p_events)
   and (cardinality(coalesce(p_naf,'{}'))=0 or exists(select 1 from unnest(p_naf) n where c.naf like n||'%'))
   and (coalesce(l.department,c.department)=any(coalesce(p_departments,'{}'))
    or coalesce(l.department,c.department)||'|'||prospectos_private.fold_commune(coalesce(l.commune,c.commune))=any(coalesce(p_communes,'{}')))
 )
 select coalesce(jsonb_object_agg(x.k,jsonb_build_object('contactable',x.contactable,'opposed_hidden',x.opposed)),'{}'::jsonb) into r from (
  select k,count(distinct lead) filter (where active and not individual and not opposition) contactable,
   count(distinct lead) filter (where opposition) opposed
  from z group by k
 ) x;
 return jsonb_build_object('days',p_days,'events',r);
end $$;
revoke all on function public.watch_preview(uuid,text[],text[],text[],text[],int) from public,anon;
grant execute on function public.watch_preview(uuid,text[],text[],text[],text[],int) to authenticated;

commit;
