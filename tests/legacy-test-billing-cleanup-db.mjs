// Migration 034 (one-off release of the Stripe TEST billing link of one Production account) against real PostgreSQL
// (PGlite) with the full migration chain. Pins: no-op when nothing of that account exists; the exact legacy state →
// that one billing row deleted and that one PAID/ACTIVE entitlement EXPIRED (dates kept, no right granted back); any
// partial or different state → raise and nothing changes; other accounts (even on the same TEST price) never touched;
// re-applying is a no-op; the file creates no function, trigger, policy or audit object.
// Run with: node tests/legacy-test-billing-cleanup-db.mjs
import { strict as assert } from 'node:assert';
import { readFile, readdir } from 'node:fs/promises';
import { PGlite } from '@electric-sql/pglite';

const U = 'e1c92fcc-e6ee-4129-ad82-dbe02c509239', OTHER = '7a1b2c3d-4e5f-4a6b-8c7d-9e0f1a2b3c4d';
const C = 'cus_VNDxtnO2ieMnfv', S = 'sub_1UMTb0K2DvPVYtXoDXb65GMW', P = 'price_1UKOiSK2DvPVYtXoQTSy3db6';
const START = '2026-10-03T14:07:24Z', END = '2026-11-03T14:07:24Z';
const db = new PGlite();
const sql = (text, params = []) => db.query(text, params);
const FILE = await readFile(new URL('../db/migrations/034_release_legacy_test_billing.sql', import.meta.url), 'utf8');
const code = FILE.split('\n').filter(l => !l.trim().startsWith('--')).join('\n');
const results = [];
async function check(name, fn) {
  try { await fn(); results.push([name, 'PASS', '']); }
  catch (error) { results.push([name, 'FAIL', String(error?.message ?? error).split('\n')[0]]); }
}
const billing = async () => (await sql('select user_id,stripe_customer_id,stripe_subscription_id,stripe_price_id,plan,subscription_status from prospectos_private.billing_accounts order by user_id')).rows;
const ent = async u => (await sql('select plan,status,starts_at,expires_at from public.account_entitlements where user_id=$1', [u])).rows[0] ?? null;
const snapshot = async () => JSON.stringify([await billing(), await ent(U), await ent(OTHER), (await sql('select count(*)::int n from prospectos_private.stripe_webhook_events')).rows[0].n]);
async function reset() {
  await sql('delete from prospectos_private.billing_accounts');
  await sql('delete from public.account_entitlements where user_id in ($1,$2)', [U, OTHER]);
}
async function setEnt(u, plan, status = 'ACTIVE') {
  await sql(`insert into public.account_entitlements(user_id,plan,status,starts_at,expires_at) values($1,$2,$3,$4,$5)
    on conflict (user_id) do update set plan=excluded.plan,status=excluded.status,starts_at=excluded.starts_at,expires_at=excluded.expires_at`, [u, plan, status, START, END]);
}
async function setBilling(u, { customer = C, subscription = S, price = P, plan = 'PAID', status = 'active' } = {}) {
  await sql(`insert into prospectos_private.billing_accounts(user_id,stripe_customer_id,stripe_subscription_id,stripe_price_id,plan,subscription_status,current_period_start,current_period_end,cancel_at_period_end)
    values($1,$2,$3,$4,$5,$6,$7,$8,true)`, [u, customer, subscription, price, plan, status, START, END]);
}
async function legacy() { await setBilling(U); await setEnt(U, 'PAID'); }
async function refusedUnchanged(what) {
  const before = await snapshot();
  let error = null;
  try { await db.exec(FILE); } catch (e) { error = String(e?.message); }
  if (error === null) throw new Error(`BYPASS: ${what} was cleaned`);
  assert.match(error, /release_legacy_test_billing/, `refused for the wrong reason (${error})`);
  assert.equal(await snapshot(), before, 'the whole migration rolled back');
}

