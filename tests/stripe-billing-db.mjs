// Stripe Billing (migration 017) end to end against real PostgreSQL (PGlite) with the full migration chain:
// a signed webhook → handleStripeWebhook (the production code) → the SERVER-ONLY SQL functions, executed as
// service_role exactly like the admin client → entitlements, periods and quotas read back as a member.
// Stripe itself is a fake returning the subscription the test describes; no network, no key.
// Run with: node --experimental-strip-types tests/stripe-billing-db.mjs
import { strict as assert } from 'node:assert';
import { readFile, readdir } from 'node:fs/promises';
import { PGlite } from '@electric-sql/pglite';
import { handleStripeWebhook } from '../src/server/billing/webhook.ts';
import { startCheckout } from '../src/server/billing/checkout.ts';
import { billingConfig } from '../src/server/billing/config.ts';
import { signPayload } from '../src/server/billing/signature.ts';

const db = new PGlite();
const sql = (text, params = []) => db.query(text, params);
async function as(user, text, params = []) {
  await sql('reset role');
  await sql("select set_config('request.jwt.claim.sub', $1, false)", [user ?? '']);
  await sql(`set role ${user === undefined ? 'anon' : 'authenticated'}`);
  try { return await sql(text, params); } finally { await sql('reset role'); }
}
async function asService(text, params = []) {
  await sql('reset role');
  await sql("select set_config('request.jwt.claim.sub', '', false)");
  await sql('set role service_role');
  try { return await sql(text, params); } finally { await sql('reset role'); }
}
const results = [];
async function check(name, fn) {
  try { await fn(); results.push([name, 'PASS', '']); }
  catch (error) { results.push([name, 'FAIL', String(error?.message ?? error).split('\n')[0]]); }
}
async function refused(operation, pattern, what) {
  let outcome;
  try { await operation(); outcome = null; } catch (error) { outcome = String(error?.message); }
  if (outcome === null) throw new Error(`BYPASS: ${what} was accepted by the database`);
  if (!pattern.test(outcome)) throw new Error(`refused for the wrong reason (${outcome})`);
}

