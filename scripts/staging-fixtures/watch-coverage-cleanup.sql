-- STAGING ONLY. Removes every row inserted by seed-phase1.sql (and later phases), by their common marker, and clears the
-- coverage cache. Owner decision (14 Dec. 2026).

-- Guard: refuses any database that holds real events from the last 14 days (production always does; staging has none).
do $$ begin
 if exists(select 1 from public.public_events where published_on >= current_date - 14 and source_id not like 'FICTIF-TEST-%') then
  raise exception 'STAGING_FIXTURE_REFUSED: this database has real recent events (production?)';
 end if;
 if to_regclass('prospectos_private.watch_coverage') is null then raise exception 'STAGING_FIXTURE_REFUSED: migration 094 missing'; end if;
end $$;

with ev as (delete from public.public_events where source_id like 'FICTIF-TEST-%' and siren like '000000%' returning 1),
ca as (delete from public.company_cache where name like 'FICTIF TEST %' and siren like '000000%' returning 1),
cov as (delete from prospectos_private.watch_coverage returning 1)
select (select count(*) from ev) as events_deleted, (select count(*) from ca) as companies_deleted, (select count(*) from cov) as coverage_cache_cleared;
