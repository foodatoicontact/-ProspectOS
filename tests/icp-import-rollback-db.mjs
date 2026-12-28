// Rollback of migration 041 (db/rollbacks/041_icp_import.down.sql, docs/ICP_IMPORT_E2E.md §D), on real PostgreSQL (PGlite)
// with the full migration chain: after 041 and then the rollback, the catalogue (tables, columns, functions, triggers,
// policies, indexes, grants on functions) is exactly the one before 041, the staging history row is gone, and the
// rows of the existing tables are untouched. The rollback is never a migration: no runner applies db/rollbacks.
import { strict as assert } from 'node:assert';
import { readFile, readdir } from 'node:fs/promises';
import { PGlite } from '@electric-sql/pglite';

const db = new PGlite();
const results = [];
async function check(name, fn) {
  try { await fn(); results.push([name, 'PASS', '']); }
  catch (error) { results.push([name, 'FAIL', String(error?.message ?? error).split('\n')[0]]); }
}
const CATALOGUE = `
 select 'rel:'||n.nspname||'.'||c.relname||':'||c.relkind::text from pg_class c join pg_namespace n on n.oid=c.relnamespace
  where n.nspname in ('public','prospectos_private','auth','supabase_migrations')
 union all select 'col:'||table_schema||'.'||table_name||'.'||column_name||':'||data_type||':'||is_nullable||':'||coalesce(column_default,'')
  from information_schema.columns where table_schema in ('public','prospectos_private')
 union all select 'fn:'||n.nspname||'.'||p.proname||'('||pg_get_function_identity_arguments(p.oid)||'):'||md5(p.prosrc)||':'||coalesce(array_to_string(p.proacl,','),'')
  from pg_proc p join pg_namespace n on n.oid=p.pronamespace where n.nspname in ('public','prospectos_private')
 union all select 'trg:'||c.relname||'.'||t.tgname||':'||pg_get_triggerdef(t.oid) from pg_trigger t join pg_class c on c.oid=t.tgrelid where not t.tgisinternal
 union all select 'pol:'||schemaname||'.'||tablename||'.'||policyname||':'||coalesce(qual,'')||':'||coalesce(with_check,'') from pg_policies
 union all select 'con:'||conrelid::regclass::text||'.'||conname||':'||pg_get_constraintdef(oid) from pg_constraint where connamespace in ('public'::regnamespace)
 order by 1`;
const catalogue = async () => (await db.query(CATALOGUE)).rows.map(r => Object.values(r)[0]);

