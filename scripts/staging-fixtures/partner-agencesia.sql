-- STAGING ONLY. One fictitious partner with the code AGENCESIA (#177, test of the attribution and of the commission with Stripe in
-- test mode). Owner request (21 Dec. 2026): « attribution et commission partenaire AGENCESIA ».
--
-- Nothing of the real partner: a made-up name, an e-mail on .invalid (nobody can ever receive or log in with it), a SIRET whose SIREN
-- starts with 000000 and fails the Luhn check. Nothing is sent, no access is opened. It can be run again: nothing twice.
-- This row stays on staging once a commission refers to it: the ledger of the program is append-only, there as in production.

-- Guard: refuses any database that holds real events from the last 14 days (production always does; staging has none), or a real partner.
do $$ begin
 if exists(select 1 from public.public_events where published_on >= current_date - 14 and source_id not like 'FICTIF-TEST-%') then
  raise exception 'STAGING_FIXTURE_REFUSED: this database has real recent events (production?)';
 end if;
 if (select count(*) from public.public_events where source_id like 'FICTIF-TEST-%' and siren like '000000%') < 84 then raise exception 'STAGING_FIXTURE_REFUSED: run watch-coverage-seed-phase1.sql first'; end if;
 if exists(select 1 from public.partners where siret not like '000000%') then raise exception 'STAGING_FIXTURE_REFUSED: this database has a real partner (production?)'; end if;
end $$;

with added as (
 insert into public.partners(name,company,siret,email,code,rate_percent,created_by)
 values('Partenaire fictif de test','FICTIF TEST PARTENAIRE','00000090200015','partenaire@fictif-test.invalid','AGENCESIA',30,'00000000-0000-4000-8000-000000000001')
 on conflict (code) do nothing returning id,code,rate_percent
), logged as (
 insert into public.partner_journal(partner_id,kind,detail) select id,'PARTNER_CREATED',jsonb_build_object('code',code,'rate_percent',rate_percent,'fixture',true) from added returning 1
)
select (select count(*) from added) partners_added,(select count(*) from logged) journal_lines;