try {
  await db.exec(`
    create role anon nologin;
    create role authenticated nologin;
    create role service_role nologin bypassrls;
    create schema auth;
    create table auth.users (id uuid primary key, email text);
    create function auth.uid() returns uuid language sql stable as $$
      select nullif(current_setting('request.jwt.claim.sub', true), '')::uuid
    $$;
    grant usage on schema auth, public to anon, authenticated, service_role;
    grant execute on function auth.uid() to anon, authenticated, service_role;
  `);
  await db.exec(await readFile(new URL('../db/schema.sql', import.meta.url), 'utf8'));
  const migrations = (await readdir(new URL('../db/migrations/', import.meta.url))).filter(f => f.endsWith('.sql')).sort();
  // 060 (cockpit, écran Pipeline, Owner decision (26 nov. 2026)): reviewed — its own tables (stage, append-only moves) and admin-only functions; nothing else touched.
  // 061 (pages Créations d'entreprises, Owner decision (30 nov. 2026)): reviewed — its own public table of aggregates and one server-only writer; nothing else touched.
  assert.deepEqual(migrations.slice(migrations.indexOf('034_release_legacy_test_billing.sql')), ['034_release_legacy_test_billing.sql', '035_self_outreach.sql', '036_outreach_evidence_revalidation.sql', '037_outreach_booking_meetings.sql', '039_discovery_bodacc_sales_provider.sql', '040_morning_digest.sql', '041_icp_import.sql', '042_demo_shares.sql', '043_dedicated_tracking.sql', '044_notification_state.sql', '045_public_events.sql', '046_prospect_lists.sql', '047_rate_limits.sql', '048_retention.sql', '049_lead_base.sql', '050_prospect_siren.sql', '051_bodacc_sale_signal.sql', '052_partner_program.sql', '053_partner_applications_retention.sql', '054_bodacc_sale_rule_counts.sql', '055_public_event_reclassification.sql', '056_admin_cockpit.sql', '057_pwa_push.sql', '058_bodacc_sale_sellers.sql', '059_admin_clients.sql', '060_admin_pipeline.sql', '061_creation_figures.sql','062_trial_end_read_only.sql', '063_prospecting_opposition.sql', '064_phone_lookup.sql', '065_no_contact_data.sql', '066_whatsapp_links_masked.sql', '067_remove_email_prospecting.sql', '068_registry_exclusion.sql', '070_purge_test_fixtures.sql', '071_measure_test_accounts.sql', '072_watch_profiles.sql', '073_domiciliation.sql', '074_drop_watch_preview_relay.sql', '075_notice_confirmations.sql', '076_auto_verification.sql', '077_target_total_demo_audit.sql', '079_transfer_origins.sql', '080_reclass_v2.sql', '081_boamp_watch.sql', '085_boamp_zone.sql', '086_group_rule.sql', '087_demo_today_link.sql', '088_partner_space.sql', '089_monthly_quotas.sql', '092_discovery_results_cap.sql', '093_trial_fill.sql', '094_trial_verify.sql', '095_watch_self_service.sql', '096_watch_coverage.sql','097_watch_in_force.sql','098_watch_mails.sql','102_watch_daily_access.sql'], '034 is followed only by 035 (Self-Outreach: its own tables), 036 (outreach evidence provenance: one refusing trigger function) and 037 (Self-Outreach booking link and meetings: its own tables and functions); none writes a billing or entitlement row');
  assert.doesNotMatch((await readFile(new URL('../db/migrations/037_outreach_booking_meetings.sql', import.meta.url), 'utf8')).split('\n').filter(l => !l.trim().startsWith('--')).join('\n'), /stripe|billing|entitlement/i, '037 has no billing object');
  // 039 (Discovery provider bodacc_sales): provider constraints, start_discovery and run_reusable only — no billing.
  assert.doesNotMatch((await readFile(new URL('../db/migrations/039_discovery_bodacc_sales_provider.sql', import.meta.url), 'utf8')).split('\n').filter(l => !l.trim().startsWith('--')).join('\n'), /stripe|billing|entitlement/i);
  // 040 (morning recap): its own table and functions only — no billing.
  assert.doesNotMatch((await readFile(new URL('../db/migrations/040_morning_digest.sql', import.meta.url), 'utf8')).split('\n').filter(l => !l.trim().startsWith('--')).join('\n'), /stripe|billing|entitlement/i);
  // 041 (ICP import): its own table, ICP profile columns, AI offer quota reused — no billing, no entitlement write.
  assert.doesNotMatch((await readFile(new URL('../db/migrations/041_icp_import.sql', import.meta.url), 'utf8')).split('\n').filter(l => !l.trim().startsWith('--')).join('\n'), /stripe|billing|(insert into|update|delete from) public\.account_entitlements/i);
  // 042 (demo links): its own tables and functions — no Stripe object, no billing row, no entitlement write.
  assert.doesNotMatch((await readFile(new URL('../db/migrations/042_demo_shares.sql', import.meta.url), 'utf8')).split('\n').filter(l => !l.trim().startsWith('--')).join('\n'), /stripe|billing|(insert into|update|delete from) public\.account_entitlements/i);
  // 043 (veille dédiée, suivi au résultat): its own tables and functions; it only READS account_entitlements (the INTERNAL
  // admin of migration 013) — no Stripe object, no billing row, no entitlement write.
  assert.doesNotMatch((await readFile(new URL('../db/migrations/043_dedicated_tracking.sql', import.meta.url), 'utf8')).split('\n').filter(l => !l.trim().startsWith('--')).join('\n'), /stripe|billing|(insert into|update|delete from) public\.account_entitlements/i);
  // 044 (notification centre: one read-state table, one function) — no billing, no entitlement write.
  assert.doesNotMatch((await readFile(new URL('../db/migrations/044_notification_state.sql', import.meta.url), 'utf8')).split('\n').filter(l => !l.trim().startsWith('--')).join('\n'), /stripe|billing|(insert into|update|delete from) public\.account_entitlements/i);
  // 045 (national collection of public events: its own tables and server-only functions) — no billing, no entitlement.
  assert.doesNotMatch((await readFile(new URL('../db/migrations/045_public_events.sql', import.meta.url), 'utf8')).split('\n').filter(l => !l.trim().startsWith('--')).join('\n'), /stripe|billing|(insert into|update|delete from) public\.account_entitlements/i);
  // 046 (référentiel des listes: its own tables, server/admin functions) — no billing, no entitlement write.
  assert.doesNotMatch((await readFile(new URL('../db/migrations/046_prospect_lists.sql', import.meta.url), 'utf8')).split('\n').filter(l => !l.trim().startsWith('--')).join('\n'), /stripe|billing|(insert into|update|delete from) public\.account_entitlements/i);
  assert.doesNotMatch((await readFile(new URL('../db/migrations/047_rate_limits.sql', import.meta.url), 'utf8')).split('\n').filter(l => !l.trim().startsWith('--')).join('\n'), /stripe|billing|(insert into|update|delete from) public\.account_entitlements/i);
  assert.doesNotMatch((await readFile(new URL('../db/migrations/048_retention.sql', import.meta.url), 'utf8')).split('\n').filter(l => !l.trim().startsWith('--')).join('\n'), /stripe|billing|(insert into|update|delete from) public\.account_entitlements/i);
  assert.doesNotMatch((await readFile(new URL('../db/migrations/049_lead_base.sql', import.meta.url), 'utf8')).split('\n').filter(l => !l.trim().startsWith('--')).join('\n'), /stripe|billing|(insert into|update|delete from) public\.account_entitlements/i);
  assert.doesNotMatch((await readFile(new URL('../db/migrations/050_prospect_siren.sql', import.meta.url), 'utf8')).split('\n').filter(l => !l.trim().startsWith('--')).join('\n'), /stripe|billing|(insert into|update|delete from) public\.account_entitlements/i);
  assert.doesNotMatch((await readFile(new URL('../db/migrations/051_bodacc_sale_signal.sql', import.meta.url), 'utf8')).split('\n').filter(l => !l.trim().startsWith('--')).join('\n'), /stripe|billing|(insert into|update|delete from) public\.account_entitlements/i);
  // 052 (programme partenaires) READS billing_accounts (customer → user) and writes only its own tables: no billing row, no entitlement.
  assert.doesNotMatch((await readFile(new URL('../db/migrations/052_partner_program.sql', import.meta.url), 'utf8')).split('\n').filter(l => !l.trim().startsWith('--')).join('\n'), /(insert into|update|delete from) (prospectos_private\.(billing_accounts|stripe_webhook_events|enterprise_limits)|public\.account_entitlements)|function public\.(apply_stripe_subscription_state|link_stripe_customer|get_billing_account|get_billing_status|delete_own_account)/i);
  assert.doesNotMatch((await readFile(new URL('../db/migrations/053_partner_applications_retention.sql', import.meta.url), 'utf8')).split('\n').filter(l => !l.trim().startsWith('--')).join('\n'), /(insert into|update|delete from) (prospectos_private\.(billing_accounts|stripe_webhook_events|enterprise_limits)|public\.account_entitlements)|function public\.(apply_stripe_subscription_state|link_stripe_customer|get_billing_account|get_billing_status|delete_own_account)/i);
  assert.doesNotMatch((await readFile(new URL('../db/migrations/054_bodacc_sale_rule_counts.sql', import.meta.url), 'utf8')).split('\n').filter(l => !l.trim().startsWith('--')).join('\n'), /(insert into|update|delete from) (prospectos_private\.(billing_accounts|stripe_webhook_events|enterprise_limits)|public\.account_entitlements)|function public\.(apply_stripe_subscription_state|link_stripe_customer|get_billing_account|get_billing_status|delete_own_account)/i);
  // 056 (admin cockpit, owner decision 26 nov. 2026): reviewed — four AFTER triggers that only insert into admin_events.
  assert.doesNotMatch((await readFile(new URL('../db/migrations/055_public_event_reclassification.sql', import.meta.url), 'utf8')).split('\n').filter(l => !l.trim().startsWith('--')).join('\n'), /(insert into|update|delete from) (prospectos_private\.(billing_accounts|stripe_webhook_events|enterprise_limits)|public\.account_entitlements)|function public\.(apply_stripe_subscription_state|link_stripe_customer|get_billing_account|get_billing_status|delete_own_account)/i);
  assert.doesNotMatch((await readFile(new URL('../db/migrations/056_admin_cockpit.sql', import.meta.url), 'utf8')).split('\n').filter(l => !l.trim().startsWith('--')).join('\n'), /(insert into|update|delete from) (prospectos_private\.(billing_accounts|stripe_webhook_events|enterprise_limits)|public\.account_entitlements)|function public\.(apply_stripe_subscription_state|link_stripe_customer|get_billing_account|get_billing_status|delete_own_account)/i);
  // 059 (cockpit, écran Clients, owner decision 26 nov. 2026): reviewed — append-only notes and read functions only.
  assert.doesNotMatch((await readFile(new URL('../db/migrations/059_admin_clients.sql', import.meta.url), 'utf8')).split('\n').filter(l => !l.trim().startsWith('--')).join('\n'), /(insert into|update|delete from) (prospectos_private\.(billing_accounts|stripe_webhook_events|enterprise_limits)|public\.account_entitlements)|function public\.(apply_stripe_subscription_state|link_stripe_customer|get_billing_account|get_billing_status|delete_own_account)/i);
  // 060 (cockpit, écran Pipeline, Owner decision (26 nov. 2026)): reviewed — its own tables (stage, append-only moves) and admin-only functions; nothing else touched.
  assert.doesNotMatch((await readFile(new URL('../db/migrations/060_admin_pipeline.sql', import.meta.url), 'utf8')).split('\n').filter(l => !l.trim().startsWith('--')).join('\n'), /(insert into|update|delete from) (prospectos_private\.(billing_accounts|stripe_webhook_events|enterprise_limits)|public\.account_entitlements)|function public\.(apply_stripe_subscription_state|link_stripe_customer|get_billing_account|get_billing_status|delete_own_account)/i);
  // 061 (pages Créations d'entreprises, Owner decision (30 nov. 2026)): reviewed — its own public table of aggregates and one server-only writer; nothing else touched.
  assert.doesNotMatch((await readFile(new URL('../db/migrations/061_creation_figures.sql', import.meta.url), 'utf8')).split('\n').filter(l => !l.trim().startsWith('--')).join('\n'), /(insert into|update|delete from) (prospectos_private\.(billing_accounts|stripe_webhook_events|enterprise_limits)|public\.account_entitlements)|function public\.(apply_stripe_subscription_state|link_stripe_customer|get_billing_account|get_billing_status|delete_own_account)/i);
  // 063 (opposition à la prospection, Owner request (5 Dec. 2026)): reviewed — no billing table, no Stripe function, no entitlement write.
  // 064 (téléphone de l'entreprise, Owner decision (5 Dec. 2026)): its own quota/place tables; it READS account_entitlements to pick
  // the daily limit, never writes a billing or entitlement row.
  assert.doesNotMatch((await readFile(new URL('../db/migrations/064_phone_lookup.sql', import.meta.url), 'utf8')).split('\n').filter(l => !l.trim().startsWith('--')).join('\n'), /(insert into|update|delete from) (prospectos_private\.(billing_accounts|stripe_webhook_events|enterprise_limits)|public\.account_entitlements)|function public\.(apply_stripe_subscription_state|link_stripe_customer|get_billing_account|get_billing_status|delete_own_account)/i);
  // Owner decision (5 Dec. 2026, PR D1): 065 (no stored phone or e-mail) touches none of these.
  assert.doesNotMatch((await readFile(new URL('../db/migrations/065_no_contact_data.sql', import.meta.url), 'utf8')).split('\n').filter(l => !l.trim().startsWith('--')).join('\n'), /(insert into|update|delete from) (prospectos_private\.(billing_accounts|stripe_webhook_events|enterprise_limits)|public\.account_entitlements)|function public\.(apply_stripe_subscription_state|link_stripe_customer|get_billing_account|get_billing_status|delete_own_account)/i);
  // Owner decision (5 Dec. 2026): 066 (WhatsApp links are numbers) touches none of these either.
  assert.doesNotMatch((await readFile(new URL('../db/migrations/066_whatsapp_links_masked.sql', import.meta.url), 'utf8')).split('\n').filter(l => !l.trim().startsWith('--')).join('\n'), /(insert into|update|delete from) (prospectos_private\.(billing_accounts|stripe_webhook_events|enterprise_limits)|public\.account_entitlements)|function public\.(apply_stripe_subscription_state|link_stripe_customer|get_billing_account|get_billing_status|delete_own_account)/i);
  // Owner decision (5 Dec. 2026): 067 (prospecting e-mail removed: its own empty tables and functions) touches none of these.
  assert.doesNotMatch((await readFile(new URL('../db/migrations/067_remove_email_prospecting.sql', import.meta.url), 'utf8')).split('\n').filter(l => !l.trim().startsWith('--')).join('\n'), /(insert into|update|delete from) (prospectos_private\.(billing_accounts|stripe_webhook_events|enterprise_limits)|public\.account_entitlements)|function public\.(apply_stripe_subscription_state|link_stripe_customer|get_billing_account|get_billing_status|delete_own_account)/i);
  assert.doesNotMatch((await readFile(new URL('../db/migrations/068_registry_exclusion.sql', import.meta.url), 'utf8')).split('\n').filter(l => !l.trim().startsWith('--')).join('\n'), /(insert into|update|delete from) (prospectos_private\.(billing_accounts|stripe_webhook_events|enterprise_limits)|public\.account_entitlements)|function public\.(apply_stripe_subscription_state|link_stripe_customer|get_billing_account|get_billing_status|delete_own_account)/i);
  assert.doesNotMatch((await readFile(new URL('../db/migrations/070_purge_test_fixtures.sql', import.meta.url), 'utf8')).split('\n').filter(l => !l.trim().startsWith('--')).join('\n'), /(insert into|update|delete from) (prospectos_private\.(billing_accounts|stripe_webhook_events|enterprise_limits)|public\.account_entitlements)|function public\.(apply_stripe_subscription_state|link_stripe_customer|get_billing_account|get_billing_status|delete_own_account)/i);
  // 071 (Owner decision, 6 Dec. 2026): test-account marker and 48-hour indicator — no billing, membership or evidence write.
  assert.doesNotMatch((await readFile(new URL('../db/migrations/071_measure_test_accounts.sql', import.meta.url), 'utf8')).split('\n').filter(l => !l.trim().startsWith('--')).join('\n'), /(insert into|update|delete from) (prospectos_private\.(billing_accounts|stripe_webhook_events|enterprise_limits)|public\.account_entitlements)|function public\.(apply_stripe_subscription_state|link_stripe_customer|get_billing_account|get_billing_status|delete_own_account)/i);
  // 072 (Owner decision, 6 Dec. 2026): watch profiles (PR C, C1) — its own table and policies, a read-only counts function.
  assert.doesNotMatch((await readFile(new URL('../db/migrations/072_watch_profiles.sql', import.meta.url), 'utf8')).split('\n').filter(l => !l.trim().startsWith('--')).join('\n'), /(insert into|update|delete from) (prospectos_private\.(billing_accounts|stripe_webhook_events|enterprise_limits)|public\.account_entitlements)|function public\.(apply_stripe_subscription_state|link_stripe_customer|get_billing_account|get_billing_status|delete_own_account)/i);
  // 073 (Owner decision, 6 Dec. 2026): domiciliation fingerprint and arrondissements (C1-bis) — one column on public_events, a backfill bookkeeping table and functions; no billing, entitlement, evidence or policy object.
  assert.doesNotMatch((await readFile(new URL('../db/migrations/073_domiciliation.sql', import.meta.url), 'utf8')).split('\n').filter(l => !l.trim().startsWith('--')).join('\n'), /(insert into|update|delete from) (prospectos_private\.(billing_accounts|stripe_webhook_events|enterprise_limits)|public\.account_entitlements)|function public\.(apply_stripe_subscription_state|link_stripe_customer|get_billing_account|get_billing_status|delete_own_account)/i);
  assert.doesNotMatch((await readFile(new URL('../db/migrations/063_prospecting_opposition.sql', import.meta.url), 'utf8')).split('\n').filter(l => !l.trim().startsWith('--')).join('\n'), /(insert into|update|delete from) (prospectos_private\.(billing_accounts|stripe_webhook_events|enterprise_limits)|public\.account_entitlements)|function public\.(apply_stripe_subscription_state|link_stripe_customer|get_billing_account|get_billing_status|delete_own_account)/i);
  // 062 (fin d'essai en lecture seule, Owner decision (5 Dec. 2026)): reviewed — no billing table, no Stripe function; its ONLY
  // entitlement write is the administrator's trial reactivation, refused for anything but a BETA trial (never a paid plan).
  { const m062 = (await readFile(new URL('../db/migrations/062_trial_end_read_only.sql', import.meta.url), 'utf8')).split('\n').filter(l => !l.trim().startsWith('--')).join('\n');
    assert.doesNotMatch(m062, /(insert into|update|delete from) prospectos_private\.(billing_accounts|stripe_webhook_events|enterprise_limits)|function public\.(apply_stripe_subscription_state|link_stripe_customer|get_billing_account|get_billing_status|delete_own_account)/i);
    assert.equal((m062.match(/(insert into|update|delete from) public\.account_entitlements/gi) ?? []).length, 1, 'one entitlement write');
    assert.match(m062, /if not found or e\.plan<>'BETA' then raise exception 'trial_reactivation_not_trial'/);
    assert.match(m062, /if not prospectos_private\.is_internal_admin\(\) then raise exception 'Admin access required'/); }
  // 058 (sellers of the BODACC sales, owner decision 26 nov. 2026): reviewed — public_events columns, ingestion, enrichment, search.
  assert.doesNotMatch((await readFile(new URL('../db/migrations/058_bodacc_sale_sellers.sql', import.meta.url), 'utf8')).split('\n').filter(l => !l.trim().startsWith('--')).join('\n'), /(insert into|update|delete from) (prospectos_private\.(billing_accounts|stripe_webhook_events|enterprise_limits)|public\.account_entitlements)|function public\.(apply_stripe_subscription_state|link_stripe_customer|get_billing_account|get_billing_status|delete_own_account)/i);
  // 057 (PWA, owner decision 26 nov. 2026): reviewed — push settings, subscriptions and queue; triggers only queue notifications.
  assert.doesNotMatch((await readFile(new URL('../db/migrations/057_pwa_push.sql', import.meta.url), 'utf8')).split('\n').filter(l => !l.trim().startsWith('--')).join('\n'), /(insert into|update|delete from) (prospectos_private\.(billing_accounts|stripe_webhook_events|enterprise_limits)|public\.account_entitlements)|function public\.(apply_stripe_subscription_state|link_stripe_customer|get_billing_account|get_billing_status|delete_own_account)/i);

  await check('FILE: one DO block, no persistent object, no audit or Stripe event write', async () => {
    assert.match(code, /^do \$\$/m);
    assert.doesNotMatch(code, /create\s+(or\s+replace\s+)?(function|procedure|trigger|policy|table|view|role)|alter\s+|drop\s+|disable|grant\s|revoke\s/i);
    assert.doesNotMatch(code, /public\.events|append_event|stripe_webhook_events|insert\s+into/i);
    assert.equal([...code.matchAll(/delete\s+from\s+([\w.]+)/gi)].map(m => m[1]).join(','), 'prospectos_private.billing_accounts');
    assert.equal([...code.matchAll(/update\s+([\w.]+)\s+set/gi)].map(m => m[1]).join(','), 'public.account_entitlements');
    for (const id of [U, C, S, P]) assert.equal(code.split(id).length - 1, 1, `${id} declared once`);
    assert.match(code, /set status='EXPIRED',updated_at=now\(\)\n  where user_id=v_user and plan='PAID' and status='ACTIVE';/);
  });

  for (const f of migrations) await db.exec(await readFile(new URL(`../db/migrations/${f}`, import.meta.url), 'utf8'));
  await sql('insert into auth.users(id,email) values($1,$2),($3,$4)', [U, 'demo@example.test', OTHER, 'other@example.test']);

  await check('NO_OP: the full chain on a database without that account changes nothing', async () => {
    await reset();
    const before = await snapshot();
    await db.exec(FILE);
    assert.equal(await snapshot(), before);
  });

  await check('NO_OP: the account with an entitlement other than PAID/ACTIVE and no billing row', async () => {
    await reset(); await setEnt(U, 'PAID', 'EXPIRED');
    const before = await snapshot();
    await db.exec(FILE);
    assert.equal(await snapshot(), before);
  });

  await check('CLEANUP: exact legacy state → its billing row deleted, its entitlement EXPIRED, nothing else', async () => {
    await reset(); await legacy();
    await setBilling(OTHER, { customer: 'cus_otherLive1', subscription: 'sub_otherLive1' }); await setEnt(OTHER, 'PAID');
    const webhooks = (await sql('select count(*)::int n from prospectos_private.stripe_webhook_events')).rows[0].n;
    await db.exec(FILE);
    assert.deepEqual((await billing()).map(r => r.user_id), [OTHER], 'only the target row is gone');
    const e = await ent(U);
    assert.equal(e.plan, 'PAID'); assert.equal(e.status, 'EXPIRED', 'no trial or other right granted back');
    assert.equal(new Date(e.starts_at).toISOString(), new Date(START).toISOString()); assert.equal(new Date(e.expires_at).toISOString(), new Date(END).toISOString());
    assert.equal((await ent(OTHER)).status, 'ACTIVE', 'another account on the same TEST price is untouched');
    assert.equal((await sql('select count(*)::int n from prospectos_private.stripe_webhook_events')).rows[0].n, webhooks);
  });

  await check('IDEMPOTENT: re-applying after the cleanup is a no-op', async () => {
    const before = await snapshot();
    await db.exec(FILE);
    assert.equal(await snapshot(), before);
  });

  await check('PARTIAL: PAID/ACTIVE entitlement without its billing row → raise', async () => {
    await reset(); await setEnt(U, 'PAID');
    await refusedUnchanged('an entitlement without billing row');
  });
  await check('PARTIAL: the account linked to another customer → raise', async () => {
    await reset(); await setBilling(U, { customer: 'cus_differentOne' }); await setEnt(U, 'PAID');
    await refusedUnchanged('another customer');
  });
  await check('PARTIAL: the TEST customer linked to another user → raise', async () => {
    await reset(); await setBilling(OTHER); await setEnt(U, 'PAID');
    await refusedUnchanged('the customer on another user');
  });
  await check('PARTIAL: another subscription or price → raise', async () => {
    await reset(); await setBilling(U, { subscription: 'sub_differentOne' }); await setEnt(U, 'PAID');
    await refusedUnchanged('another subscription');
    await reset(); await setBilling(U, { price: 'price_differentOne' }); await setEnt(U, 'PAID');
    await refusedUnchanged('another price');
  });
  await check('PARTIAL: subscription no longer active → raise', async () => {
    await reset(); await setBilling(U, { status: 'canceled' }); await setEnt(U, 'PAID');
    await refusedUnchanged('a canceled subscription');
  });
  await check('PARTIAL: entitlement missing, EXPIRED, or a manual plan → raise', async () => {
    await reset(); await setBilling(U);
    await refusedUnchanged('no entitlement');
    await setEnt(U, 'PAID', 'EXPIRED');
    await refusedUnchanged('an EXPIRED entitlement');
    await setEnt(U, 'INTERNAL');
    await refusedUnchanged('an INTERNAL entitlement');
  });
} catch (error) {
  results.push(['SETUP', 'FAIL', String(error?.message ?? error).split('\n')[0]]);
} finally {
  await db.close();
}
for (const [name, status, detail] of results) console.log(`${status}  ${name}${detail ? ` — ${detail}` : ''}`);
const failed = results.filter(r => r[1] !== 'PASS');
console.log(`\n${results.length - failed.length}/${results.length} PASS`);
if (failed.length) process.exit(1);