try {
  await db.exec(`
    create role anon nologin; create role authenticated nologin; create role service_role nologin bypassrls;
    create schema auth; create table auth.users (id uuid primary key, email text);
    create function auth.uid() returns uuid language sql stable as $$ select nullif(current_setting('request.jwt.claim.sub', true), '')::uuid $$;
    grant usage on schema auth, public to anon, authenticated, service_role;
    grant execute on function auth.uid() to anon, authenticated, service_role;
    create schema supabase_migrations;
    create table supabase_migrations.schema_migrations (version text primary key, name text, statements text[], created_by text);
  `);
  await db.exec(await readFile(new URL('../db/schema.sql', import.meta.url), 'utf8'));
  const files = (await readdir(new URL('../db/migrations/', import.meta.url))).filter(f => f.endsWith('.sql')).sort();
  const before041 = files.filter(f => f < '041_'), from041 = files.filter(f => f >= '041_');
  // 042 (demo links) came after 041 and is independent of it: its own tables and functions, and of the ICP it only copies
  // icps.name and icps.criteria, which exist since the base schema. It is not applied here: this test pins the rollback of
  // 041 on the chain that ends with it. A later migration that depends on 041 must come with its own rollback order.
  // 060 (cockpit, écran Pipeline, Owner decision (26 nov. 2026)): reviewed — its own tables (stage, append-only moves) and admin-only functions; nothing else touched.
  // 061 (pages Créations d'entreprises, Owner decision (30 nov. 2026)): reviewed — its own public table of aggregates and one server-only writer; nothing else touched.
  assert.deepEqual(from041, ['041_icp_import.sql', '042_demo_shares.sql', '043_dedicated_tracking.sql', '044_notification_state.sql', '045_public_events.sql', '046_prospect_lists.sql', '047_rate_limits.sql', '048_retention.sql', '049_lead_base.sql', '050_prospect_siren.sql', '051_bodacc_sale_signal.sql', '052_partner_program.sql', '053_partner_applications_retention.sql', '054_bodacc_sale_rule_counts.sql', '055_public_event_reclassification.sql', '056_admin_cockpit.sql', '057_pwa_push.sql', '058_bodacc_sale_sellers.sql', '059_admin_clients.sql', '060_admin_pipeline.sql', '061_creation_figures.sql','062_trial_end_read_only.sql', '063_prospecting_opposition.sql', '064_phone_lookup.sql', '065_no_contact_data.sql', '066_whatsapp_links_masked.sql', '067_remove_email_prospecting.sql', '068_registry_exclusion.sql', '070_purge_test_fixtures.sql', '071_measure_test_accounts.sql', '072_watch_profiles.sql', '073_domiciliation.sql', '074_drop_watch_preview_relay.sql', '075_notice_confirmations.sql', '076_auto_verification.sql', '077_target_total_demo_audit.sql', '079_transfer_origins.sql', '080_reclass_v2.sql', '081_boamp_watch.sql', '085_boamp_zone.sql', '086_group_rule.sql', '087_demo_today_link.sql', '088_partner_space.sql', '089_monthly_quotas.sql', '092_discovery_results_cap.sql', '093_trial_fill.sql', '094_trial_verify.sql', '095_watch_self_service.sql', '096_watch_coverage.sql','097_watch_in_force.sql','098_watch_mails.sql','102_watch_daily_access.sql'], 'this rollback is written for 041; only reviewed independent migrations may follow');
  assert.doesNotMatch((await readFile(new URL('../db/migrations/042_demo_shares.sql', import.meta.url), 'utf8')).split('\n').filter(l => !l.trim().startsWith('--')).join('\n'), /icp_import|icp_profile|guard_icp_profile|validate_icp_import/i);
  assert.doesNotMatch((await readFile(new URL('../db/migrations/043_dedicated_tracking.sql', import.meta.url), 'utf8')).split('\n').filter(l => !l.trim().startsWith('--')).join('\n'), /icp_import|icp_profile|guard_icp_profile|validate_icp_import/i);
  assert.doesNotMatch((await readFile(new URL('../db/migrations/044_notification_state.sql', import.meta.url), 'utf8')).split('\n').filter(l => !l.trim().startsWith('--')).join('\n'), /icp_import|icp_profile|guard_icp_profile|validate_icp_import/i);
  assert.doesNotMatch((await readFile(new URL('../db/migrations/045_public_events.sql', import.meta.url), 'utf8')).split('\n').filter(l => !l.trim().startsWith('--')).join('\n'), /icp_import|icp_profile|guard_icp_profile|validate_icp_import/i);
  assert.doesNotMatch((await readFile(new URL('../db/migrations/046_prospect_lists.sql', import.meta.url), 'utf8')).split('\n').filter(l => !l.trim().startsWith('--')).join('\n'), /icp_import|icp_profile|guard_icp_profile|validate_icp_import/i);
  assert.doesNotMatch((await readFile(new URL('../db/migrations/047_rate_limits.sql', import.meta.url), 'utf8')).split('\n').filter(l => !l.trim().startsWith('--')).join('\n'), /icp_import|icp_profile|guard_icp_profile|validate_icp_import/i);
  assert.doesNotMatch((await readFile(new URL('../db/migrations/048_retention.sql', import.meta.url), 'utf8')).split('\n').filter(l => !l.trim().startsWith('--')).join('\n'), /icp_import|icp_profile|guard_icp_profile|validate_icp_import/i);
  assert.doesNotMatch((await readFile(new URL('../db/migrations/049_lead_base.sql', import.meta.url), 'utf8')).split('\n').filter(l => !l.trim().startsWith('--')).join('\n'), /icp_import|icp_profile|guard_icp_profile|validate_icp_import/i);
  assert.doesNotMatch((await readFile(new URL('../db/migrations/050_prospect_siren.sql', import.meta.url), 'utf8')).split('\n').filter(l => !l.trim().startsWith('--')).join('\n'), /icp_import|icp_profile|guard_icp_profile|validate_icp_import/i);
  assert.doesNotMatch((await readFile(new URL('../db/migrations/051_bodacc_sale_signal.sql', import.meta.url), 'utf8')).split('\n').filter(l => !l.trim().startsWith('--')).join('\n'), /icp_import|icp_profile|guard_icp_profile|validate_icp_import/i);
  assert.doesNotMatch((await readFile(new URL('../db/migrations/052_partner_program.sql', import.meta.url), 'utf8')).split('\n').filter(l => !l.trim().startsWith('--')).join('\n'), /icp_import|icp_profile|guard_icp_profile|validate_icp_import/i);
  assert.doesNotMatch((await readFile(new URL('../db/migrations/053_partner_applications_retention.sql', import.meta.url), 'utf8')).split('\n').filter(l => !l.trim().startsWith('--')).join('\n'), /icp_import|icp_profile|guard_icp_profile|validate_icp_import/i);
  assert.doesNotMatch((await readFile(new URL('../db/migrations/054_bodacc_sale_rule_counts.sql', import.meta.url), 'utf8')).split('\n').filter(l => !l.trim().startsWith('--')).join('\n'), /icp_import|icp_profile|guard_icp_profile|validate_icp_import/i);
  // 056 (admin cockpit, owner decision 26 nov. 2026): reviewed — four AFTER triggers that only insert into admin_events.
  assert.doesNotMatch((await readFile(new URL('../db/migrations/055_public_event_reclassification.sql', import.meta.url), 'utf8')).split('\n').filter(l => !l.trim().startsWith('--')).join('\n'), /icp_import|icp_profile|guard_icp_profile|validate_icp_import/i);
  assert.doesNotMatch((await readFile(new URL('../db/migrations/056_admin_cockpit.sql', import.meta.url), 'utf8')).split('\n').filter(l => !l.trim().startsWith('--')).join('\n'), /icp_import|icp_profile|guard_icp_profile|validate_icp_import/i);
  // 059 (cockpit, écran Clients, owner decision 26 nov. 2026): reviewed — append-only notes and read functions only.
  assert.doesNotMatch((await readFile(new URL('../db/migrations/059_admin_clients.sql', import.meta.url), 'utf8')).split('\n').filter(l => !l.trim().startsWith('--')).join('\n'), /icp_import|icp_profile|guard_icp_profile|validate_icp_import/i);
  // 060 (cockpit, écran Pipeline, Owner decision (26 nov. 2026)): reviewed — its own tables (stage, append-only moves) and admin-only functions; nothing else touched.
  assert.doesNotMatch((await readFile(new URL('../db/migrations/060_admin_pipeline.sql', import.meta.url), 'utf8')).split('\n').filter(l => !l.trim().startsWith('--')).join('\n'), /icp_import|icp_profile|guard_icp_profile|validate_icp_import/i);
  // 061 (pages Créations d'entreprises, Owner decision (30 nov. 2026)): reviewed — its own public table of aggregates and one server-only writer; nothing else touched.
  assert.doesNotMatch((await readFile(new URL('../db/migrations/061_creation_figures.sql', import.meta.url), 'utf8')).split('\n').filter(l => !l.trim().startsWith('--')).join('\n'), /icp_import|icp_profile|guard_icp_profile|validate_icp_import/i);
  // 064 (téléphone de l'entreprise, Owner decision (5 Dec. 2026)): reviewed — its own tables and functions; no ICP, no policy.
  assert.doesNotMatch((await readFile(new URL('../db/migrations/064_phone_lookup.sql', import.meta.url), 'utf8')).split('\n').filter(l => !l.trim().startsWith('--')).join('\n'), /icp_import|icp_profile|guard_icp_profile|validate_icp_import|public\.icps\b|create policy|drop policy/i);
  // Owner decision (5 Dec. 2026, PR D1): 065 (no stored phone or e-mail) touches none of these.
  assert.doesNotMatch((await readFile(new URL('../db/migrations/065_no_contact_data.sql', import.meta.url), 'utf8')).split('\n').filter(l => !l.trim().startsWith('--')).join('\n'), /icp_import|icp_profile|guard_icp_profile|validate_icp_import|public\.icps\b|create policy|drop policy/i);
  // Owner decision (5 Dec. 2026): 066 (WhatsApp links are numbers) touches none of these either.
  assert.doesNotMatch((await readFile(new URL('../db/migrations/066_whatsapp_links_masked.sql', import.meta.url), 'utf8')).split('\n').filter(l => !l.trim().startsWith('--')).join('\n'), /icp_import|icp_profile|guard_icp_profile|validate_icp_import|public\.icps\b|create policy|drop policy/i);
  // Owner decision (5 Dec. 2026): 067 (prospecting e-mail removed: its own empty tables and functions) touches none of these.
  assert.doesNotMatch((await readFile(new URL('../db/migrations/067_remove_email_prospecting.sql', import.meta.url), 'utf8')).split('\n').filter(l => !l.trim().startsWith('--')).join('\n'), /icp_import|icp_profile|guard_icp_profile|validate_icp_import|public\.icps\b|create policy|drop policy/i);
  // 068 (Owner decision, 6 Dec. 2026) redefines claim_demo_share: its copy of the source project's ICPs is the 042/063 statement,
  // unchanged (asserted equal below); apart from it, 068 touches nothing of the ICP import.
  // 070 (Owner decision, 6 Dec. 2026): the purge of the TEST records touches nothing of the ICP import.
  assert.doesNotMatch((await readFile(new URL('../db/migrations/070_purge_test_fixtures.sql', import.meta.url), 'utf8')).split('\n').filter(l => !l.trim().startsWith('--')).join('\n'), /icp_import|icp_profile|guard_icp_profile|validate_icp_import|public\.icps\b|create policy|drop policy/i);
  // 071 (Owner decision, 6 Dec. 2026): test-account marker and 48-hour indicator — no billing, membership or evidence write.
  assert.doesNotMatch((await readFile(new URL('../db/migrations/071_measure_test_accounts.sql', import.meta.url), 'utf8')).split('\n').filter(l => !l.trim().startsWith('--')).join('\n'), /icp_import|icp_profile|guard_icp_profile|validate_icp_import|public\.icps\b|create policy|drop policy/i);
  // 072 (Owner decision, 6 Dec. 2026): watch profiles (PR C, C1) — its own table and policies, a read-only counts function.
  assert.doesNotMatch((await readFile(new URL('../db/migrations/072_watch_profiles.sql', import.meta.url), 'utf8')).split('\n').filter(l => !l.trim().startsWith('--')).join('\n').replace(/create policy watch_profiles_\w+ on public\.watch_profiles\b/g,'').replace(/drop policy if exists watch_profiles_\w+ on public\.watch_profiles;/g,''), /icp_import|icp_profile|guard_icp_profile|validate_icp_import|public\.icps\b|create policy|drop policy/i);
  // 073 (Owner decision, 6 Dec. 2026): domiciliation fingerprint and arrondissements (C1-bis) — one column on public_events, a backfill bookkeeping table and functions; no billing, entitlement, evidence or policy object.
  assert.doesNotMatch((await readFile(new URL('../db/migrations/073_domiciliation.sql', import.meta.url), 'utf8')).split('\n').filter(l => !l.trim().startsWith('--')).join('\n'), /icp_import|icp_profile|guard_icp_profile|validate_icp_import|public\.icps\b|create policy|drop policy/i);
  { const m068 = (await readFile(new URL('../db/migrations/068_registry_exclusion.sql', import.meta.url), 'utf8')).split('\n').filter(l => !l.trim().startsWith('--')).join('\n');
    const copy = ' insert into public.icps(organization_id,project_id,name,criteria)\n  select tenant,target_project,i.name,i.criteria from public.icps i where i.project_id=s.project_id and i.organization_id=s.organization_id;';
    assert.ok(m068.includes(copy) && (await readFile(new URL('../db/migrations/063_prospecting_opposition.sql', import.meta.url), 'utf8')).includes(copy), 'the same ICP copy as 063');
    assert.doesNotMatch(m068.replace(copy, ''), /icp_import|icp_profile|guard_icp_profile|validate_icp_import|public\.icps\b|create policy|drop policy/i); }
  // 063 (opposition à la prospection, Owner request (5 Dec. 2026)): reviewed — no policy change; its only icps write is the demo
  // copy of claim_demo_share (042), unchanged but for the flagged prospects it leaves out.
  { const m063 = (await readFile(new URL('../db/migrations/063_prospecting_opposition.sql', import.meta.url), 'utf8')).split('\n').filter(l => !l.trim().startsWith('--')).join('\n');
    assert.doesNotMatch(m063, /create policy|drop policy/i);
    assert.equal((m063.match(/(insert into|update|delete from) public\.icps\b/gi) ?? []).length, 1); }
  // 062 (fin d'essai, Owner decision (5 Dec. 2026)): the icps write policies gain the open-access condition; nothing of the ICP import.
  assert.doesNotMatch((await readFile(new URL('../db/migrations/062_trial_end_read_only.sql', import.meta.url), 'utf8')).split('\n').filter(l => !l.trim().startsWith('--')).join('\n'), /icp_import|icp_profile|guard_icp_profile|validate_icp_import/i);
  // 058 (sellers of the BODACC sales, owner decision 26 nov. 2026): reviewed — public_events columns, ingestion, enrichment, search.
  assert.doesNotMatch((await readFile(new URL('../db/migrations/058_bodacc_sale_sellers.sql', import.meta.url), 'utf8')).split('\n').filter(l => !l.trim().startsWith('--')).join('\n'), /icp_import|icp_profile|guard_icp_profile|validate_icp_import/i);
  // 057 (PWA, owner decision 26 nov. 2026): reviewed — push settings, subscriptions and queue; triggers only queue notifications.
  assert.doesNotMatch((await readFile(new URL('../db/migrations/057_pwa_push.sql', import.meta.url), 'utf8')).split('\n').filter(l => !l.trim().startsWith('--')).join('\n'), /icp_import|icp_profile|guard_icp_profile|validate_icp_import/i);
  for (const f of before041) await db.exec(await readFile(new URL(`../db/migrations/${f}`, import.meta.url), 'utf8'));
  await db.query(`insert into auth.users(id,email) values ('00000000-0000-4000-8000-0000000000a1','a@client.fr')`);
  await db.query(`insert into supabase_migrations.schema_migrations(version,name) values ('20261101214740','040_morning_digest')`);
  const reference = await catalogue();
  const rowsOf = async () => (await db.query(`select (select count(*) from auth.users) u,(select count(*) from public.icps) i,(select count(*) from supabase_migrations.schema_migrations) m`)).rows[0];

  await db.exec(await readFile(new URL('../db/migrations/041_icp_import.sql', import.meta.url), 'utf8'));
  await db.query(`insert into supabase_migrations.schema_migrations(version,name) values ('20261105000000','041_icp_import')`);
  const applied = await catalogue();
  const rollback = await readFile(new URL('../db/rollbacks/041_icp_import.down.sql', import.meta.url), 'utf8');

  await check('041 adds objects (the comparison is not vacuous)', async () => {
    assert.ok(applied.some(x => x.startsWith('rel:public.icp_imports:')));
    assert.ok(applied.some(x => x.startsWith('col:public.icps.profile:')));
    assert.ok(applied.length > reference.length);
  });
  await db.exec(rollback);
  await check('after the rollback, the catalogue equals the one before 041', async () => {
    const after = await catalogue();
    assert.deepEqual(after.filter(x => !reference.includes(x)), [], 'left behind');
    assert.deepEqual(reference.filter(x => !after.includes(x)), [], 'removed too much');
  });
  await check('the staging history row of 041 is gone, the others stay', async () => {
    const names = (await db.query(`select name from supabase_migrations.schema_migrations order by name`)).rows.map(r => r.name);
    assert.deepEqual(names, ['040_morning_digest']);
    assert.equal(Number((await rowsOf()).u), 1);
  });
  await check('the rollback is idempotent (a second run changes nothing)', async () => {
    const once = await catalogue(); await db.exec(rollback); assert.deepEqual(await catalogue(), once);
  });
  await check('041 applies again after the rollback', async () => {
    await db.exec(await readFile(new URL('../db/migrations/041_icp_import.sql', import.meta.url), 'utf8'));
    assert.deepEqual((await catalogue()).filter(x => !x.startsWith('rel:supabase_migrations')), applied.filter(x => !x.startsWith('rel:supabase_migrations')));
  });
  await check('the rollback is not a migration: no runner reads db/rollbacks', async () => {
    const runner = await readFile(new URL('../scripts/staging-migrate.sh', import.meta.url), 'utf8');
    assert.match(runner, /MIGRATIONS_DIR="\$TARGET\/db\/migrations"/);
    assert.ok(!runner.includes('rollbacks'));
    assert.match(rollback, /^begin;$/m); assert.match(rollback, /^commit;$/m);
  });
} catch (error) {
  results.push(['setup', 'FAIL', String(error?.message ?? error).split('\n')[0]]);
}
for (const [name, status, detail] of results) console.log(`${status}  ${name}${detail ? ` — ${detail}` : ''}`);
const failed = results.filter(r => r[1] !== 'PASS').length;
console.log(`${results.length - failed}/${results.length} PASS`);
process.exit(failed ? 1 : 0);