// Fake configuration: identifiers built at runtime, never a real key.
const WHSEC = ['whsec', 'dbfake000'].join('_');
const config = billingConfig({ STRIPE_SECRET_KEY: ['sk', 'test', 'dbfake000'].join('_'), STRIPE_WEBHOOK_SECRET: WHSEC, STRIPE_PRICE_BETA: 'price_beta49', STRIPE_PRICE_PRO: 'price_pro99', BILLING_ENABLED: 'true', VERCEL_ENV: 'preview' });
const store = {
  getAccount: async u => (await asService('select public.get_billing_account($1) a', [u])).rows[0].a ?? null,
  linkCustomer: async (u, c) => (await asService('select public.link_stripe_customer($1,$2) c', [u, c])).rows[0].c,
  applyState: async s => (await asService('select public.apply_stripe_subscription_state($1,$2,$3,$4,$5,$6,$7,$8,$9,$10,$11) r',
    [s.eventId, s.eventType, s.customerId, s.subscriptionId, s.priceId, s.plan, s.status, s.periodStart, s.periodEnd, s.cancelAtPeriodEnd, s.paid])).rows[0].r,
};
const DAY = 86400;
const nowS = () => Math.floor(Date.now() / 1000);
const PRICE = { price_beta49: 4900, price_pro99: 9900, price_unknown: 4900 };
const subscription = ({ id = 'sub_1', customer, price = 'price_beta49', status = 'active', start, end, cancel = false, invoice = 'paid' }) => ({
  id, customer, status, cancel_at_period_end: cancel, livemode: false,
  items: { data: [{ price: { id: price, unit_amount: PRICE[price], currency: 'eur', recurring: { interval: 'month' } }, current_period_start: start, current_period_end: end }] },
  latest_invoice: { id: 'in_1', status: invoice },
});
let seq = 0;
// Delivers one signed event; Stripe answers `sub` when the server re-reads the subscription.
async function deliver(type, sub, { id = `evt_${++seq}`, secret = WHSEC, object } = {}) {
  const obj = object ?? (type.startsWith('invoice.') ? { subscription: sub.id } : type === 'checkout.session.completed' ? { mode: 'subscription', subscription: sub.id } : { id: sub.id });
  const raw = JSON.stringify({ id, type, livemode: false, data: { object: obj } });
  const t = nowS();
  const stripe = { retrieveSubscription: async () => sub };
  return handleStripeWebhook(raw, `t=${t},v1=${signPayload(raw, secret, t)}`, { config, stripe, store });
}
const iso = s => new Date(s * 1000).toISOString();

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
  // 017 is this bloc's migration; 018 (deleted accounts release their beta seat) only re-creates account/trial functions.
  // 019 (Discovery register provider) only widens the Discovery provider checks and start_discovery: no billing object.
  // 060 (cockpit, écran Pipeline, Owner decision (26 nov. 2026)): reviewed — its own tables (stage, append-only moves) and admin-only functions; nothing else touched.
  // 061 (pages Créations d'entreprises, Owner decision (30 nov. 2026)): reviewed — its own public table of aggregates and one server-only writer; nothing else touched.
  assert.deepEqual(migrations.slice(migrations.indexOf('017_stripe_billing.sql')), ['017_stripe_billing.sql', '018_deleted_accounts_release_beta_capacity.sql', '019_discovery_registry_provider.sql', '020_public_trial_availability.sql', '021_discovery_failed_run_not_billed.sql', '022_team_pro.sql', '023_team_offer.sql', '024_signals.sql', '025_pipeline_feedback.sql', '026_signal_monitoring.sql', '027_outreach_intelligence.sql', '028_outreach_ai_generation.sql', '029_outreach_provenance_revalidation.sql', '030_signal_discovery.sql', '031_next_best_action.sql', '032_signal_legacy_geo.sql', '033_user_declared_evidence.sql','034_release_legacy_test_billing.sql', '035_self_outreach.sql', '036_outreach_evidence_revalidation.sql', '037_outreach_booking_meetings.sql', '039_discovery_bodacc_sales_provider.sql', '040_morning_digest.sql', '041_icp_import.sql', '042_demo_shares.sql', '043_dedicated_tracking.sql', '044_notification_state.sql', '045_public_events.sql', '046_prospect_lists.sql', '047_rate_limits.sql', '048_retention.sql', '049_lead_base.sql', '050_prospect_siren.sql', '051_bodacc_sale_signal.sql', '052_partner_program.sql', '053_partner_applications_retention.sql', '054_bodacc_sale_rule_counts.sql', '055_public_event_reclassification.sql', '056_admin_cockpit.sql', '057_pwa_push.sql', '058_bodacc_sale_sellers.sql', '059_admin_clients.sql', '060_admin_pipeline.sql', '061_creation_figures.sql','062_trial_end_read_only.sql', '063_prospecting_opposition.sql', '064_phone_lookup.sql', '065_no_contact_data.sql', '066_whatsapp_links_masked.sql', '067_remove_email_prospecting.sql', '068_registry_exclusion.sql', '070_purge_test_fixtures.sql', '071_measure_test_accounts.sql', '072_watch_profiles.sql', '073_domiciliation.sql', '074_drop_watch_preview_relay.sql', '075_notice_confirmations.sql', '076_auto_verification.sql', '077_target_total_demo_audit.sql', '079_transfer_origins.sql', '080_reclass_v2.sql', '081_boamp_watch.sql', '085_boamp_zone.sql', '086_group_rule.sql', '087_demo_today_link.sql', '088_partner_space.sql', '089_monthly_quotas.sql', '092_discovery_results_cap.sql', '093_trial_fill.sql', '094_trial_verify.sql', '095_watch_self_service.sql', '096_watch_coverage.sql','097_watch_in_force.sql','098_watch_mails.sql','102_watch_daily_access.sql']);
  // 037 (Self-Outreach booking link and meetings) has no billing object.
  assert.doesNotMatch((await readFile(new URL('../db/migrations/037_outreach_booking_meetings.sql', import.meta.url), 'utf8')).split('\n').filter(l => !l.trim().startsWith('--')).join('\n'), /stripe|billing|entitlement/i);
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
  // 064 (téléphone de l'entreprise, Owner decision (5 Dec. 2026)): reads the plan for the daily limit; no billing or entitlement write.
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
  // 088 (espace partenaire, Owner decision (13 Dec. 2026), contrat v3 art. B7): reviewed — no billing table, no Stripe function
  // redefined except the partner ledger ones; its ONLY entitlement writes are the partner's Pro access granted by the
  // administrator (plan PRO until 2100-01-01, never over a paid or manual plan) and its revocation (that marker only).
  { const m088 = (await readFile(new URL('../db/migrations/088_partner_space.sql', import.meta.url), 'utf8')).split('\n').filter(l => !l.trim().startsWith('--')).join('\n');
    assert.doesNotMatch(m088, /(insert into|update|delete from) prospectos_private\.(billing_accounts|stripe_webhook_events|enterprise_limits)|function public\.(apply_stripe_subscription_state|link_stripe_customer|get_billing_account|get_billing_status|delete_own_account)/i);
    assert.equal((m088.match(/(insert into|update|delete from) public\.account_entitlements/gi) ?? []).length, 3, 'grant (upsert), revoke, revoke at termination');
    assert.equal((m088.match(/update public\.account_entitlements set status='REVOKED',updated_at=now\(\)\s+where user_id=p\.user_id and plan='PRO' and status='ACTIVE' and expires_at=prospectos_private\.partner_pro_until\(\)/g) ?? []).length, 2, 'a revocation touches the partner marker only');
    assert.match(m088, /if found and e\.plan in \('INTERNAL','ENTERPRISE'\) then raise exception 'partner_has_manual_plan'/);
    assert.match(m088, /raise exception 'partner_has_paid_plan'/);
    for (const f of ['set_partner_pro_access', 'set_partner_status']) assert.match(m088, new RegExp(`function public\\.${f}[\\s\\S]*?is_internal_admin\\(\\)`), f); }
  // 095 (veille en libre-service, Owner decision (12-14 Dec. 2026)): reviewed — its own subscriptions table, never the
  // billing account nor the plan: a watch is never a Solo/Pro/Équipe entitlement.
  { const m090 = (await readFile(new URL('../db/migrations/095_watch_self_service.sql', import.meta.url), 'utf8')).split('\n').filter(l => !l.trim().startsWith('--')).join('\n');
    // Owner decision (21 Dec. 2026): one exception — delete_own_account is the body of 018, word for word, plus ONE check: a
    // watch that Stripe still renews blocks the deletion. Everything else in 095 stays away from the billing objects.
    const fn = t => { const i = t.indexOf('create or replace function public.delete_own_account()'), end = 'grant execute on function public.delete_own_account() to authenticated;'; assert.ok(i >= 0); return t.slice(i, t.indexOf(end, i) + end.length); };
    const m018 = (await readFile(new URL('../db/migrations/018_deleted_accounts_release_beta_capacity.sql', import.meta.url), 'utf8')).split('\n').filter(l => !l.trim().startsWith('--')).join('\n');
    const check = / if exists\(select 1 from public\.watch_subscriptions where owner_user_id=actor and stripe_subscription_id is not null\n\s+and \(status='PENDING' or \(status in \('ACTIVE','PAST_DUE'\) and not cancel_at_period_end\)\)\) then\n  raise exception 'active_subscription_blocked' using errcode='P0001';\n end if;\n/;
    assert.match(fn(m090), check);
    assert.equal(fn(m090).replace(check, ''), fn(m018), 'delete_own_account: 018 plus the watch check, nothing else');
    assert.doesNotMatch(m090.replace(fn(m090), ''), /account_entitlements|billing_accounts|function public\.(apply_stripe_subscription_state|link_stripe_customer|get_billing_account|get_billing_status|delete_own_account)/i); }
  // 096 (couverture mesurée de la veille, Owner decision (14 Dec. 2026)): reviewed — one private measure table and two
  // service_role functions; no billing object, no subscription, no entitlement.
  { const m091 = (await readFile(new URL('../db/migrations/096_watch_coverage.sql', import.meta.url), 'utf8')).split('\n').filter(l => !l.trim().startsWith('--')).join('\n');
    assert.doesNotMatch(m091, /stripe|billing|entitlement|watch_subscriptions/i); }
  // 097 (veille en vigueur, Owner decision (23 Dec. 2026)): reviewed — one private rule and the four functions of the Monday
  // list, each 095's own body plus the rule; no billing object, no entitlement, no Stripe function, nothing widened.
  { const m097 = (await readFile(new URL('../db/migrations/097_watch_in_force.sql', import.meta.url), 'utf8')).split('\n').filter(l => !l.trim().startsWith('--')).join('\n');
    assert.deepEqual([...m097.matchAll(/create or replace function ([\w.]+)\(/g)].map(m => m[1]), ['prospectos_private.watch_in_force', 'public.watches_to_deliver', 'public.prepare_watch_delivery', 'public.claim_watch_reminders', 'public.admin_validate_watch_delivery']);
    assert.deepEqual([...new Set([...m097.matchAll(/(?:insert into|update|delete from) ([\w.]+)/gi)].map(m => m[1]))], ['public.watch_deliveries']);
    assert.doesNotMatch(m097, /billing|entitlement|create table|alter table|policy|grant [^;]*to (?:anon|public)/i); }
  // 098 (e-mails after a watch subscription, Owner request (28 Dec. 2026)): reviewed — one private table of owed e-mails, filled by a
  // trigger that only reads the watch, and two service_role functions; no billing object, no entitlement, the watch is never written.
  { const m098 = (await readFile(new URL('../db/migrations/098_watch_mails.sql', import.meta.url), 'utf8')).split('\n').filter(l => !l.trim().startsWith('--')).join('\n');
    assert.deepEqual([...m098.matchAll(/create or replace function ([\w.]+)\(/g)].map(m => m[1]), ['prospectos_private.watch_mail_owed', 'public.claim_watch_mails', 'public.finish_watch_mail', 'prospectos_private.watch_mail_lost']);
    assert.deepEqual([...new Set([...m098.matchAll(/(?:insert into|\bupdate|delete from) ((?:public|prospectos_private)\.\w+)/gi)].map(m => m[1]))], ['prospectos_private.watch_mails']);
    assert.doesNotMatch(m098, /billing_accounts|entitlement|stripe_events|create policy|grant [^;]*to (?:anon|authenticated|public)/i); }
  // 102 (a paid watch keeps the daily work open, Owner decision (28 Dec. 2026)): reviewed — the access rule only: no plan, no quota,
  // no billing object, no Stripe function; the one row it may write is 093's own reminder, unchanged.
  { const m102 = (await readFile(new URL('../db/migrations/102_watch_daily_access.sql', import.meta.url), 'utf8')).split('\n').filter(l => !l.trim().startsWith('--')).join('\n');
    assert.deepEqual([...m102.matchAll(/create or replace function ([\w.]+)\(/g)].map(m => m[1]), ['prospectos_private.watch_access_for', 'prospectos_private.plan_access_open', 'prospectos_private.write_access_open', 'public.watch_access_open', 'prospectos_private.queue_user_push', 'public.claim_trial_day6']);
    assert.deepEqual([...new Set([...m102.matchAll(/(?:insert into|\bupdate|delete from) ((?:public|prospectos_private)\.\w+)/gi)].map(m => m[1]))], ['prospectos_private.user_push_queue', 'prospectos_private.trial_reminders']);
    assert.doesNotMatch(m102, /billing|stripe|reserve_|quota|create table|alter table|grant [^;]*to (?:anon|public)/i); }
  // 089 (quotas mensuels, Owner decision (13 Dec. 2026)): reviewed — re-creates enforce_plan_limit, reserve_ai_outreach and
  // get_commercial_usage with ONLY their counting window changed; no billing table, no Stripe function, no entitlement row.
  { const m089 = (await readFile(new URL('../db/migrations/089_monthly_quotas.sql', import.meta.url), 'utf8')).split('\n').filter(l => !l.trim().startsWith('--')).join('\n');
    assert.deepEqual([...m089.matchAll(/(?:insert into|update|delete from) ([\w.]+)/gi)].map(m => m[1]), ['prospectos_private.ai_outreach_usage'], 'only 028’s own reservation insert, unchanged');
    assert.doesNotMatch(m089, /function public\.(apply_stripe_subscription_state|link_stripe_customer|get_billing_account|get_billing_status|delete_own_account)|alter table|create table/i);
    assert.deepEqual([...m089.matchAll(/create or replace function ([\w.]+)\(/g)].map(m => m[1]).sort(), ['prospectos_private.enforce_plan_limit', 'prospectos_private.quota_window_end', 'prospectos_private.quota_window_start', 'public.get_commercial_usage', 'public.reserve_ai_outreach']); }
  // 092 (plafond de résultats par source, Owner decision (19 Dec. 2026)): reviewed — one settings update (max_results) and
  // start_discovery re-created with only its cap line per provider; no billing table, no entitlement, no Stripe function.
  { const m092 = (await readFile(new URL('../db/migrations/092_discovery_results_cap.sql', import.meta.url), 'utf8')).split('\n').filter(l => !l.trim().startsWith('--')).join('\n');
    assert.deepEqual([...m092.matchAll(/(?:insert into|update|delete from) ([\w.]+)/gi)].map(m => m[1]), ['prospectos_private.discovery_quota_settings', 'public.discovery_runs', 'prospectos_private.discovery_quota_usage'], 'settings update + 039’s own run insert and unit link, unchanged');
    assert.doesNotMatch(m092, /stripe|billing|entitlement|alter table|create table|policy|grant /i);
    assert.deepEqual([...m092.matchAll(/create or replace function ([\w.]+)\(/g)].map(m => m[1]), ['public.start_discovery']); }
  // 093 (remplissage de l'essai, Owner decision (20 Dec. 2026)): reviewed — READS the owner's entitlement (trial or not),
  // never writes one; no Stripe function, no billing table, no quota consumed (no consume_*/enforce_plan_limit call).
  { const m093 = (await readFile(new URL('../db/migrations/093_trial_fill.sql', import.meta.url), 'utf8')).split('\n').filter(l => !l.trim().startsWith('--')).join('\n');
    // « on conflict … do update set » updates the row just inserted, in the same table: not another target.
    assert.deepEqual([...new Set([...m093.matchAll(/(?:insert into|update|delete from) ([\w.]+)/gi)].map(m => m[1]).filter(t => t !== 'set'))].sort(),
      ['prospectos_private.trial_reminders', 'prospectos_private.user_push_queue', 'public.company_cache', 'public.prospects'], 'cache, the trial prospects, the reminder and its notification only');
    assert.doesNotMatch(m093, /stripe|billing_|consume_|enforce_plan_limit|(insert into|update|delete from) public\.account_entitlements/i);
    assert.doesNotMatch(m093, /policy/i, 'no policy changed'); }
  // 094 (vérification des fiches d'essai, Owner decision (20 Dec. 2026)): reviewed — one run per project and the shared
  // register limit; trial_fill_status recreated (read-only). Never an entitlement, billing table, quota or policy.
  { const m094 = (await readFile(new URL('../db/migrations/094_trial_verify.sql', import.meta.url), 'utf8')).split('\n').filter(l => !l.trim().startsWith('--')).join('\n');
    assert.deepEqual([...new Set([...m094.matchAll(/(?:insert into|update|delete from) ([\w.]+)/gi)].map(m => m[1]).filter(t => t !== 'set'))].sort(),
      ['prospectos_private.register_pace', 'prospectos_private.trial_verify_runs'], 'its own two tables only');
    assert.doesNotMatch(m094, /stripe|billing_|consume_|enforce_plan_limit|(insert into|update|delete from) public\.account_entitlements/i, 'reads the trial, never writes it');
    assert.doesNotMatch(m094, /policy/i, 'no policy changed'); }
  // 058 (sellers of the BODACC sales, owner decision 26 nov. 2026): reviewed — public_events columns, ingestion, enrichment, search.
  assert.doesNotMatch((await readFile(new URL('../db/migrations/058_bodacc_sale_sellers.sql', import.meta.url), 'utf8')).split('\n').filter(l => !l.trim().startsWith('--')).join('\n'), /(insert into|update|delete from) (prospectos_private\.(billing_accounts|stripe_webhook_events|enterprise_limits)|public\.account_entitlements)|function public\.(apply_stripe_subscription_state|link_stripe_customer|get_billing_account|get_billing_status|delete_own_account)/i);
  // 057 (PWA, owner decision 26 nov. 2026): reviewed — push settings, subscriptions and queue; triggers only queue notifications.
  assert.doesNotMatch((await readFile(new URL('../db/migrations/057_pwa_push.sql', import.meta.url), 'utf8')).split('\n').filter(l => !l.trim().startsWith('--')).join('\n'), /(insert into|update|delete from) (prospectos_private\.(billing_accounts|stripe_webhook_events|enterprise_limits)|public\.account_entitlements)|function public\.(apply_stripe_subscription_state|link_stripe_customer|get_billing_account|get_billing_status|delete_own_account)/i);
  // 036 (outreach evidence provenance: one refusing trigger function) has no billing object.
  assert.doesNotMatch((await readFile(new URL('../db/migrations/036_outreach_evidence_revalidation.sql', import.meta.url), 'utf8')).split('\n').filter(l => !l.trim().startsWith('--')).join('\n'), /stripe|billing|entitlement/i);

  // 028 (AI outreach units) READS the caller's entitlement period to count units; it never writes an entitlement nor any Stripe state.
  assert.doesNotMatch((await readFile(new URL('../db/migrations/028_outreach_ai_generation.sql', import.meta.url), 'utf8')).split('\n').filter(l => !l.trim().startsWith('--')).join('\n'), /stripe|billing|(insert into|update|delete from) public\.account_entitlements/i);
  // 029 (outreach provenance at the moment of use: one refusing trigger) has no billing object.
  assert.doesNotMatch((await readFile(new URL('../db/migrations/029_outreach_provenance_revalidation.sql', import.meta.url), 'utf8')).split('\n').filter(l => !l.trim().startsWith('--')).join('\n'), /stripe|billing|entitlement/i);
  // 030 (Signal-first Discovery) reuses the existing Discovery reservation; it has no billing object of its own.
  assert.doesNotMatch((await readFile(new URL('../db/migrations/030_signal_discovery.sql', import.meta.url), 'utf8')).split('\n').filter(l => !l.trim().startsWith('--')).join('\n'), /stripe|billing|entitlement/i);
  // 031 (Next Best Action: recommendations and human decisions) and 032 (legacy place backfill) have no billing object.
  assert.doesNotMatch((await readFile(new URL('../db/migrations/035_self_outreach.sql', import.meta.url), 'utf8')).split('\n').filter(l => !l.trim().startsWith('--')).join('\n'), /stripe|billing|entitlement/i);
  assert.doesNotMatch((await readFile(new URL('../db/migrations/032_signal_legacy_geo.sql', import.meta.url), 'utf8')).split('\n').filter(l => !l.trim().startsWith('--')).join('\n'), /stripe|billing|entitlement/i);
  assert.doesNotMatch((await readFile(new URL('../db/migrations/031_next_best_action.sql', import.meta.url), 'utf8')).split('\n').filter(l => !l.trim().startsWith('--')).join('\n'), /stripe|billing|entitlement/i);
  // 033 (UI-4 USER_DECLARED evidence) has no billing object.
  assert.doesNotMatch((await readFile(new URL('../db/migrations/033_user_declared_evidence.sql', import.meta.url), 'utf8')).split('\n').filter(l => !l.trim().startsWith('--')).join('\n'), /stripe|billing|entitlement/i);
  // 027 (outreach intelligence: style profiles, public content) has no billing object.
  assert.doesNotMatch((await readFile(new URL('../db/migrations/027_outreach_intelligence.sql', import.meta.url), 'utf8')).split('\n').filter(l => !l.trim().startsWith('--')).join('\n'), /stripe|billing|entitlement/i);
  // 024 (Signal Engine) has no billing object: no entitlement, no Stripe state.
  assert.doesNotMatch((await readFile(new URL('../db/migrations/024_signals.sql', import.meta.url), 'utf8')).split('\n').filter(l => !l.trim().startsWith('--')).join('\n'), /stripe|billing|entitlement/i);
  // 025 (pipeline feedback) has no billing object either.
  assert.doesNotMatch((await readFile(new URL('../db/migrations/025_pipeline_feedback.sql', import.meta.url), 'utf8')).split('\n').filter(l => !l.trim().startsWith('--')).join('\n'), /stripe|billing|entitlement/i);
  // 026 (monitoring) READS the caller's effective plan to cap monitoring; it never writes an entitlement nor any Stripe state.
  const m026 = (await readFile(new URL('../db/migrations/026_signal_monitoring.sql', import.meta.url), 'utf8')).split('\n').filter(l => !l.trim().startsWith('--')).join('\n');
  assert.doesNotMatch(m026, /stripe|billing|(insert into|update|delete from) public\.account_entitlements/i);
  assert.deepEqual([...new Set(m026.match(/\w*entitlement\w*/gi))].sort(), ['get_effective_entitlement', 'p_entitlement']);
  // 023 (Équipe offer) extends this bloc's own billing functions with the TEAM plan and its seats: tests/team-offer-db.mjs.
  assert.doesNotMatch((await readFile(new URL('../db/migrations/019_discovery_registry_provider.sql', import.meta.url), 'utf8')).split('\n').filter(l => !l.startsWith('--')).join('\n'), /stripe|billing|subscription|entitlement|beta_program/i);
  // 022 (Pro team) reads entitlements to bill a team on its owner's plan; it never writes an entitlement nor a billing object.
  const m022 = (await readFile(new URL('../db/migrations/022_team_pro.sql', import.meta.url), 'utf8')).split('\n').filter(l => !l.startsWith('--')).join('\n');
  assert.doesNotMatch(m022, /stripe|billing_|subscription|(insert into|update|delete from) public\.account_entitlements/i);
  // 021 (failed run not billed) touches Discovery units only: no billing object, no entitlement.
  assert.doesNotMatch((await readFile(new URL('../db/migrations/021_discovery_failed_run_not_billed.sql', import.meta.url), 'utf8')).split('\n').filter(l => !l.startsWith('--')).join('\n'), /stripe|billing|subscription|entitlement/i);
  // 020 (public trial availability) only READS the beta seats: no billing object, no write anywhere.
  assert.doesNotMatch((await readFile(new URL('../db/migrations/020_public_trial_availability.sql', import.meta.url), 'utf8')).split('\n').filter(l => !l.startsWith('--')).join('\n'), /stripe|billing|subscription|insert |update |delete |alter |drop table/i);
  for (const f of migrations) await db.exec(await readFile(new URL(`../db/migrations/${f}`, import.meta.url), 'utf8'));
  await sql('update prospectos_private.discovery_quota_settings set runs_per_hour=100000, analyses_per_hour=100000, analyses_per_user_per_hour=100000, ai_offer_per_hour=100000');

  const U = n => `00000000-0000-4000-8000-0000000001${String(n).padStart(2, '0')}`;
  const users = { trial: U(1), pro: U(2), legacy: U(3), internal: U(4), gone: U(5), ent: U(6), other: U(7), fresh: U(8) };
  for (const [k, id] of Object.entries(users)) await sql('insert into auth.users(id,email) values ($1,$2)', [id, `${k}@test`]);
  const ctx = {};
  for (const [k, u] of Object.entries(users)) {
    const org = (await as(u, `select public.create_organization('Org') id`)).rows[0].id;
    const project = (await as(u, `insert into public.projects(organization_id,name) values($1,'P') returning id`, [org])).rows[0].id;
    const prospect = (await as(u, `insert into public.prospects(organization_id,project_id,name,website,status) values($1,$2,'Studio','https://studio.example','À analyser') returning id`, [org, project])).rows[0].id;
    ctx[k] = { user: u, org, project, prospect };
  }
  // Existing production-like entitlements: a 7-day trial ('BETA'), a manual paid one ('PAID'), INTERNAL.
  const entitle = (u, plan, start, end, status = 'ACTIVE') => sql(`insert into public.account_entitlements(user_id,plan,status,starts_at,expires_at) values ($1,$2,$3,$4,$5)
    on conflict (user_id) do update set plan=excluded.plan,status=excluded.status,starts_at=excluded.starts_at,expires_at=excluded.expires_at`, [u, plan, status, iso(start), iso(end)]);
  const n0 = nowS();
  for (const k of ['trial', 'pro', 'gone', 'other']) await entitle(users[k], 'BETA', n0 - 2 * DAY, n0 + 5 * DAY);
  await entitle(users.legacy, 'PAID', n0 - 10 * DAY, n0 + 20 * DAY);
  await entitle(users.internal, 'INTERNAL', n0 - DAY, n0 + 3650 * DAY);
  const ent = u => sql('select plan,status,starts_at,expires_at,updated_at from public.account_entitlements where user_id=$1', [u]).then(r => r.rows[0]);
  const usage = u => as(u, 'select public.get_commercial_usage() u').then(r => r.rows[0].u);
  const billing = u => as(u, 'select public.get_billing_status() b').then(r => r.rows[0].b);
  const discover = c => as(c.user, `select public.start_discovery($1,'studios sport','Lyon','[]','brave',20,'{}'::jsonb) run`, [c.project]);
  const analyze = c => as(c.user, 'select public.consume_analysis_quota($1)', [c.prospect]);
  const prefill = (c, action, n, at = 'now()') => sql(`insert into prospectos_private.discovery_quota_usage(organization_id,action,user_id,used_at) select $1,$2,$3,${at} from generate_series(1,$4)`, [c.org, action, c.user, n]);
  const events = () => sql('select count(*)::int n from prospectos_private.stripe_webhook_events').then(r => r.rows[0].n);
  // Customers are linked the way checkout links them (service_role, link_stripe_customer).
  for (const [k, c] of [['trial', 'cus_trial'], ['pro', 'cus_pro'], ['internal', 'cus_internal'], ['gone', 'cus_gone'], ['other', 'cus_other']]) await store.linkCustomer(users[k], c);
  const P0 = n0 - DAY, P1 = n0 + 29 * DAY, P2 = n0 + 59 * DAY;

  // ---------------------------------------------------------------- privileges
  await check('PRIVATE: members cannot read billing tables nor call server-only functions; anon cannot read a status', async () => {
    for (const t of ['billing_accounts', 'stripe_webhook_events', 'enterprise_limits'])
      await refused(() => as(users.trial, `select * from prospectos_private.${t}`), /permission denied/, `reading ${t}`);
    await refused(() => as(users.trial, `select public.link_stripe_customer($1,'cus_evil')`, [users.trial]), /permission denied/, 'link_stripe_customer as a member');
    await refused(() => as(users.trial, 'select public.get_billing_account($1)', [users.pro]), /permission denied/, 'get_billing_account as a member');
    await refused(() => as(users.trial, `select public.apply_stripe_subscription_state('evt_x','invoice.paid','cus_trial','sub_x','price_pro99','PRO','active',now(),now()+interval '30 days',false,true)`), /permission denied/, 'granting oneself PRO');
    await refused(() => as(users.trial, `select public.grant_enterprise_access('trial@test',now(),now()+interval '1 year',9999,9999,9999)`), /permission denied/, 'granting oneself ENTERPRISE');
    await refused(() => asService(`select public.grant_enterprise_access('trial@test',now(),now()+interval '1 year',9999,9999,9999)`), /permission denied/, 'ENTERPRISE through the app server');
    await refused(() => as(users.trial, `update public.account_entitlements set plan='PRO' where user_id=$1`, [users.trial]), /permission denied/, 'writing one\'s own plan');
    await refused(() => as(undefined, 'select public.get_billing_status()'), /permission denied|Authentication required/, 'anon status');
    const b = await billing(users.trial);
    // 023 adds the paid seats of an Équipe subscription (null otherwise): still no Stripe identifier.
    assert.deepEqual(Object.keys(b).sort(), ['cancel_at_period_end', 'current_period_end', 'has_customer', 'plan', 'seats', 'status']);
    assert.doesNotMatch(JSON.stringify(b), /cus_|sub_|price_/, 'no Stripe identifier reaches the browser');
    assert.deepEqual(await billing(users.legacy), { has_customer: false });
  });

  // ---------------------------------------------------------------- I, V: checkout completed ≠ paid
  await check('I, V: checkout.session.completed with an unconfirmed payment links the subscription, the trial stays a trial', async () => {
    const r = await deliver('checkout.session.completed', subscription({ id: 'sub_t', customer: 'cus_trial', status: 'incomplete', start: P0, end: P1, invoice: 'open' }));
    assert.equal(r.status, 200); assert.equal(r.body.outcome, 'status_synced');
    const e = await ent(users.trial); assert.equal(e.plan, 'BETA'); assert.equal(e.status, 'ACTIVE');
    assert.equal((await usage(users.trial)).discovery_limit, 20, 'still the 20 / 50 / 5 trial');
    assert.equal((await billing(users.trial)).status, 'incomplete');
  });

  // ---------------------------------------------------------------- J, K, X, Z: invoice.paid
  await check('J, K, X, Z: invoice.paid → BETA (db PAID) over the Stripe period, 100 / 250 / 25, counters restart at the period start', async () => {
    await prefill(ctx.trial, 'discovery', 7, `to_timestamp(${P0 - 3600})`); // used during the trial, before the paid period
    await prefill(ctx.trial, 'discovery', 2); // inside the paid period
    const r = await deliver('invoice.paid', subscription({ id: 'sub_t', customer: 'cus_trial', start: P0, end: P1 }));
    assert.equal(r.body.outcome, 'granted');
    const e = await ent(users.trial);
    assert.equal(e.plan, 'PAID'); assert.equal(e.status, 'ACTIVE');
    assert.equal(e.starts_at.toISOString(), iso(P0)); assert.equal(e.expires_at.toISOString(), iso(P1));
    const u = await usage(users.trial);
    assert.deepEqual([u.discovery_limit, u.analysis_limit, u.ai_offer_limit], [100, 250, 25]);
    assert.equal(u.discovery_used, 2, 'only the uses of the current Stripe period count');
    assert.equal(u.period_end, iso(P1).replace('.000Z', '+00:00'));
  });
  await check('Trial → paid keeps the organization, projects and prospects; activate_trial never downgrades the paid plan', async () => {
    assert.equal((await as(users.trial, 'select count(*)::int n from public.prospects')).rows[0].n, 1);
    assert.equal((await as(users.trial, 'select count(*)::int n from public.projects')).rows[0].n, 1);
    const again = (await as(users.trial, 'select public.activate_trial() r')).rows[0].r;
    assert.equal(again.plan, 'PAID');
  });

  // ---------------------------------------------------------------- O, AD: idempotence
  await check('O: the same event delivered again has no effect at all (no second period change, no second reset)', async () => {
    const sub = subscription({ id: 'sub_t', customer: 'cus_trial', start: P0, end: P1 });
    const first = await deliver('invoice.paid', sub, { id: 'evt_replay' });
    const before = await ent(users.trial); const count = await events();
    const replay = await deliver('invoice.paid', sub, { id: 'evt_replay' });
    assert.equal(first.body.outcome, 'unchanged'); assert.equal(replay.body.outcome, 'duplicate');
    assert.deepEqual(await ent(users.trial), before); assert.equal(await events(), count);
  });
  await check('AD: two deliveries of one event at the same moment → applied once, the other is a duplicate', async () => {
    const args = ['evt_simultaneous', 'invoice.paid', 'cus_other', 'sub_o', 'price_pro99', 'PRO', 'active', iso(P0), iso(P1), false, true];
    const q = 'select public.apply_stripe_subscription_state($1,$2,$3,$4,$5,$6,$7,$8,$9,$10,$11) r';
    const [a, b] = await Promise.all([sql(q, args), sql(q, args)]);
    assert.deepEqual([a.rows[0].r.outcome, b.rows[0].r.outcome].sort(), ['duplicate', 'granted']);
    assert.equal((await sql(`select count(*)::int n from prospectos_private.stripe_webhook_events where event_id='evt_simultaneous'`)).rows[0].n, 1);
    assert.equal((await sql(`select count(*)::int n from prospectos_private.billing_accounts where user_id=$1`, [users.other])).rows[0].n, 1, 'one billing row, one customer');
  });

  // ---------------------------------------------------------------- L, Y: PRO
  await check('L, Y: PRO price → PRO, 300 / 750 / 75, enforced by the database', async () => {
    const r = await deliver('invoice.paid', subscription({ id: 'sub_p', customer: 'cus_pro', price: 'price_pro99', start: P0, end: P1 }));
    assert.equal(r.body.outcome, 'granted'); assert.equal((await ent(users.pro)).plan, 'PRO');
    const u = await usage(users.pro); assert.deepEqual([u.discovery_limit, u.analysis_limit, u.ai_offer_limit], [300, 750, 75]);
    await prefill(ctx.pro, 'discovery', 299); await discover(ctx.pro);
    await refused(() => discover(ctx.pro), /plan_limit_reached/, 'the 301st Discovery of the period');
    await prefill(ctx.pro, 'analysis', 750);
    await refused(() => analyze(ctx.pro), /plan_limit_reached/, 'the 751st analysis');
  });

  // ---------------------------------------------------------------- M
  await check('M: an unknown price, even active and paid, grants nothing (logged outcome unknown_price)', async () => {
    const before = await ent(users.fresh);
    await store.linkCustomer(users.fresh, 'cus_fresh');
    const r = await deliver('invoice.paid', subscription({ id: 'sub_f', customer: 'cus_fresh', price: 'price_unknown', start: P0, end: P1 }));
    assert.equal(r.body.outcome, 'unknown_price'); assert.deepEqual(await ent(users.fresh), before);
    assert.equal(before, undefined, 'still no entitlement: the application gate keeps refusing paid actions');
  });

  // ---------------------------------------------------------------- N
  await check('N: a forged event (wrong signature) changes nothing in the database', async () => {
    const count = await events(); const before = await ent(users.fresh);
    const r = await deliver('invoice.paid', subscription({ id: 'sub_f', customer: 'cus_fresh', price: 'price_pro99', start: P0, end: P1 }), { secret: 'whsec_attacker' });
    assert.equal(r.status, 400); assert.equal(await events(), count); assert.deepEqual(await ent(users.fresh), before);
  });

  // ---------------------------------------------------------------- P, T: past_due / payment failed
  await check('P, T: invoice.payment_failed / past_due → status synced, warning available, nothing extended, nothing deleted', async () => {
    const renewal = subscription({ id: 'sub_p', customer: 'cus_pro', price: 'price_pro99', status: 'past_due', start: P1, end: P2, invoice: 'open' });
    const r = await deliver('invoice.payment_failed', renewal);
    assert.equal(r.body.outcome, 'status_synced');
    const e = await ent(users.pro); assert.equal(e.status, 'ACTIVE'); assert.equal(e.expires_at.toISOString(), iso(P1), 'access runs to the end of the PAID period only');
    assert.equal((await billing(users.pro)).status, 'past_due');
    assert.equal((await as(users.pro, 'select count(*)::int n from public.prospects')).rows[0].n, 1);
    const r2 = await deliver('customer.subscription.updated', renewal);
    assert.equal(r2.body.outcome, 'status_synced');
  });
  await check('Z: renewal paid → the window moves to the new Stripe period and the counters restart; an older state never moves it back', async () => {
    const r = await deliver('invoice.paid', subscription({ id: 'sub_p', customer: 'cus_pro', price: 'price_pro99', start: P1, end: P2 }));
    assert.equal(r.body.outcome, 'granted');
    const e = await ent(users.pro); assert.equal(e.starts_at.toISOString(), iso(P1)); assert.equal(e.expires_at.toISOString(), iso(P2));
    const stale = await deliver('customer.subscription.updated', subscription({ id: 'sub_p', customer: 'cus_pro', price: 'price_pro99', start: P0, end: P1 }));
    assert.equal(stale.body.outcome, 'unchanged'); assert.equal((await ent(users.pro)).expires_at.toISOString(), iso(P2));
    await sql('update public.account_entitlements set starts_at=$2, expires_at=$3 where user_id=$1', [users.pro, iso(P0), iso(P1)]); // back to the current period for the next checks
    await sql(`update prospectos_private.billing_accounts set current_period_start=$2,current_period_end=$3,subscription_status='active' where user_id=$1`, [users.pro, iso(P0), iso(P1)]);
  });

  // ---------------------------------------------------------------- Q, R, S
  await check('Q: cancel_at_period_end → access kept until the period end, shown to the member', async () => {
    const r = await deliver('customer.subscription.updated', subscription({ id: 'sub_t', customer: 'cus_trial', start: P0, end: P1, cancel: true }));
    assert.ok(['unchanged', 'status_synced'].includes(r.body.outcome));
    const e = await ent(users.trial); assert.equal(e.status, 'ACTIVE'); assert.equal(e.expires_at.toISOString(), iso(P1));
    const b = await billing(users.trial); assert.equal(b.cancel_at_period_end, true);
    await discover(ctx.trial);
  });
  await check('R, S: subscription deleted → paid actions refused, every business row kept, account still readable', async () => {
    const r = await deliver('customer.subscription.deleted', subscription({ id: 'sub_t', customer: 'cus_trial', status: 'canceled', start: P0, end: P1, cancel: true }));
    assert.equal(r.body.outcome, 'access_ended');
    assert.equal((await ent(users.trial)).status, 'EXPIRED');
    await refused(() => discover(ctx.trial), /plan_limit_reached/, 'a Discovery after the end of the subscription');
    await refused(() => analyze(ctx.trial), /plan_limit_reached/, 'an analysis after the end of the subscription');
    for (const t of ['organizations', 'projects', 'prospects']) assert.equal((await as(users.trial, `select count(*)::int n from public.${t}`)).rows[0].n, 1, t);
    assert.equal((await usage(users.trial)).active, false);
    assert.equal((await billing(users.trial)).status, 'canceled');
  });
  await check('Resubscribing after a cancellation (new subscription, same customer) grants again; the old subscription cannot undo it', async () => {
    const r = await deliver('invoice.paid', subscription({ id: 'sub_t2', customer: 'cus_trial', price: 'price_pro99', start: P0 + 3600, end: P1 + 3600 }));
    assert.equal(r.body.outcome, 'granted'); assert.equal((await ent(users.trial)).plan, 'PRO');
    const old = await deliver('customer.subscription.deleted', subscription({ id: 'sub_t', customer: 'cus_trial', status: 'canceled', start: P0, end: P1 }));
    assert.equal(old.body.outcome, 'stale_subscription'); assert.equal((await ent(users.trial)).status, 'ACTIVE');
  });
  await check('unpaid (retries exhausted) ends paid access like a cancellation', async () => {
    const r = await deliver('customer.subscription.updated', subscription({ id: 'sub_o', customer: 'cus_other', price: 'price_pro99', status: 'unpaid', start: P0, end: P1, invoice: 'open' }));
    assert.equal(r.body.outcome, 'access_ended'); assert.equal((await ent(users.other)).status, 'EXPIRED');
  });

  // ---------------------------------------------------------------- AB, manual plans, unknown customer
  await check('AB: a legacy manually-activated PAID account keeps 100 / 250 / 25 and is never touched by a foreign event', async () => {
    const u = await usage(users.legacy); assert.deepEqual([u.plan, u.discovery_limit, u.analysis_limit, u.ai_offer_limit], ['PAID', 100, 250, 25]);
    const before = await ent(users.legacy);
    const r = await deliver('invoice.paid', subscription({ id: 'sub_x', customer: 'cus_unlinked', price: 'price_pro99', start: P0, end: P1 }));
    assert.equal(r.body.outcome, 'unknown_customer'); assert.deepEqual(await ent(users.legacy), before);
  });
  await check('INTERNAL is never changed by Stripe', async () => {
    const r = await deliver('invoice.paid', subscription({ id: 'sub_i', customer: 'cus_internal', price: 'price_beta49', start: P0, end: P1 }));
    assert.equal(r.body.outcome, 'manual_plan_kept'); assert.equal((await ent(users.internal)).plan, 'INTERNAL');
  });
  await check('ENTERPRISE: operator-only activation with contract dates and custom limits; without limits nothing is consumable', async () => {
    const g = (await sql(`select public.grant_enterprise_access('ent@test',now()-interval '1 day',now()+interval '1 year',3,1000,10) r`)).rows[0].r;
    assert.equal(g.plan, 'ENTERPRISE');
    const u = await usage(users.ent); assert.deepEqual([u.plan, u.discovery_limit, u.analysis_limit, u.ai_offer_limit], ['ENTERPRISE', 3, 1000, 10]);
    await discover(ctx.ent); await discover(ctx.ent); await discover(ctx.ent);
    await refused(() => discover(ctx.ent), /plan_limit_reached/, 'beyond the contractual Discovery limit');
    await sql('delete from prospectos_private.enterprise_limits where user_id=$1', [users.ent]);
    await refused(() => analyze(ctx.ent), /plan_limit_reached/, 'ENTERPRISE without configured limits');
    await refused(() => sql(`select public.grant_enterprise_access('ent@test',now(),now()-interval '1 day',1,1,1)`), /Invalid contract dates/, 'contract ending before it starts');
  });

  // ---------------------------------------------------------------- AE: one customer per user
  await check('AE: two racing checkouts store ONE customer per user; a customer can never be linked to two users', async () => {
    const created = new Map();
    const stripe = {
      retrievePrice: async id => ({ id, active: true, currency: 'eur', unit_amount: PRICE[id], livemode: false, recurring: { interval: 'month', interval_count: 1 }, type: 'recurring' }),
      createCustomer: async (_p, key) => { if (!created.has(key)) created.set(key, { id: `cus_race${created.size}` }); return created.get(key); },
      createCheckoutSession: async () => ({ id: 'cs_1', url: 'https://checkout.stripe.com/c/pay/cs_1' }),
      createPortalSession: async () => ({ url: 'https://billing.stripe.com/p/1' }),
      retrieveSubscription: async () => { throw new Error('unused'); },
    };
    await sql('insert into auth.users(id,email) values ($1,$2)', [U(9), 'race@test']);
    const start = () => startCheckout({ userId: U(9), email: 'race@test', body: { plan: 'BETA' }, origin: 'https://preview.example.test' }, { config, stripe, store });
    const [a, b] = [await start(), await start()];
    assert.equal(a.status, 200); assert.equal(b.status, 200);
    assert.equal((await sql('select count(*)::int n from prospectos_private.billing_accounts where user_id=$1', [U(9)])).rows[0].n, 1);
    assert.equal(await store.linkCustomer(U(9), 'cus_otherrace'), 'cus_race0', 'the first stored customer wins');
    await refused(() => store.linkCustomer(users.ent, 'cus_race0'), /duplicate key|unique/, 'one customer for two users');
  });

  // ---------------------------------------------------------------- AF: deletion
  await check('AF: account deletion is refused while a subscription still bills; allowed once cancelled at period end; no dangling reference', async () => {
    await deliver('invoice.paid', subscription({ id: 'sub_g', customer: 'cus_gone', start: P0, end: P1 }));
    await sql(`insert into public.memberships(organization_id,user_id,role) values ($1,$2,'owner')`, [ctx.gone.org, users.legacy]); // not the last owner: only the billing rule decides
    await refused(() => as(users.gone, 'select public.delete_own_account()'), /active_subscription_blocked/, 'deleting an account whose subscription keeps billing');
    assert.equal((await sql('select count(*)::int n from public.memberships where user_id=$1', [users.gone])).rows[0].n, 1, 'a refused deletion removes nothing');
    await deliver('customer.subscription.updated', subscription({ id: 'sub_g', customer: 'cus_gone', start: P0, end: P1, cancel: true }));
    assert.deepEqual((await as(users.gone, 'select public.delete_own_account() r')).rows[0].r, { memberships_removed: true });
    const orphans = await sql('select count(*)::int n from prospectos_private.billing_accounts b left join auth.users u on u.id=b.user_id where u.id is null');
    assert.equal(orphans.rows[0].n, 0, 'every billing row still points to an existing (anonymized) auth user');
    // The final Stripe event at period end still resolves cleanly.
    const end = await deliver('customer.subscription.deleted', subscription({ id: 'sub_g', customer: 'cus_gone', status: 'canceled', start: P0, end: P1, cancel: true }));
    assert.equal(end.body.outcome, 'access_ended');
  });

  // ---------------------------------------------------------------- invariants
  await check('Invalid states are refused by the database itself (plan, status, ids, period)', async () => {
    const q = (a) => asService('select public.apply_stripe_subscription_state($1,$2,$3,$4,$5,$6,$7,$8,$9,$10,$11)', a);
    const ok = ['evt_bad1', 'invoice.paid', 'cus_pro', 'sub_p', 'price_pro99', 'PRO', 'active', iso(P0), iso(P1), false, true];
    for (const [i, v] of [[5, 'INTERNAL'], [5, 'ENTERPRISE'], [6, 'bogus'], [2, 'cus_'], [3, 'sub x'], [0, 'evt_bad;drop'], [8, iso(P0 - 10)]]) {
      const a = [...ok]; a[i] = v;
      await refused(() => q(a), /Invalid billing state/, `value ${v}`);
    }
  });
  await check('MIGRATION_IDEMPOTENT: re-applying 017 keeps every row and function', async () => {
    const before = [await ent(users.pro), await events()];
    await db.exec(await readFile(new URL('../db/migrations/017_stripe_billing.sql', import.meta.url), 'utf8'));
    assert.deepEqual([await ent(users.pro), await events()], before);
    assert.equal((await usage(users.pro)).discovery_limit, 300);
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
