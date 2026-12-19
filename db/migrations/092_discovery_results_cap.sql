-- 092 — Plafond de résultats par source (Owner decision (19 Dec. 2026): « code la 092 avec 100 résultats »).
-- Why: every search was capped at 20 results (discovery_quota_settings.max_results, 002). The monthly quota counts
-- SEARCHES, not results, so a larger page costs the client nothing more. Official free sources (registry = API
-- Recherche d'entreprises, bodacc_sales = BODACC) may now return up to 100 results; the paid web search ('brave') and
-- 'fixture' stay at 20.
--  1. discovery_quota_settings.max_results: 20 → 100 (the global ceiling).
--  2. start_discovery: the body of 039, unchanged except the cap line, now per provider.
-- Not touched: quotas, entitlements, billing, evidence, policies, grants (create or replace keeps them).
-- Rollback: update prospectos_private.discovery_quota_settings set max_results=20 where singleton; then re-apply
-- start_discovery exactly as in 039.
begin;

update prospectos_private.discovery_quota_settings set max_results=100 where singleton;

create or replace function public.start_discovery(p_project_id uuid,p_query text,p_location text,p_categories jsonb,p_provider text,p_max_results int,p_filters jsonb) returns jsonb
language plpgsql security definer set search_path='' as $$
declare tenant uuid; cap int; row public.discovery_runs;
begin
 select organization_id into tenant from public.projects where id=p_project_id;
 if tenant is null then raise exception 'Project not found' using errcode='P0002'; end if;
 perform prospectos_private.require_member(tenant);
 if length(trim(coalesce(p_query,''))) not between 2 and 250 or length(trim(coalesce(p_location,''))) not between 2 and 120 then raise exception 'Invalid discovery input' using errcode='22023'; end if;
 if p_provider not in ('fixture','brave','registry','bodacc_sales') or p_max_results is null or p_max_results<1 or p_max_results>100 then raise exception 'Invalid discovery input' using errcode='22023'; end if;
 if jsonb_typeof(p_categories)<>'array' or jsonb_array_length(p_categories)>12 or jsonb_typeof(coalesce(p_filters,'{}'))<>'object' then raise exception 'Invalid discovery input' using errcode='22023'; end if;
 if exists(select 1 from jsonb_array_elements_text(p_categories) x where length(trim(x)) not between 1 and 60) then raise exception 'Invalid discovery input' using errcode='22023'; end if;
 select max_results into cap from prospectos_private.discovery_quota_settings where singleton;
 -- 092: official free sources (registry, BODACC sales) up to the global cap; paid web search stays at 20.
 if p_provider not in ('registry','bodacc_sales') then cap:=least(cap,20); end if;
 if p_max_results>cap then raise exception 'max_results_exceeded' using errcode='P0001'; end if;
 perform prospectos_private.consume_discovery_quota(tenant,'discovery',p_provider<>'fixture');
 insert into public.discovery_runs(organization_id,project_id,query,location,categories,provider,filters_json)
 values(tenant,p_project_id,trim(p_query),trim(p_location),p_categories,p_provider,coalesce(p_filters,'{}')||jsonb_build_object('max_results',p_max_results)) returning * into row;
 -- 021: tie this launch's quota unit (inserted just above by consume_discovery_quota, same transaction, so the
 -- same now() and the same actor) to its run, so a run that got no answer can give back exactly its own unit.
 update prospectos_private.discovery_quota_usage set discovery_run_id=row.id
  where id=(select id from prospectos_private.discovery_quota_usage
   where user_id=auth.uid() and action='discovery' and discovery_run_id is null and used_at=now() order by id desc limit 1);
 return to_jsonb(row);
end $$;

commit;
