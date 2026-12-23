-- STAGING ONLY. Puts one fictitious Monday list « à valider » on every watch in force, so that the owner can try to send it
-- from the cockpit of the Preview once the watch is canceled or unpaid (scenarios 4 and 8 of #177). Without a waiting list,
-- an empty screen would prove nothing: Vercel cron jobs never run on a Preview, so nothing is prepared there by itself.
-- Owner request (23 Dec. 2026): prove that no list leaves after a cancellation or during an unpaid period.
--
-- Same promises as the other fixtures: staging only, no real company (the notices « FICTIF TEST nnn » of
-- watch-coverage-seed-phase1.sql), nothing is sent by this script. It uses the application's own function, so a watch that is
-- not in force gets no list; run twice, it adds nothing. Undo: delete the week's TO_VALIDATE lists, or delete the test accounts.

-- Guard: refuses any database that holds real events from the last 14 days (production always does; staging has none).
do $$ begin
 if exists(select 1 from public.public_events where published_on >= current_date - 14 and source_id not like 'FICTIF-TEST-%') then
  raise exception 'STAGING_FIXTURE_REFUSED: this database has real recent events (production?)';
 end if;
 if to_regprocedure('prospectos_private.watch_in_force(public.watch_subscriptions)') is null then raise exception 'STAGING_FIXTURE_REFUSED: migration 097 missing'; end if;
 if (select count(*) from public.public_events where source_id like 'FICTIF-TEST-%') < 5 then raise exception 'STAGING_FIXTURE_REFUSED: run watch-coverage-seed-phase1.sql first'; end if;
end $$;

with items as (
 select jsonb_agg(jsonb_build_object('siren',e.siren,'event_id',e.id,'kind',e.kind,'event_on',e.published_on,'source_url',e.source_url,'name',e.name,
   'naf',null,'department',e.department,'commune',e.commune,'why','Phrase fictive (test).','note',null) order by e.source_id) j
 from (select * from public.public_events where source_id like 'FICTIF-TEST-%' and siren like '000000%' and kind<>'ETABLISSEMENT' order by source_id limit 5) e
), prepared as (
 select public.prepare_watch_delivery(w.id,date_trunc('week',(now() at time zone 'Europe/Paris'))::date,items.j,false)->>'outcome' as outcome
 from public.watch_subscriptions w, items where w.status<>'PENDING'
)
select count(*) filter (where outcome='prepared') as lists_to_validate,
       count(*) filter (where outcome='exists_or_inactive') as already_there_or_not_in_force
from prepared;
