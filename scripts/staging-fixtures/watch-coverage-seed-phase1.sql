-- STAGING ONLY. Fictitious data for testing the self-service watch (#177) on the Preview, which reads the staging database.
-- Owner decision (14 Dec. 2026): staging only, never production; no real company (names « FICTIF TEST nnn », SIREN starting
-- with 000000 and failing the Luhn check every real SIREN passes, source URLs on the reserved .invalid domain); one common
-- marker (source_id « FICTIF-TEST-nnn », name « FICTIF TEST nnn ») used by cleanup.sql; nothing is sent (no trigger on these
-- tables, Vercel cron jobs only run in Production against the production database).
--
-- Owner decision (23 Dec. 2026): every fictitious notice is dated the day before the run, so a run on 23 Dec. stays in
-- the 14-day window (today excluded) until 5 Jan. 2027 included.
--
-- Phase 1, with PUBLIC_EVENTS_ENRICH_DEPARTMENTS = the production list (50 departments):
--   Île-de-France, Normandie, Occitanie   listed, 2 read events per department  -> open
--   Nouvelle-Aquitaine                     listed, 1 read event out of 2         -> 50 %, closed
--   Bretagne                               read, but not listed                  -> closed
--   « France entière »                                                          -> hidden

-- Guard: refuses any database that holds real events from the last 14 days (production always does; staging has none).
do $$ begin
 if exists(select 1 from public.public_events where published_on >= current_date - 14 and source_id not like 'FICTIF-TEST-%') then
  raise exception 'STAGING_FIXTURE_REFUSED: this database has real recent events (production?)';
 end if;
 if to_regclass('prospectos_private.watch_coverage') is null then raise exception 'STAGING_FIXTURE_REFUSED: migration 096 missing'; end if;
end $$;

with ev as (
 insert into public.public_events(source,source_id,kind,siren,name,published_on,department,commune,activity,source_url)
 select 'bodacc',v.sid,v.kind,v.siren,v.nm,v.pub,v.dep,'Commune fictive','Activité fictive (test)',v.url
 from (values
  ('FICTIF-TEST-001','TRANSFERT_SIEGE','000000001','FICTIF TEST 001',current_date - 1,'75','https://prospectos.invalid/fictif-test/001'),
  ('FICTIF-TEST-002','VENTE_FONDS','000000002','FICTIF TEST 002',current_date - 1,'75','https://prospectos.invalid/fictif-test/002'),
  ('FICTIF-TEST-003','ETABLISSEMENT','000000003','FICTIF TEST 003',current_date - 1,'77','https://prospectos.invalid/fictif-test/003'),
  ('FICTIF-TEST-004','CREATION','000000004','FICTIF TEST 004',current_date - 1,'77','https://prospectos.invalid/fictif-test/004'),
  ('FICTIF-TEST-005','TRANSFERT_SIEGE','000000005','FICTIF TEST 005',current_date - 1,'78','https://prospectos.invalid/fictif-test/005'),
  ('FICTIF-TEST-006','VENTE_FONDS','000000006','FICTIF TEST 006',current_date - 1,'78','https://prospectos.invalid/fictif-test/006'),
  ('FICTIF-TEST-007','ETABLISSEMENT','000000007','FICTIF TEST 007',current_date - 1,'91','https://prospectos.invalid/fictif-test/007'),
  ('FICTIF-TEST-008','CREATION','000000008','FICTIF TEST 008',current_date - 1,'91','https://prospectos.invalid/fictif-test/008'),
  ('FICTIF-TEST-009','TRANSFERT_SIEGE','000000009','FICTIF TEST 009',current_date - 1,'92','https://prospectos.invalid/fictif-test/009'),
  ('FICTIF-TEST-010','VENTE_FONDS','000000010','FICTIF TEST 010',current_date - 1,'92','https://prospectos.invalid/fictif-test/010'),
  ('FICTIF-TEST-011','ETABLISSEMENT','000000011','FICTIF TEST 011',current_date - 1,'93','https://prospectos.invalid/fictif-test/011'),
  ('FICTIF-TEST-012','CREATION','000000012','FICTIF TEST 012',current_date - 1,'93','https://prospectos.invalid/fictif-test/012'),
  ('FICTIF-TEST-013','TRANSFERT_SIEGE','000000013','FICTIF TEST 013',current_date - 1,'94','https://prospectos.invalid/fictif-test/013'),
  ('FICTIF-TEST-014','VENTE_FONDS','000000014','FICTIF TEST 014',current_date - 1,'94','https://prospectos.invalid/fictif-test/014'),
  ('FICTIF-TEST-015','ETABLISSEMENT','000000015','FICTIF TEST 015',current_date - 1,'95','https://prospectos.invalid/fictif-test/015'),
  ('FICTIF-TEST-016','CREATION','000000016','FICTIF TEST 016',current_date - 1,'95','https://prospectos.invalid/fictif-test/016'),
  ('FICTIF-TEST-017','TRANSFERT_SIEGE','000000017','FICTIF TEST 017',current_date - 1,'14','https://prospectos.invalid/fictif-test/017'),
  ('FICTIF-TEST-018','VENTE_FONDS','000000019','FICTIF TEST 018',current_date - 1,'14','https://prospectos.invalid/fictif-test/018'),
  ('FICTIF-TEST-019','ETABLISSEMENT','000000020','FICTIF TEST 019',current_date - 1,'27','https://prospectos.invalid/fictif-test/019'),
  ('FICTIF-TEST-020','CREATION','000000021','FICTIF TEST 020',current_date - 1,'27','https://prospectos.invalid/fictif-test/020'),
  ('FICTIF-TEST-021','TRANSFERT_SIEGE','000000022','FICTIF TEST 021',current_date - 1,'50','https://prospectos.invalid/fictif-test/021'),
  ('FICTIF-TEST-022','VENTE_FONDS','000000023','FICTIF TEST 022',current_date - 1,'50','https://prospectos.invalid/fictif-test/022'),
  ('FICTIF-TEST-023','ETABLISSEMENT','000000024','FICTIF TEST 023',current_date - 1,'61','https://prospectos.invalid/fictif-test/023'),
  ('FICTIF-TEST-024','CREATION','000000025','FICTIF TEST 024',current_date - 1,'61','https://prospectos.invalid/fictif-test/024'),
  ('FICTIF-TEST-025','TRANSFERT_SIEGE','000000027','FICTIF TEST 025',current_date - 1,'76','https://prospectos.invalid/fictif-test/025'),
  ('FICTIF-TEST-026','VENTE_FONDS','000000028','FICTIF TEST 026',current_date - 1,'76','https://prospectos.invalid/fictif-test/026'),
  ('FICTIF-TEST-027','ETABLISSEMENT','000000029','FICTIF TEST 027',current_date - 1,'09','https://prospectos.invalid/fictif-test/027'),
  ('FICTIF-TEST-028','CREATION','000000030','FICTIF TEST 028',current_date - 1,'09','https://prospectos.invalid/fictif-test/028'),
  ('FICTIF-TEST-029','TRANSFERT_SIEGE','000000031','FICTIF TEST 029',current_date - 1,'11','https://prospectos.invalid/fictif-test/029'),
  ('FICTIF-TEST-030','VENTE_FONDS','000000032','FICTIF TEST 030',current_date - 1,'11','https://prospectos.invalid/fictif-test/030'),
  ('FICTIF-TEST-031','ETABLISSEMENT','000000033','FICTIF TEST 031',current_date - 1,'12','https://prospectos.invalid/fictif-test/031'),
  ('FICTIF-TEST-032','CREATION','000000035','FICTIF TEST 032',current_date - 1,'12','https://prospectos.invalid/fictif-test/032'),
  ('FICTIF-TEST-033','TRANSFERT_SIEGE','000000036','FICTIF TEST 033',current_date - 1,'30','https://prospectos.invalid/fictif-test/033'),
  ('FICTIF-TEST-034','VENTE_FONDS','000000037','FICTIF TEST 034',current_date - 1,'30','https://prospectos.invalid/fictif-test/034'),
  ('FICTIF-TEST-035','ETABLISSEMENT','000000038','FICTIF TEST 035',current_date - 1,'31','https://prospectos.invalid/fictif-test/035'),
  ('FICTIF-TEST-036','CREATION','000000039','FICTIF TEST 036',current_date - 1,'31','https://prospectos.invalid/fictif-test/036'),
  ('FICTIF-TEST-037','TRANSFERT_SIEGE','000000040','FICTIF TEST 037',current_date - 1,'32','https://prospectos.invalid/fictif-test/037'),
  ('FICTIF-TEST-038','VENTE_FONDS','000000041','FICTIF TEST 038',current_date - 1,'32','https://prospectos.invalid/fictif-test/038'),
  ('FICTIF-TEST-039','ETABLISSEMENT','000000043','FICTIF TEST 039',current_date - 1,'34','https://prospectos.invalid/fictif-test/039'),
  ('FICTIF-TEST-040','CREATION','000000044','FICTIF TEST 040',current_date - 1,'34','https://prospectos.invalid/fictif-test/040'),
  ('FICTIF-TEST-041','TRANSFERT_SIEGE','000000045','FICTIF TEST 041',current_date - 1,'46','https://prospectos.invalid/fictif-test/041'),
  ('FICTIF-TEST-042','VENTE_FONDS','000000046','FICTIF TEST 042',current_date - 1,'46','https://prospectos.invalid/fictif-test/042'),
  ('FICTIF-TEST-043','ETABLISSEMENT','000000047','FICTIF TEST 043',current_date - 1,'48','https://prospectos.invalid/fictif-test/043'),
  ('FICTIF-TEST-044','CREATION','000000048','FICTIF TEST 044',current_date - 1,'48','https://prospectos.invalid/fictif-test/044'),
  ('FICTIF-TEST-045','TRANSFERT_SIEGE','000000049','FICTIF TEST 045',current_date - 1,'65','https://prospectos.invalid/fictif-test/045'),
  ('FICTIF-TEST-046','VENTE_FONDS','000000050','FICTIF TEST 046',current_date - 1,'65','https://prospectos.invalid/fictif-test/046'),
  ('FICTIF-TEST-047','ETABLISSEMENT','000000051','FICTIF TEST 047',current_date - 1,'66','https://prospectos.invalid/fictif-test/047'),
  ('FICTIF-TEST-048','CREATION','000000052','FICTIF TEST 048',current_date - 1,'66','https://prospectos.invalid/fictif-test/048'),
  ('FICTIF-TEST-049','TRANSFERT_SIEGE','000000053','FICTIF TEST 049',current_date - 1,'81','https://prospectos.invalid/fictif-test/049'),
  ('FICTIF-TEST-050','VENTE_FONDS','000000054','FICTIF TEST 050',current_date - 1,'81','https://prospectos.invalid/fictif-test/050'),
  ('FICTIF-TEST-051','ETABLISSEMENT','000000055','FICTIF TEST 051',current_date - 1,'82','https://prospectos.invalid/fictif-test/051'),
  ('FICTIF-TEST-052','CREATION','000000056','FICTIF TEST 052',current_date - 1,'82','https://prospectos.invalid/fictif-test/052'),
  ('FICTIF-TEST-053','TRANSFERT_SIEGE','000000057','FICTIF TEST 053',current_date - 1,'16','https://prospectos.invalid/fictif-test/053'),
  ('FICTIF-TEST-054','VENTE_FONDS','000000058','FICTIF TEST 054',current_date - 1,'16','https://prospectos.invalid/fictif-test/054'),
  ('FICTIF-TEST-055','ETABLISSEMENT','000000060','FICTIF TEST 055',current_date - 1,'17','https://prospectos.invalid/fictif-test/055'),
  ('FICTIF-TEST-056','CREATION','000000061','FICTIF TEST 056',current_date - 1,'17','https://prospectos.invalid/fictif-test/056'),
  ('FICTIF-TEST-057','TRANSFERT_SIEGE','000000062','FICTIF TEST 057',current_date - 1,'19','https://prospectos.invalid/fictif-test/057'),
  ('FICTIF-TEST-058','VENTE_FONDS','000000063','FICTIF TEST 058',current_date - 1,'19','https://prospectos.invalid/fictif-test/058'),
  ('FICTIF-TEST-059','ETABLISSEMENT','000000064','FICTIF TEST 059',current_date - 1,'23','https://prospectos.invalid/fictif-test/059'),
  ('FICTIF-TEST-060','CREATION','000000065','FICTIF TEST 060',current_date - 1,'23','https://prospectos.invalid/fictif-test/060'),
  ('FICTIF-TEST-061','TRANSFERT_SIEGE','000000066','FICTIF TEST 061',current_date - 1,'24','https://prospectos.invalid/fictif-test/061'),
  ('FICTIF-TEST-062','VENTE_FONDS','000000068','FICTIF TEST 062',current_date - 1,'24','https://prospectos.invalid/fictif-test/062'),
  ('FICTIF-TEST-063','ETABLISSEMENT','000000069','FICTIF TEST 063',current_date - 1,'33','https://prospectos.invalid/fictif-test/063'),
  ('FICTIF-TEST-064','CREATION','000000070','FICTIF TEST 064',current_date - 1,'33','https://prospectos.invalid/fictif-test/064'),
  ('FICTIF-TEST-065','TRANSFERT_SIEGE','000000071','FICTIF TEST 065',current_date - 1,'40','https://prospectos.invalid/fictif-test/065'),
  ('FICTIF-TEST-066','VENTE_FONDS','000000072','FICTIF TEST 066',current_date - 1,'40','https://prospectos.invalid/fictif-test/066'),
  ('FICTIF-TEST-067','ETABLISSEMENT','000000073','FICTIF TEST 067',current_date - 1,'47','https://prospectos.invalid/fictif-test/067'),
  ('FICTIF-TEST-068','CREATION','000000074','FICTIF TEST 068',current_date - 1,'47','https://prospectos.invalid/fictif-test/068'),
  ('FICTIF-TEST-069','TRANSFERT_SIEGE','000000076','FICTIF TEST 069',current_date - 1,'64','https://prospectos.invalid/fictif-test/069'),
  ('FICTIF-TEST-070','VENTE_FONDS','000000077','FICTIF TEST 070',current_date - 1,'64','https://prospectos.invalid/fictif-test/070'),
  ('FICTIF-TEST-071','ETABLISSEMENT','000000078','FICTIF TEST 071',current_date - 1,'79','https://prospectos.invalid/fictif-test/071'),
  ('FICTIF-TEST-072','CREATION','000000079','FICTIF TEST 072',current_date - 1,'79','https://prospectos.invalid/fictif-test/072'),
  ('FICTIF-TEST-073','TRANSFERT_SIEGE','000000080','FICTIF TEST 073',current_date - 1,'86','https://prospectos.invalid/fictif-test/073'),
  ('FICTIF-TEST-074','VENTE_FONDS','000000081','FICTIF TEST 074',current_date - 1,'86','https://prospectos.invalid/fictif-test/074'),
  ('FICTIF-TEST-075','ETABLISSEMENT','000000082','FICTIF TEST 075',current_date - 1,'87','https://prospectos.invalid/fictif-test/075'),
  ('FICTIF-TEST-076','CREATION','000000084','FICTIF TEST 076',current_date - 1,'87','https://prospectos.invalid/fictif-test/076'),
  ('FICTIF-TEST-077','TRANSFERT_SIEGE','000000085','FICTIF TEST 077',current_date - 1,'22','https://prospectos.invalid/fictif-test/077'),
  ('FICTIF-TEST-078','VENTE_FONDS','000000086','FICTIF TEST 078',current_date - 1,'22','https://prospectos.invalid/fictif-test/078'),
  ('FICTIF-TEST-079','ETABLISSEMENT','000000087','FICTIF TEST 079',current_date - 1,'29','https://prospectos.invalid/fictif-test/079'),
  ('FICTIF-TEST-080','CREATION','000000088','FICTIF TEST 080',current_date - 1,'29','https://prospectos.invalid/fictif-test/080'),
  ('FICTIF-TEST-081','TRANSFERT_SIEGE','000000089','FICTIF TEST 081',current_date - 1,'35','https://prospectos.invalid/fictif-test/081'),
  ('FICTIF-TEST-082','VENTE_FONDS','000000090','FICTIF TEST 082',current_date - 1,'35','https://prospectos.invalid/fictif-test/082'),
  ('FICTIF-TEST-083','ETABLISSEMENT','000000092','FICTIF TEST 083',current_date - 1,'56','https://prospectos.invalid/fictif-test/083'),
  ('FICTIF-TEST-084','CREATION','000000093','FICTIF TEST 084',current_date - 1,'56','https://prospectos.invalid/fictif-test/084')
 ) as v(sid,kind,siren,nm,pub,dep,url)
 on conflict (source,source_id) do nothing
 returning 1),
ca as (
 insert into public.company_cache(siren,name,naf,legal_form,employee_band,active,individual,opposition,department,commune,fetched_at,expires_at)
 select v.siren,v.nm,'81.21Z','5710','NN',true,false,false,v.dep,'Commune fictive',now(),now()+interval '30 days'
 from (values
  ('000000001','FICTIF TEST 001','75'),
  ('000000002','FICTIF TEST 002','75'),
  ('000000003','FICTIF TEST 003','77'),
  ('000000004','FICTIF TEST 004','77'),
  ('000000005','FICTIF TEST 005','78'),
  ('000000006','FICTIF TEST 006','78'),
  ('000000007','FICTIF TEST 007','91'),
  ('000000008','FICTIF TEST 008','91'),
  ('000000009','FICTIF TEST 009','92'),
  ('000000010','FICTIF TEST 010','92'),
  ('000000011','FICTIF TEST 011','93'),
  ('000000012','FICTIF TEST 012','93'),
  ('000000013','FICTIF TEST 013','94'),
  ('000000014','FICTIF TEST 014','94'),
  ('000000015','FICTIF TEST 015','95'),
  ('000000016','FICTIF TEST 016','95'),
  ('000000017','FICTIF TEST 017','14'),
  ('000000019','FICTIF TEST 018','14'),
  ('000000020','FICTIF TEST 019','27'),
  ('000000021','FICTIF TEST 020','27'),
  ('000000022','FICTIF TEST 021','50'),
  ('000000023','FICTIF TEST 022','50'),
  ('000000024','FICTIF TEST 023','61'),
  ('000000025','FICTIF TEST 024','61'),
  ('000000027','FICTIF TEST 025','76'),
  ('000000028','FICTIF TEST 026','76'),
  ('000000029','FICTIF TEST 027','09'),
  ('000000030','FICTIF TEST 028','09'),
  ('000000031','FICTIF TEST 029','11'),
  ('000000032','FICTIF TEST 030','11'),
  ('000000033','FICTIF TEST 031','12'),
  ('000000035','FICTIF TEST 032','12'),
  ('000000036','FICTIF TEST 033','30'),
  ('000000037','FICTIF TEST 034','30'),
  ('000000038','FICTIF TEST 035','31'),
  ('000000039','FICTIF TEST 036','31'),
  ('000000040','FICTIF TEST 037','32'),
  ('000000041','FICTIF TEST 038','32'),
  ('000000043','FICTIF TEST 039','34'),
  ('000000044','FICTIF TEST 040','34'),
  ('000000045','FICTIF TEST 041','46'),
  ('000000046','FICTIF TEST 042','46'),
  ('000000047','FICTIF TEST 043','48'),
  ('000000048','FICTIF TEST 044','48'),
  ('000000049','FICTIF TEST 045','65'),
  ('000000050','FICTIF TEST 046','65'),
  ('000000051','FICTIF TEST 047','66'),
  ('000000052','FICTIF TEST 048','66'),
  ('000000053','FICTIF TEST 049','81'),
  ('000000054','FICTIF TEST 050','81'),
  ('000000055','FICTIF TEST 051','82'),
  ('000000056','FICTIF TEST 052','82'),
  ('000000057','FICTIF TEST 053','16'),
  ('000000060','FICTIF TEST 055','17'),
  ('000000062','FICTIF TEST 057','19'),
  ('000000064','FICTIF TEST 059','23'),
  ('000000066','FICTIF TEST 061','24'),
  ('000000069','FICTIF TEST 063','33'),
  ('000000071','FICTIF TEST 065','40'),
  ('000000073','FICTIF TEST 067','47'),
  ('000000076','FICTIF TEST 069','64'),
  ('000000078','FICTIF TEST 071','79'),
  ('000000080','FICTIF TEST 073','86'),
  ('000000082','FICTIF TEST 075','87'),
  ('000000085','FICTIF TEST 077','22'),
  ('000000086','FICTIF TEST 078','22'),
  ('000000087','FICTIF TEST 079','29'),
  ('000000088','FICTIF TEST 080','29'),
  ('000000089','FICTIF TEST 081','35'),
  ('000000090','FICTIF TEST 082','35'),
  ('000000092','FICTIF TEST 083','56'),
  ('000000093','FICTIF TEST 084','56')
 ) as v(siren,nm,dep)
 on conflict (siren) do nothing
 returning 1),
cov as (delete from prospectos_private.watch_coverage returning 1)
select (select count(*) from ev) as events_inserted, (select count(*) from ca) as companies_inserted, (select count(*) from cov) as coverage_cache_cleared;
