-- STAGING ONLY. Renews the fictitious notices of watch-coverage-seed-phase1.sql (#177, tests on the Preview) and adds 30 more for
-- the trade « sécurité incendie », so that the owner sees a real-looking list on the screen.
-- Owner request (2 Jan. 2027): « Les annonces de test expirent le 5 janvier : prépare leur renouvellement maintenant, en mettant
-- aussi de la sécurité incendie, pour que je voie une vraie liste à l'écran. »
--
-- Same promises as the other fixtures: staging only, never production; no real company (names « FICTIF TEST nnn », SIREN
-- starting with 000000 and failing the Luhn check, source URLs on .invalid); the same markers, so watch-coverage-cleanup.sql
-- removes these rows too; nothing is sent. The towns are real towns, the companies are not.
--
-- After a run the notices count for 14 days (run on 3 Jan.: until 16 Jan.). It can be run again: dates renewed, nothing twice.
-- What is open does not change: Île-de-France, Normandie and Occitanie read in full; Nouvelle-Aquitaine still at 50 %, closed.
--
-- Not shown in « Aujourd'hui »: that screen asks the official register, live, and the register knows no fictitious company. The list
-- is seen in « Votre veille »: the first companies after the payment, then watch-list-to-validate.sql for a Monday list.

-- Guard: refuses any database that holds real events from the last 14 days (production always does; staging has none).
do $$ begin
 if exists(select 1 from public.public_events where published_on >= current_date - 14 and source_id not like 'FICTIF-TEST-%') then
  raise exception 'STAGING_FIXTURE_REFUSED: this database has real recent events (production?)';
 end if;
 if to_regclass('prospectos_private.watch_coverage') is null then raise exception 'STAGING_FIXTURE_REFUSED: migration 096 missing'; end if;
 if (select count(*) from public.public_events where source_id like 'FICTIF-TEST-%' and siren like '000000%') < 84 then raise exception 'STAGING_FIXTURE_REFUSED: run watch-coverage-seed-phase1.sql first'; end if;
end $$;

with fresh as (
 select * from (values
  ('FICTIF-TEST-101','TRANSFERT_SIEGE','000000101','FICTIF TEST 101',1,'75','Paris','47.11D','Supermarché (exemple fictif)'),
  ('FICTIF-TEST-102','VENTE_FONDS','000000102','FICTIF TEST 102',2,'77','Melun','56.30Z','Bar (exemple fictif)'),
  ('FICTIF-TEST-103','CREATION','000000103','FICTIF TEST 103',3,'78','Versailles','52.10B','Entrepôt (exemple fictif)'),
  ('FICTIF-TEST-104','TRANSFERT_SIEGE','000000104','FICTIF TEST 104',1,'91','Évry-Courcouronnes','25.62B','Atelier de mécanique (exemple fictif)'),
  ('FICTIF-TEST-105','VENTE_FONDS','000000105','FICTIF TEST 105',2,'92','Nanterre','47.71Z','Boutique de vêtements (exemple fictif)'),
  ('FICTIF-TEST-106','CREATION','000000106','FICTIF TEST 106',3,'93','Montreuil','70.22Z','Bureau de conseil (exemple fictif)'),
  ('FICTIF-TEST-107','TRANSFERT_SIEGE','000000107','FICTIF TEST 107',1,'94','Créteil','85.59A','École privée (exemple fictif)'),
  ('FICTIF-TEST-108','VENTE_FONDS','000000108','FICTIF TEST 108',2,'95','Cergy','47.25Z','Caviste (exemple fictif)'),
  ('FICTIF-TEST-109','CREATION','000000110','FICTIF TEST 109',3,'75','Paris','56.10A','Restaurant (exemple fictif)'),
  ('FICTIF-TEST-110','TRANSFERT_SIEGE','000000111','FICTIF TEST 110',1,'77','Meaux','55.10Z','Hôtel (exemple fictif)'),
  ('FICTIF-TEST-111','TRANSFERT_SIEGE','000000112','FICTIF TEST 111',1,'14','Caen','55.10Z','Hôtel (exemple fictif)'),
  ('FICTIF-TEST-112','VENTE_FONDS','000000113','FICTIF TEST 112',2,'27','Évreux','47.11D','Supermarché (exemple fictif)'),
  ('FICTIF-TEST-113','CREATION','000000114','FICTIF TEST 113',3,'50','Saint-Lô','56.30Z','Bar (exemple fictif)'),
  ('FICTIF-TEST-114','TRANSFERT_SIEGE','000000115','FICTIF TEST 114',1,'61','Alençon','52.10B','Entrepôt (exemple fictif)'),
  ('FICTIF-TEST-115','VENTE_FONDS','000000116','FICTIF TEST 115',2,'76','Rouen','25.62B','Atelier de mécanique (exemple fictif)'),
  ('FICTIF-TEST-116','CREATION','000000118','FICTIF TEST 116',3,'14','Lisieux','47.71Z','Boutique de vêtements (exemple fictif)'),
  ('FICTIF-TEST-117','TRANSFERT_SIEGE','000000119','FICTIF TEST 117',1,'27','Vernon','70.22Z','Bureau de conseil (exemple fictif)'),
  ('FICTIF-TEST-118','VENTE_FONDS','000000120','FICTIF TEST 118',2,'50','Cherbourg-en-Cotentin','85.59A','École privée (exemple fictif)'),
  ('FICTIF-TEST-119','CREATION','000000121','FICTIF TEST 119',3,'76','Le Havre','47.25Z','Caviste (exemple fictif)'),
  ('FICTIF-TEST-120','TRANSFERT_SIEGE','000000122','FICTIF TEST 120',1,'61','Flers','56.10A','Restaurant (exemple fictif)'),
  ('FICTIF-TEST-121','TRANSFERT_SIEGE','000000123','FICTIF TEST 121',1,'31','Toulouse','55.10Z','Hôtel (exemple fictif)'),
  ('FICTIF-TEST-122','VENTE_FONDS','000000124','FICTIF TEST 122',2,'34','Montpellier','47.11D','Supermarché (exemple fictif)'),
  ('FICTIF-TEST-123','CREATION','000000126','FICTIF TEST 123',3,'30','Nîmes','56.30Z','Bar (exemple fictif)'),
  ('FICTIF-TEST-124','TRANSFERT_SIEGE','000000127','FICTIF TEST 124',1,'66','Perpignan','52.10B','Entrepôt (exemple fictif)'),
  ('FICTIF-TEST-125','VENTE_FONDS','000000128','FICTIF TEST 125',2,'81','Albi','25.62B','Atelier de mécanique (exemple fictif)'),
  ('FICTIF-TEST-126','CREATION','000000129','FICTIF TEST 126',3,'82','Montauban','47.71Z','Boutique de vêtements (exemple fictif)'),
  ('FICTIF-TEST-127','TRANSFERT_SIEGE','000000130','FICTIF TEST 127',1,'11','Carcassonne','70.22Z','Bureau de conseil (exemple fictif)'),
  ('FICTIF-TEST-128','VENTE_FONDS','000000131','FICTIF TEST 128',2,'65','Tarbes','85.59A','École privée (exemple fictif)'),
  ('FICTIF-TEST-129','CREATION','000000132','FICTIF TEST 129',3,'31','Muret','47.25Z','Caviste (exemple fictif)'),
  ('FICTIF-TEST-130','TRANSFERT_SIEGE','000000134','FICTIF TEST 130',1,'34','Béziers','56.10A','Restaurant (exemple fictif)')
 ) as v(sid,kind,siren,nm,ago,dep,town,naf,act)
), dated as (
 update public.public_events e set published_on=current_date-coalesce((select f.ago from fresh f where f.sid=e.source_id),1)
 where e.source='bodacc' and e.source_id like 'FICTIF-TEST-%' and e.siren like '000000%' returning 1
), kept as (
 update public.company_cache set fetched_at=now(),expires_at=now()+interval '30 days'
 where name like 'FICTIF TEST %' and siren like '000000%' returning 1
), ev as (
 insert into public.public_events(source,source_id,kind,siren,name,published_on,department,commune,activity,source_url)
 select 'bodacc',sid,kind,siren,nm,current_date-ago,dep,town,act,'https://prospectos.invalid/fictif-test/'||right(sid,3) from fresh
 on conflict (source,source_id) do nothing returning 1
), ca as (
 insert into public.company_cache(siren,name,naf,legal_form,employee_band,active,individual,opposition,department,commune,fetched_at,expires_at)
 select siren,nm,naf,'5710','11',true,false,false,dep,town,now(),now()+interval '30 days' from fresh
 on conflict (siren) do nothing returning 1
), cov as (delete from prospectos_private.watch_coverage returning 1)
select (select count(*) from dated) as notices_renewed, (select count(*) from kept) as companies_renewed, (select count(*) from ev) as notices_added,
 (select count(*) from ca) as companies_added, (select count(*) from cov) as coverage_cache_cleared;
