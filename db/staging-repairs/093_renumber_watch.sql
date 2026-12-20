-- STAGING ONLY — repair, never a migration. Run by the staging runner (staging-migrations.yml, input `repair`), never by
-- hand and never on production (the production runner does not read db/staging-repairs/).
--
-- Why (owner decision, 20 Dec. 2026, option A): the self-service watch (#177) was applied to staging as 093 and 094.
-- Those numbers now go to the trial fill (093) and #177 moves to 094/095. So that staging's schema and history match the
-- new numbering exactly, this repair removes the two history rows AND every object the two files created, so the
-- runner then recreates them from the renumbered files. Production never had them (checked: not recorded there).
--
-- Preconditions (fail closed, nothing changed): both history rows present, no newer 09x row, the four tables empty.
-- Final checks: no history row, no table, no function left. One transaction: all or nothing.
-- Rollback: re-run the staging runner on feat/watch-self-service at its last commit before the renumbering.
begin;

do $pre$
begin
  if (select count(*) from supabase_migrations.schema_migrations where name in ('093_watch_self_service','094_watch_coverage')) <> 2 then
    raise exception 'repair 093_renumber_watch: the two watch history rows are not both recorded (already repaired?)';
  end if;
  if exists (select 1 from supabase_migrations.schema_migrations
             where name ~ '^09[3-9]_' and name not in ('093_watch_self_service','094_watch_coverage')) then
    raise exception 'repair 093_renumber_watch: a newer 09x migration is already recorded; stop and review';
  end if;
  if exists (select 1 from public.watch_subscriptions) or exists (select 1 from public.watch_deliveries)
     or exists (select 1 from prospectos_private.watch_stripe_events) or exists (select 1 from prospectos_private.watch_coverage) then
    raise exception 'repair 093_renumber_watch: a watch table holds rows; nothing removed';
  end if;
end $pre$;

delete from supabase_migrations.schema_migrations where name in ('093_watch_self_service','094_watch_coverage');

-- 094 (coverage)
drop function if exists public.watch_coverage_status();
drop function if exists public.watch_record_open_regions(text[]);
drop function if exists public.watch_department_rates(integer);
drop table if exists prospectos_private.watch_coverage;

-- 093 (self-service watch); policies and indexes go with their tables
drop function if exists public.admin_validate_watch_delivery(uuid);
drop function if exists public.admin_watch_deliveries();
drop function if exists public.claim_watch_reminders(date);
drop function if exists public.prepare_watch_delivery(uuid,date,jsonb,boolean);
drop function if exists public.watch_candidates(uuid,text[],text[],text[],date,int);
drop function if exists public.watches_to_deliver(date);
drop function if exists public.apply_watch_subscription(uuid,text,text,text,text,text,boolean,int,timestamptz,boolean);
drop function if exists public.create_watch_intent(uuid,text,text[],text,text);
drop table if exists public.watch_deliveries;
drop table if exists public.watch_subscriptions;
drop table if exists prospectos_private.watch_stripe_events;

do $post$
declare left_over text;
begin
  select string_agg(x, ', ') into left_over from (
    select n as x from unnest(array['public.watch_subscriptions','public.watch_deliveries',
      'prospectos_private.watch_stripe_events','prospectos_private.watch_coverage']) n where to_regclass(n) is not null
    union all
    select p.oid::regprocedure::text from pg_proc p join pg_namespace s on s.oid = p.pronamespace
     where s.nspname = 'public' and p.proname in ('create_watch_intent','apply_watch_subscription','watches_to_deliver',
       'watch_candidates','prepare_watch_delivery','claim_watch_reminders','admin_watch_deliveries',
       'admin_validate_watch_delivery','watch_department_rates','watch_record_open_regions','watch_coverage_status')
    union all
    select name from supabase_migrations.schema_migrations where name in ('093_watch_self_service','094_watch_coverage')
  ) t;
  if left_over is not null then raise exception 'repair 093_renumber_watch: still present: %', left_over; end if;
end $post$;

commit;
