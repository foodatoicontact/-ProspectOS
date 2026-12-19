-- 094 — Couverture mesurée de la veille en libre-service (owner decision, 14 Dec. 2026; docs/WATCH_SELF_SERVICE.md).
--
-- « On ne vend jamais une zone qu'on ne lit pas. » A region is offered in self-service only if all its departments are
-- read (PUBLIC_EVENTS_ENRICH_DEPARTMENTS, checked by the server) AND if, over the last 14 days (today excluded), at least
-- 80 % of its BODACC events have been re-read in the registry (a company_cache row exists for the SIREN), with no
-- department under 70 %. The rule itself is in src/domain/watch-coverage.ts; this migration only measures.
--
--  * prospectos_private.watch_coverage: one row, the last measure (per department: events, re-read) and the regions that
--    were open at the last daily check. Never readable from a browser.
--  * public.watch_department_rates(p_max_age_minutes): returns the cached measure, recomputed only when older than
--    p_max_age_minutes (60 for /veille and the checkout: at most once an hour, never on every display; 0 for the daily
--    check). service_role only.
--  * public.watch_record_open_regions(p_regions): stores the regions open now and returns those open before, so the
--    daily check can warn the administrator when a region closes. Existing subscriptions are never touched here.
--  * public.watch_coverage_status(): when the last measure and the last daily check were made, and the open regions —
--    read by the cockpit job, which warns the administrator (e-mail and cockpit feed) when the daily check is missing or
--    older than 26 hours: otherwise a silent failure would block the online sale, Île-de-France included. service_role only.
--
-- Rollback: drop function public.watch_coverage_status(), public.watch_record_open_regions(text[]), public.watch_department_rates(integer), then drop
-- table prospectos_private.watch_coverage (nothing depends on them).
begin;

create table if not exists prospectos_private.watch_coverage (
 id boolean primary key default true check (id),
 computed_at timestamptz not null,
 rates jsonb not null default '{}'::jsonb,
 open_regions text[] not null default '{}' check (array_to_string(open_regions,',') ~ '^((\d{2}),)*(\d{2})?$'),
 open_checked_at timestamptz
);
alter table prospectos_private.watch_coverage enable row level security;
revoke all on prospectos_private.watch_coverage from public, anon, authenticated;

create or replace function public.watch_department_rates(p_max_age_minutes integer default 60)
returns jsonb
language plpgsql
security definer
set search_path = ''
as $$
declare
 v_row prospectos_private.watch_coverage;
 v_rates jsonb;
begin
 if p_max_age_minutes is null or p_max_age_minutes < 0 or p_max_age_minutes > 1440 then
  raise exception 'INVALID_MAX_AGE' using errcode = '22023';
 end if;
 select * into v_row from prospectos_private.watch_coverage where id;
 if found and v_row.computed_at > now() - make_interval(mins => p_max_age_minutes) then
  return jsonb_build_object('computed_at', v_row.computed_at, 'rates', v_row.rates);
 end if;
 select coalesce(jsonb_object_agg(s.department, jsonb_build_object('events', s.events, 'read', s.read_count)), '{}'::jsonb)
   into v_rates
   from (select e.department, count(*)::integer as events, count(c.siren)::integer as read_count
           from public.public_events e
           left join public.company_cache c on c.siren = e.siren
          where e.published_on between current_date - 14 and current_date - 1
            and e.department is not null
            and e.kind in ('CREATION','ETABLISSEMENT','TRANSFERT_SIEGE','VENTE_FONDS')
          group by e.department) s;
 insert into prospectos_private.watch_coverage as w (id, computed_at, rates)
 values (true, now(), v_rates)
 on conflict (id) do update set computed_at = excluded.computed_at, rates = excluded.rates;
 return jsonb_build_object('computed_at', now(), 'rates', v_rates);
end;
$$;

create or replace function public.watch_record_open_regions(p_regions text[])
returns text[]
language plpgsql
security definer
set search_path = ''
as $$
declare
 v_before text[];
begin
 if p_regions is null or cardinality(p_regions) > 18 or array_to_string(p_regions, ',') !~ '^((\d{2}),)*(\d{2})?$' then
  raise exception 'INVALID_REGIONS' using errcode = '22023';
 end if;
 select open_regions into v_before from prospectos_private.watch_coverage where id;
 insert into prospectos_private.watch_coverage as w (id, computed_at, open_regions, open_checked_at)
 values (true, '-infinity', p_regions, now())
 on conflict (id) do update set open_regions = excluded.open_regions, open_checked_at = excluded.open_checked_at;
 return coalesce(v_before, '{}');
end;
$$;

create or replace function public.watch_coverage_status()
returns jsonb
language sql
stable
security definer
set search_path = ''
as $$
 select coalesce((select jsonb_build_object('computed_at', nullif(computed_at, '-infinity'::timestamptz), 'open_checked_at', open_checked_at,
                  'open_regions', to_jsonb(open_regions))
                    from prospectos_private.watch_coverage where id),
                 jsonb_build_object('computed_at', null, 'open_checked_at', null, 'open_regions', '[]'::jsonb));
$$;

revoke all on function public.watch_department_rates(integer) from public, anon, authenticated;
revoke all on function public.watch_coverage_status() from public, anon, authenticated;
grant execute on function public.watch_coverage_status() to service_role;
revoke all on function public.watch_record_open_regions(text[]) from public, anon, authenticated;
grant execute on function public.watch_department_rates(integer) to service_role;
grant execute on function public.watch_record_open_regions(text[]) to service_role;

commit;
