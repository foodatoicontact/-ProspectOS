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
 if to_regprocedure('prospectos_private.department_region(text)') is null then raise exception 'STAGING_FIXTURE_REFUSED: migration 099 missing'; end if;
 if (select count(*) from public.public_events where source_id like 'FICTIF-TEST-%') < 5 then raise exception 'STAGING_FIXTURE_REFUSED: run watch-coverage-seed-phase1.sql first'; end if;
end $$;

-- Owner request (2 Jan. 2027): a real-looking list. The companies of the watch's own regions; for « sécurité incendie », the
-- notices of watch-coverage-renew.sql with the trade's own sentences (checked against the application by a test).
with items as (
 select w.id watch_id, jsonb_agg(jsonb_build_object('siren',e.siren,'event_id',e.id,'kind',e.kind,'event_on',e.published_on,'source_url',e.source_url,'name',e.name,
   'naf',e.naf,'department',e.department,'commune',e.commune,'why',case when w.trade_key<>'securite-incendie' then 'Phrase fictive (test).' else case e.kind
    when 'TRANSFERT_SIEGE' then 'Quand une entreprise transfère son siège, elle revoit souvent sa sécurité incendie (extincteurs, alarme, registre de sécurité).'
    when 'VENTE_FONDS' then 'Elle vient de reprendre un fonds de commerce : un repreneur revoit souvent les vérifications de sécurité et les prestataires.'
    else 'Elle vient d’être créée : une jeune entreprise a souvent des locaux à équiper et à faire vérifier.' end end,'note',null)
   order by prospectos_private.lead_kind_rank(e.kind),e.published_on desc,e.source_id) j
 from public.watch_subscriptions w join (select p.*,c.naf from public.public_events p join public.company_cache c on c.siren=p.siren
   where p.source_id like 'FICTIF-TEST-%' and p.siren like '000000%' and p.kind<>'ETABLISSEMENT') e
  on prospectos_private.department_region(e.department)=any(w.regions) and (w.trade_key='securite-incendie')=(e.source_id>'FICTIF-TEST-100')
 where w.status<>'PENDING' group by w.id
), prepared as (
 select public.prepare_watch_delivery(watch_id,date_trunc('week',(now() at time zone 'Europe/Paris'))::date,j,false)->>'outcome' as outcome from items
)
select count(*) filter (where outcome='prepared') as lists_to_validate,
       count(*) filter (where outcome='exists_or_inactive') as already_there_or_not_in_force
from prepared;
