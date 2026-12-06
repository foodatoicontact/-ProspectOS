-- 070 — Purge des fiches TEST de l'organisation du propriétaire (owner decision, 6 Dec. 2026, option a).
-- Four synthetic records (« TEST — … », sites *.fixture.example) were created in production in Sept. 2026 by the TEST
-- discovery source, before it was removed from the deployed app (11 Nov. 2026; scripts/refuse-production.mjs now also
-- keeps it away from the production database). None is used by a demo link. They are removed with everything that
-- hangs on them, after ONE organisation-level event that keeps the audit: the records' ids, the counts removed per
-- table, the date and the actor (the organisation's owner, whose decision it is).
--
-- Selection: only the four ids below AND only while the record is still a TEST record (name « TEST — », site under
-- .fixture.example) AND not used by a demo link. Anywhere else (staging, a record renamed since), nothing happens.
-- The three TEST records of two other organisations are NOT touched (their owners decide).
-- The journal entries of these four records are removed with them (the journal is append-only: its trigger is switched
-- off for this statement only, as the table owner); the purge event above keeps their count.
-- Nothing else is touched: no policy, entitlement, billing, quota or partner object; no other record.
--
-- Rollback: none (the rows are synthetic and gone); the purge event records what was removed.
begin;

create temporary table purge_targets on commit drop as
 select p.id,p.organization_id,p.name from public.prospects p
 where p.id in ('995f6537-3ed9-45bf-9bb3-d3a9bf11deb2','89ae934d-14dc-446e-a58f-3cef8e8d631a','ba73ef48-30d1-41b2-9931-3abdd158f90e','4f7fe09f-0c82-433e-ba73-6a6f776a5b6d')
  and p.name like 'TEST — %' and p.website ~ '^https://[a-z0-9-]+\.fixture\.example(/|$)'
  and not exists(select 1 from public.demo_shares d where d.project_id=p.project_id);

create temporary table purge_counts on commit drop as
 select t.organization_id,
  jsonb_build_object(
   'prospects',(select count(*) from purge_targets x where x.organization_id=t.organization_id),
   'events',(select count(*) from public.events e where e.prospect_id in (select id from purge_targets)),
   'evidence',(select count(*) from public.evidence e where e.prospect_id in (select id from purge_targets)),
   'prospect_observations',(select count(*) from public.prospect_observations o where o.prospect_id in (select id from purge_targets)),
   'discovery_results',(select count(*) from public.discovery_results r where r.prospect_id in (select id from purge_targets) or r.duplicate_of in (select id from purge_targets)),
   'outreach',(select count(*) from public.outreach o where o.prospect_id in (select id from purge_targets)),
   'channels',(select count(*) from public.channels c where c.prospect_id in (select id from purge_targets)),
   'signals',(select count(*) from public.signals s where s.prospect_id in (select id from purge_targets)),
   'contact_snapshots',(select count(*) from public.contact_snapshots c where c.prospect_id in (select id from purge_targets)),
   'monitored_prospects',(select count(*) from public.monitored_prospects m where m.prospect_id in (select id from purge_targets)),
   'signal_discovery_candidates',(select count(*) from public.signal_discovery_candidates c where c.prospect_id in (select id from purge_targets)),
   'nba_actions',(select count(*) from public.nba_actions a where a.prospect_id in (select id from purge_targets)),
   'prospect_public_content',(select count(*) from public.prospect_public_content c where c.prospect_id in (select id from purge_targets))) counts,
  (select jsonb_agg(x.id order by x.id) from purge_targets x where x.organization_id=t.organization_id) ids
 from (select distinct organization_id from purge_targets) t;

-- The audit first: one organisation-level event per organisation (no record id column: the records are going away).
insert into public.events(organization_id,prospect_id,actor_id,kind,payload)
select c.organization_id,null,
 (select m.user_id from public.memberships m where m.organization_id=c.organization_id and m.role='owner' order by m.created_at,m.user_id limit 1),
 'prospects.purged',
 jsonb_build_object('reason','test_fixtures','decision','owner decision 6 Dec. 2026 (migration 070)','prospect_ids',c.ids,'counts',c.counts,'purged_at',now())
from purge_counts c;

-- Then the records and everything that hangs on them, as the table owner (user triggers off for these statements only:
-- the journal is append-only and the evidence trigger would write a new entry on the record being removed).
alter table public.events disable trigger user;
alter table public.evidence disable trigger user;
alter table public.prospect_observations disable trigger user;
alter table public.discovery_results disable trigger user;
alter table public.outreach disable trigger user;
alter table public.channels disable trigger user;
alter table public.signals disable trigger user;
alter table public.contact_snapshots disable trigger user;
alter table public.monitored_prospects disable trigger user;
alter table public.signal_discovery_candidates disable trigger user;
alter table public.prospects disable trigger user;

delete from public.signal_discovery_candidates where prospect_id in (select id from purge_targets);
delete from public.prospect_observations where prospect_id in (select id from purge_targets);
delete from public.evidence where prospect_id in (select id from purge_targets);
delete from public.discovery_results where prospect_id in (select id from purge_targets) or duplicate_of in (select id from purge_targets);
delete from public.outreach where prospect_id in (select id from purge_targets);
delete from public.channels where prospect_id in (select id from purge_targets);
delete from public.signals where prospect_id in (select id from purge_targets);
delete from public.contact_snapshots where prospect_id in (select id from purge_targets);
delete from public.monitored_prospects where prospect_id in (select id from purge_targets);
delete from public.events where prospect_id in (select id from purge_targets);
delete from public.prospects where id in (select id from purge_targets);

alter table public.prospects enable trigger user;
alter table public.signal_discovery_candidates enable trigger user;
alter table public.monitored_prospects enable trigger user;
alter table public.contact_snapshots enable trigger user;
alter table public.signals enable trigger user;
alter table public.channels enable trigger user;
alter table public.outreach enable trigger user;
alter table public.discovery_results enable trigger user;
alter table public.prospect_observations enable trigger user;
alter table public.evidence enable trigger user;
alter table public.events enable trigger user;

commit;
