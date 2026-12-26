-- Rollback of 099_data_runner. Not a migration: never applied by any runner; by hand, with the owner's agreement.
-- Removes the role data_runner, its schema, its policies and the mark is_demo; the demo projects themselves stay. Disable the
-- workflow « Production data scripts » first. Verified by tests/data-runner-db.mjs: after 099 then this file, the
-- catalogue equals the one before 099.
begin;
drop policy if exists data_runner_read on public.public_events;
drop policy if exists data_runner_read on public.company_cache;
drop policy if exists data_runner_read on public.projects;
drop policy if exists data_runner_insert on public.projects;
drop policy if exists data_runner_update on public.projects;
drop policy if exists data_runner_read on public.watch_profiles;
drop policy if exists data_runner_insert on public.watch_profiles;
drop policy if exists data_runner_update on public.watch_profiles;
drop policy if exists data_runner_read on public.prospects;
drop policy if exists data_runner_insert on public.prospects;
drop policy if exists data_runner_update on public.prospects;
drop trigger if exists project_demo_guard on public.projects;
drop function if exists prospectos_private.guard_project_demo();
do $$ begin if exists(select 1 from pg_catalog.pg_roles where rolname='data_runner') then
 revoke all(source,source_id,kind,siren,published_on,department,commune,postal_code,activity,source_url,status,sale_rule,seller_kind,address_key) on public.public_events from data_runner;
 revoke all(siren,name,naf,employee_band,active,individual,opposition,department,commune) on public.company_cache from data_runner;
 revoke all(id,organization_id,name,offer,is_demo,digest_excluded_at,created_at) on public.projects from data_runner;
 revoke all(project_id,organization_id,source,table_version,trade_key,targets,zone,events,boamp_corps,updated_at,updated_by) on public.watch_profiles from data_runner;
 revoke all(id,organization_id,project_id,name,siren,city,status,discovery_dedupe_key,registry_excluded_at,registry_exclusion,created_at) on public.prospects from data_runner;
 revoke usage on schema public from data_runner;
end if; end $$;
drop schema if exists data_runner cascade;
drop role if exists data_runner;
alter table public.projects drop column if exists is_demo;
revoke insert(id,organization_id,name,offer,website,created_at,digest_excluded_at),update(id,organization_id,name,offer,website,created_at,digest_excluded_at) on public.projects from authenticated;
grant insert,update on public.projects to authenticated;
commit;
