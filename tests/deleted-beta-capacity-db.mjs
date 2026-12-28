// PostgreSQL integration coverage for migration 018: a deleted account gives its beta seat back, is never an
// active trial again, keeps its history, and the capacity limit still binds real accounts. Same PGlite harness
// as tests/stripe-billing-db.mjs (whole migration chain, Supabase role/JWT shim).
import { strict as assert } from 'node:assert';
import { readFile, readdir } from 'node:fs/promises';
import { PGlite } from '@electric-sql/pglite';

const db = new PGlite();
const sql = (text, params = []) => db.query(text, params);
async function as(user, text, params = []) {
  await sql('reset role');
  await sql("select set_config('request.jwt.claim.sub', $1, false)", [user ?? '']);
  await sql(`set role ${user === undefined ? 'anon' : 'authenticated'}`);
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
const U = n => `00000000-0000-4000-8000-0000000002${String(n).padStart(2, '0')}`;
const seats = async () => (await sql('select prospectos_private.beta_seats_used() n')).rows[0].n;
const ent = async u => (await sql('select plan,status from public.account_entitlements where user_id=$1', [u])).rows[0] ?? null;
const addUser = (id, email) => sql('insert into auth.users(id,email) values ($1,$2)', [id, email]);

try {
  await db.exec(`
    create role anon nologin;
    create role authenticated nologin;
    create role service_role nologin bypassrls;
    create schema auth;
    create table auth.users (id uuid primary key, email text, created_at timestamptz not null default now(),
      email_confirmed_at timestamptz, last_sign_in_at timestamptz, banned_until timestamptz);
    create function auth.uid() returns uuid language sql stable as $$
      select nullif(current_setting('request.jwt.claim.sub', true), '')::uuid
    $$;
    grant usage on schema auth, public to anon, authenticated, service_role;
    grant execute on function auth.uid() to anon, authenticated, service_role;
  `);
  await db.exec(await readFile(new URL('../db/schema.sql', import.meta.url), 'utf8'));
  const migrations = (await readdir(new URL('../db/migrations/', import.meta.url))).filter(f => f.endsWith('.sql')).sort();
  // Later migrations must not touch accounts or beta capacity: 019 (Discovery register provider) only widens Discovery providers.
  // 060 (cockpit, écran Pipeline, Owner decision (26 nov. 2026)): reviewed — its own tables (stage, append-only moves) and admin-only functions; nothing else touched.
  // 061 (pages Créations d'entreprises, Owner decision (30 nov. 2026)): reviewed — its own public table of aggregates and one server-only writer; nothing else touched.
  // 063 (opposition à la prospection, Owner request (5 Dec. 2026)): reviewed — no membership, user, beta capacity or entitlement write.
  // 064 (téléphone de l'entreprise, Owner decision (5 Dec. 2026)): no membership, user or entitlement write.
  assert.doesNotMatch((await readFile(new URL('../db/migrations/064_phone_lookup.sql', import.meta.url), 'utf8')).split('\n').filter(l => !l.trim().startsWith('--')).join('\n'), /(insert into|update|delete from) (public\.memberships|auth\.users|public\.account_entitlements)|beta_program|beta_seat/i);
  // Owner decision (5 Dec. 2026, PR D1): 065 (no stored phone or e-mail) touches none of these.
  assert.doesNotMatch((await readFile(new URL('../db/migrations/065_no_contact_data.sql', import.meta.url), 'utf8')).split('\n').filter(l => !l.trim().startsWith('--')).join('\n'), /(insert into|update|delete from) (public\.memberships|auth\.users|public\.account_entitlements)|beta_program|beta_seat/i);
  // Owner decision (5 Dec. 2026): 066 (WhatsApp links are numbers) touches none of these either.
  assert.doesNotMatch((await readFile(new URL('../db/migrations/066_whatsapp_links_masked.sql', import.meta.url), 'utf8')).split('\n').filter(l => !l.trim().startsWith('--')).join('\n'), /(insert into|update|delete from) (public\.memberships|auth\.users|public\.account_entitlements)|beta_program|beta_seat/i);
  // Owner decision (5 Dec. 2026): 067 (prospecting e-mail removed: its own empty tables and functions) touches none of these.
  assert.doesNotMatch((await readFile(new URL('../db/migrations/067_remove_email_prospecting.sql', import.meta.url), 'utf8')).split('\n').filter(l => !l.trim().startsWith('--')).join('\n'), /(insert into|update|delete from) (public\.memberships|auth\.users|public\.account_entitlements)|beta_program|beta_seat/i);
  assert.doesNotMatch((await readFile(new URL('../db/migrations/068_registry_exclusion.sql', import.meta.url), 'utf8')).split('\n').filter(l => !l.trim().startsWith('--')).join('\n'), /(insert into|update|delete from) (public\.memberships|auth\.users|public\.account_entitlements)|beta_program|beta_seat/i);
  assert.doesNotMatch((await readFile(new URL('../db/migrations/070_purge_test_fixtures.sql', import.meta.url), 'utf8')).split('\n').filter(l => !l.trim().startsWith('--')).join('\n'), /(insert into|update|delete from) (public\.memberships|auth\.users|public\.account_entitlements)|beta_program|beta_seat/i);
  // 071 (Owner decision, 6 Dec. 2026): test-account marker and 48-hour indicator — no billing, membership or evidence write.
  // Its beta_analytics is checked word for word below; the rest of the migration touches none of these.
  // 071 (Owner decision, 6 Dec. 2026): beta_analytics is 018's body, word for word, plus ONE condition — test accounts left
  // out like the INTERNAL ones. The seat rule (beta_seats_used) and the admin check are unchanged.
  { const fn = (src) => { const t = src.split('\n').filter(l => !l.trim().startsWith('--')).join('\n'); const a = t.indexOf('create or replace function public.beta_analytics()'); return t.slice(a, t.indexOf('end $$;', a)); };
    const m018 = fn(await readFile(new URL('../db/migrations/018_deleted_accounts_release_beta_capacity.sql', import.meta.url), 'utf8'));
    const m071 = fn(await readFile(new URL('../db/migrations/071_measure_test_accounts.sql', import.meta.url), 'utf8'));
    assert.equal(m071, m018.replace("where coalesce(ae.plan,'') <> 'INTERNAL'\n", "where coalesce(ae.plan,'') <> 'INTERNAL'\n     and not exists(select 1 from prospectos_private.test_accounts t where t.organization_id=m.organization_id)\n")); }
  assert.doesNotMatch((await readFile(new URL('../db/migrations/071_measure_test_accounts.sql', import.meta.url), 'utf8')).split('\n').filter(l => !l.trim().startsWith('--')).join('\n').replace(/create or replace function public\.beta_analytics\(\)[\s\S]*?end \$\$;/, ''), /(insert into|update|delete from) (public\.memberships|auth\.users|public\.account_entitlements)|beta_program|beta_seat/i);
  // 072 (Owner decision, 6 Dec. 2026): watch profiles (PR C, C1) — its own table and policies, a read-only counts function.
  assert.doesNotMatch((await readFile(new URL('../db/migrations/072_watch_profiles.sql', import.meta.url), 'utf8')).split('\n').filter(l => !l.trim().startsWith('--')).join('\n'), /(insert into|update|delete from) (public\.memberships|auth\.users|public\.account_entitlements)|beta_program|beta_seat/i);
  // 073 (Owner decision, 6 Dec. 2026): domiciliation fingerprint and arrondissements (C1-bis) — one column on public_events, a backfill bookkeeping table and functions; no billing, entitlement, evidence or policy object.
  assert.doesNotMatch((await readFile(new URL('../db/migrations/073_domiciliation.sql', import.meta.url), 'utf8')).split('\n').filter(l => !l.trim().startsWith('--')).join('\n'), /(insert into|update|delete from) (public\.memberships|auth\.users|public\.account_entitlements)|beta_program|beta_seat/i);
  assert.doesNotMatch((await readFile(new URL('../db/migrations/063_prospecting_opposition.sql', import.meta.url), 'utf8')).split('\n').filter(l => !l.trim().startsWith('--')).join('\n'), /(insert into|update|delete from) (public\.memberships|auth\.users|public\.account_entitlements)|beta_program|beta_seat/i);
  // 062 (fin d'essai en lecture seule, Owner decision (5 Dec. 2026)): reviewed — no membership, user, beta capacity or account
  // deletion change; its only entitlement write is the administrator's reactivation of an existing BETA trial (no new seat).
  { const m062 = (await readFile(new URL('../db/migrations/062_trial_end_read_only.sql', import.meta.url), 'utf8')).split('\n').filter(l => !l.trim().startsWith('--')).join('\n');
    assert.doesNotMatch(m062, /(insert into|update|delete from) (public\.memberships|auth\.users)|beta_program|beta_seats_used|delete_own_account|insert into public\.account_entitlements/i);
    assert.equal((m062.match(/update public\.account_entitlements/gi) ?? []).length, 1);
    assert.match(m062, /if e\.status='REVOKED' then raise exception 'trial_reactivation_revoked'/, 'a revoked trial is never brought back'); }
  assert.deepEqual(migrations.slice(migrations.indexOf('018_deleted_accounts_release_beta_capacity.sql')), ['018_deleted_accounts_release_beta_capacity.sql', '019_discovery_registry_provider.sql', '020_public_trial_availability.sql', '021_discovery_failed_run_not_billed.sql', '022_team_pro.sql', '023_team_offer.sql', '024_signals.sql', '025_pipeline_feedback.sql', '026_signal_monitoring.sql', '027_outreach_intelligence.sql', '028_outreach_ai_generation.sql', '029_outreach_provenance_revalidation.sql', '030_signal_discovery.sql', '031_next_best_action.sql', '032_signal_legacy_geo.sql', '033_user_declared_evidence.sql','034_release_legacy_test_billing.sql', '035_self_outreach.sql', '036_outreach_evidence_revalidation.sql', '037_outreach_booking_meetings.sql', '039_discovery_bodacc_sales_provider.sql', '040_morning_digest.sql', '041_icp_import.sql', '042_demo_shares.sql', '043_dedicated_tracking.sql', '044_notification_state.sql', '045_public_events.sql', '046_prospect_lists.sql', '047_rate_limits.sql', '048_retention.sql', '049_lead_base.sql', '050_prospect_siren.sql', '051_bodacc_sale_signal.sql', '052_partner_program.sql', '053_partner_applications_retention.sql', '054_bodacc_sale_rule_counts.sql', '055_public_event_reclassification.sql', '056_admin_cockpit.sql', '057_pwa_push.sql', '058_bodacc_sale_sellers.sql', '059_admin_clients.sql', '060_admin_pipeline.sql', '061_creation_figures.sql', '062_trial_end_read_only.sql', '063_prospecting_opposition.sql', '064_phone_lookup.sql', '065_no_contact_data.sql', '066_whatsapp_links_masked.sql', '067_remove_email_prospecting.sql', '068_registry_exclusion.sql', '070_purge_test_fixtures.sql', '071_measure_test_accounts.sql', '072_watch_profiles.sql', '073_domiciliation.sql', '074_drop_watch_preview_relay.sql', '075_notice_confirmations.sql', '076_auto_verification.sql', '077_target_total_demo_audit.sql', '079_transfer_origins.sql', '080_reclass_v2.sql', '081_boamp_watch.sql', '085_boamp_zone.sql', '086_group_rule.sql', '087_demo_today_link.sql', '088_partner_space.sql', '089_monthly_quotas.sql', '092_discovery_results_cap.sql', '093_trial_fill.sql', '094_trial_verify.sql', '095_watch_self_service.sql', '096_watch_coverage.sql','097_watch_in_force.sql','098_watch_mails.sql','102_watch_daily_access.sql']);
  // 025 and 026 (Signal Engine) never write entitlements, the beta capacity or memberships, nor change delete_own_account
  // (026 only READS memberships and auth.users activity to pause monitoring without a user).
  // 027 (outreach intelligence) never writes them either, nor does 029 (outreach provenance: one refusing trigger),
  // nor 030 (Signal-first Discovery: its own tables; it only READS memberships to check the server path's user).
  // 033 (UI-4 USER_DECLARED evidence) only changes evidence: no entitlement, beta capacity or membership.
  // 034 (one-off release of one legacy TEST billing link) expires ONE entitlement, never the beta capacity nor
  // memberships: pinned by tests/legacy-test-billing-cleanup-db.mjs.
  // 035 (Self-Outreach) has its own tables only: no entitlement, beta capacity or membership.
  // 036 (outreach evidence provenance: one refusing trigger function) touches none of them either.
  // 043 (veille dédiée) has its own tables only; it READS memberships and account_entitlements, never writes them.
  // 044 (notification read state) has its own table only.
  // 045 (national collection) has its own tables only.
  // 046 (référentiel des listes) has its own tables only (an organization reference, set null on delete).
  // 060 (cockpit, écran Pipeline, Owner decision (26 nov. 2026)): reviewed — its own tables (stage, append-only moves) and admin-only functions; nothing else touched.
  // 061 (pages Créations d'entreprises, Owner decision (30 nov. 2026)): reviewed — its own public table of aggregates and one server-only writer; nothing else touched.
  for (const f of ['025_pipeline_feedback.sql', '026_signal_monitoring.sql', '027_outreach_intelligence.sql', '028_outreach_ai_generation.sql', '029_outreach_provenance_revalidation.sql', '030_signal_discovery.sql', '031_next_best_action.sql', '032_signal_legacy_geo.sql', '033_user_declared_evidence.sql', '035_self_outreach.sql', '036_outreach_evidence_revalidation.sql', '037_outreach_booking_meetings.sql', '039_discovery_bodacc_sales_provider.sql', '040_morning_digest.sql', '041_icp_import.sql', '042_demo_shares.sql', '043_dedicated_tracking.sql', '044_notification_state.sql', '045_public_events.sql', '046_prospect_lists.sql', '047_rate_limits.sql', '048_retention.sql', '049_lead_base.sql', '050_prospect_siren.sql', '051_bodacc_sale_signal.sql', '052_partner_program.sql', '053_partner_applications_retention.sql', '054_bodacc_sale_rule_counts.sql', '055_public_event_reclassification.sql', '056_admin_cockpit.sql', '057_pwa_push.sql', '058_bodacc_sale_sellers.sql', '059_admin_clients.sql', '060_admin_pipeline.sql', '061_creation_figures.sql']) assert.doesNotMatch((await readFile(new URL(`../db/migrations/${f}`, import.meta.url), 'utf8')).split('\n').filter(l => !l.trim().startsWith('--')).join('\n'), /(insert into|update|delete from) (public\.account_entitlements|public\.memberships|auth\.users)|beta_program|delete_own_account/i, f);
  for (const f of ['025_pipeline_feedback.sql', '026_signal_monitoring.sql', '027_outreach_intelligence.sql', '028_outreach_ai_generation.sql', '029_outreach_provenance_revalidation.sql', '030_signal_discovery.sql', '031_next_best_action.sql', '032_signal_legacy_geo.sql', '033_user_declared_evidence.sql', '035_self_outreach.sql', '036_outreach_evidence_revalidation.sql', '037_outreach_booking_meetings.sql', '039_discovery_bodacc_sales_provider.sql', '040_morning_digest.sql', '041_icp_import.sql', '042_demo_shares.sql', '043_dedicated_tracking.sql', '044_notification_state.sql', '045_public_events.sql', '046_prospect_lists.sql', '048_retention.sql', '048_retention.sql', '049_lead_base.sql', '050_prospect_siren.sql', '051_bodacc_sale_signal.sql', '052_partner_program.sql', '053_partner_applications_retention.sql', '054_bodacc_sale_rule_counts.sql', '055_public_event_reclassification.sql', '056_admin_cockpit.sql', '057_pwa_push.sql', '058_bodacc_sale_sellers.sql', '059_admin_clients.sql', '060_admin_pipeline.sql', '061_creation_figures.sql']) assert.doesNotMatch((await readFile(new URL(`../db/migrations/${f}`, import.meta.url), 'utf8')).split('\n').filter(l => !l.trim().startsWith('--')).join('\n'), /(insert into|update|delete from) (public\.account_entitlements|public\.memberships|auth\.users)|beta_program|delete_own_account/i, f);
  for (const f of ['025_pipeline_feedback.sql', '026_signal_monitoring.sql', '027_outreach_intelligence.sql', '028_outreach_ai_generation.sql', '029_outreach_provenance_revalidation.sql', '030_signal_discovery.sql', '031_next_best_action.sql', '032_signal_legacy_geo.sql', '033_user_declared_evidence.sql', '035_self_outreach.sql', '036_outreach_evidence_revalidation.sql', '037_outreach_booking_meetings.sql', '039_discovery_bodacc_sales_provider.sql', '040_morning_digest.sql', '041_icp_import.sql', '042_demo_shares.sql', '043_dedicated_tracking.sql', '044_notification_state.sql', '045_public_events.sql', '047_rate_limits.sql', '047_rate_limits.sql', '048_retention.sql', '049_lead_base.sql', '050_prospect_siren.sql', '051_bodacc_sale_signal.sql', '052_partner_program.sql', '053_partner_applications_retention.sql', '054_bodacc_sale_rule_counts.sql', '055_public_event_reclassification.sql', '056_admin_cockpit.sql', '057_pwa_push.sql', '058_bodacc_sale_sellers.sql', '059_admin_clients.sql', '060_admin_pipeline.sql', '061_creation_figures.sql']) assert.doesNotMatch((await readFile(new URL(`../db/migrations/${f}`, import.meta.url), 'utf8')).split('\n').filter(l => !l.trim().startsWith('--')).join('\n'), /(insert into|update|delete from) (public\.account_entitlements|public\.memberships|auth\.users)|beta_program|delete_own_account/i, f);
  for (const f of ['025_pipeline_feedback.sql', '026_signal_monitoring.sql', '027_outreach_intelligence.sql', '028_outreach_ai_generation.sql', '029_outreach_provenance_revalidation.sql', '030_signal_discovery.sql', '031_next_best_action.sql', '032_signal_legacy_geo.sql', '033_user_declared_evidence.sql', '035_self_outreach.sql', '036_outreach_evidence_revalidation.sql', '037_outreach_booking_meetings.sql', '039_discovery_bodacc_sales_provider.sql', '040_morning_digest.sql', '041_icp_import.sql', '042_demo_shares.sql', '043_dedicated_tracking.sql', '044_notification_state.sql', '045_public_events.sql', '048_retention.sql', '048_retention.sql', '048_retention.sql', '049_lead_base.sql', '050_prospect_siren.sql', '051_bodacc_sale_signal.sql', '052_partner_program.sql', '053_partner_applications_retention.sql', '054_bodacc_sale_rule_counts.sql', '055_public_event_reclassification.sql', '056_admin_cockpit.sql', '057_pwa_push.sql', '058_bodacc_sale_sellers.sql', '059_admin_clients.sql', '060_admin_pipeline.sql', '061_creation_figures.sql']) assert.doesNotMatch((await readFile(new URL(`../db/migrations/${f}`, import.meta.url), 'utf8')).split('\n').filter(l => !l.trim().startsWith('--')).join('\n'), /(insert into|update|delete from) (public\.account_entitlements|public\.memberships|auth\.users)|beta_program|delete_own_account/i, f);
  assert.doesNotMatch((await readFile(new URL('../db/migrations/019_discovery_registry_provider.sql', import.meta.url), 'utf8')).split('\n').filter(l => !l.startsWith('--')).join('\n'), /account_entitlements|beta_program|delete_own_account|memberships/i);
  // 022 (Pro team) adds and removes TEAM memberships only (role 'member'): it never writes entitlements or the beta
  // capacity, never changes delete_own_account, and joining a team creates no entitlement (no free-trial seat).
  const m022 = (await readFile(new URL('../db/migrations/022_team_pro.sql', import.meta.url), 'utf8')).split('\n').filter(l => !l.startsWith('--')).join('\n');
  assert.doesNotMatch(m022, /(insert into|update|delete from) public\.account_entitlements|beta_program|delete_own_account/i);
  for (const w of m022.match(/(insert into|delete from) public\.memberships[^;]*/gi) ?? []) assert.match(w, /'member'|role='member'/, w);
  // 021 (failed run not billed) never touches accounts, capacity or memberships.
  assert.doesNotMatch((await readFile(new URL('../db/migrations/021_discovery_failed_run_not_billed.sql', import.meta.url), 'utf8')).split('\n').filter(l => !l.startsWith('--')).join('\n'), /account_entitlements|beta_program|delete_own_account|memberships/i);
  // 020 reads the seat count through beta_seats_used() (same REVOKED rule) and never writes accounts or capacity.
  const m020 = (await readFile(new URL('../db/migrations/020_public_trial_availability.sql', import.meta.url), 'utf8')).split('\n').filter(l => !l.startsWith('--')).join('\n');
  assert.match(m020, /prospectos_private\.beta_seats_used\(\)/);
  assert.doesNotMatch(m020, /insert |update |delete |alter |delete_own_account|memberships/i);
  for (const f of migrations) await db.exec(await readFile(new URL(`../db/migrations/${f}`, import.meta.url), 'utf8'));
  await sql('update prospectos_private.beta_program set capacity=3');

  const [a, b, c, d, e] = [U(1), U(2), U(3), U(4), U(5)];
  for (const [id, k] of [[a, 'a'], [b, 'b'], [c, 'c'], [d, 'd'], [e, 'e']]) await addUser(id, `${k}@test`);

  await check('ACTIVE_BETA_COUNTS: an activated trial takes a seat', async () => {
    assert.equal(await seats(), 0);
    await as(a, 'select public.activate_trial()');
    assert.deepEqual(await ent(a), { plan: 'BETA', status: 'ACTIVE' });
    assert.equal(await seats(), 1);
  });

  await check('CAPACITY_STILL_BINDS: real accounts fill the beta and the next one is refused', async () => {
    await as(b, 'select public.activate_trial()');
    await as(c, 'select public.activate_trial()');
    assert.equal(await seats(), 3);
    await refused(() => as(d, 'select public.activate_trial()'), /BETA_CAPACITY_REACHED/, 'a 4th trial with capacity 3');
    assert.equal(await ent(d), null);
  });

  // b has history: an organization (no project, so deletion is allowed) and its audit events.
  const orgB = (await as(b, `select public.create_organization('Org B') id`)).rows[0].id;
  const eventsBefore = (await sql('select count(*)::int n from public.events')).rows[0].n;

  await check('DELETION_FREES_SEAT_IMMEDIATELY: delete_own_account marks REVOKED and the seat is back', async () => {
    const r = (await as(b, 'select public.delete_own_account() r')).rows[0].r;
    assert.equal(r.memberships_removed, true);
    assert.deepEqual(await ent(b), { plan: 'BETA', status: 'REVOKED' }, 'row kept, marked REVOKED');
    assert.equal(await seats(), 2);
  });

  await check('DELETED_NOT_ACTIVE_TRIAL: a deleted account never gets a new or running trial back', async () => {
    const r = (await as(b, 'select public.activate_trial() r')).rows[0].r;
    assert.equal(r.status, 'REVOKED', 'activate_trial returns the closed row unchanged');
    assert.equal(await seats(), 2, 'no seat taken back');
  });

  await check('ACTIVATE_AFTER_RELEASE: the freed seat goes to the next real account', async () => {
    await as(d, 'select public.activate_trial()');
    assert.deepEqual(await ent(d), { plan: 'BETA', status: 'ACTIVE' });
    assert.equal(await seats(), 3);
    await refused(() => as(e, 'select public.activate_trial()'), /BETA_CAPACITY_REACHED/, 'a trial beyond capacity after the release');
  });

  await check('ADMIN_REGRANT_RECHECKS_CAPACITY: grant_beta_access cannot hand a seat back to a closed account over capacity', async () => {
    await sql(`update auth.users set email='b-again@test' where id=$1`, [b]);
    await refused(() => sql(`select public.grant_beta_access('b-again@test')`), /BETA_CAPACITY_REACHED/, 're-grant of a REVOKED row with no free seat');
    assert.deepEqual(await ent(b), { plan: 'BETA', status: 'REVOKED' });
  });

  await check('HISTORY_KEPT: events, organization and entitlement row of the deleted account are untouched', async () => {
    assert.equal((await sql('select count(*)::int n from public.events')).rows[0].n, eventsBefore);
    assert.equal((await sql('select count(*)::int n from public.organizations where id=$1', [orgB])).rows[0].n, 1);
    assert.equal((await sql('select count(*)::int n from public.account_entitlements where user_id=$1', [b])).rows[0].n, 1);
    assert.equal((await sql('select count(*)::int n from auth.users where id=$1', [b])).rows[0].n, 1);
  });

  await check('ANALYTICS: beta_used excludes the deleted account, which stays listed as REVOKED', async () => {
    await sql(`insert into auth.users(id,email) values ($1,'admin@test')`, [U(9)]);
    await sql(`insert into public.account_entitlements(user_id,plan,status,starts_at,expires_at) values ($1,'INTERNAL','ACTIVE',now(),now()+interval '100 years')`, [U(9)]);
    const r = (await as(U(9), 'select public.beta_analytics() r')).rows[0].r;
    assert.equal(r.beta_used, 3);
    assert.equal(r.capacity, 3);
    assert.equal(r.users.find(u => u.user_id === b)?.status, 'REVOKED');
  });

  await check('CROSS_TENANT: deletion only touches the caller; nobody reads another entitlement or the seat counter', async () => {
    assert.deepEqual(await ent(a), { plan: 'BETA', status: 'ACTIVE' });
    assert.equal((await as(a, 'select count(*)::int n from public.account_entitlements')).rows[0].n, 1, 'self row only (RLS)');
    assert.equal((await as(a, 'select count(*)::int n from public.account_entitlements where user_id=$1', [d])).rows[0].n, 0);
    await refused(() => as(a, 'select prospectos_private.beta_seats_used()'), /permission denied/, 'beta_seats_used from authenticated');
    await refused(() => as(undefined, 'select public.delete_own_account()'), /permission denied|Authentication required/, 'anon delete_own_account');
    await refused(() => as(a, `update public.account_entitlements set status='REVOKED' where user_id=$1`, [d]), /permission denied/, 'client write on entitlements');
  });

  await check('LEGACY_REPAIR: only server-anonymized, banned, membership-less accounts are revoked; a wrong count aborts', async () => {
    const legacy = U(10), decoyNotBanned = U(11), decoyMember = U(12);
    for (const id of [legacy, decoyNotBanned, decoyMember]) {
      await addUser(id, `deleted+${id}@deleted.invalid`);
      await sql(`insert into public.account_entitlements(user_id,plan,status,starts_at,expires_at) values ($1,'BETA','ACTIVE',now(),now()+interval '7 days')`, [id]);
    }
    await sql(`update auth.users set banned_until=now()+interval '100 years' where id in ($1,$2)`, [legacy, decoyMember]);
    await sql(`select public.create_organization('Kept') from (select set_config('request.jwt.claim.sub',$1,false)) s`, [decoyMember]);
    const repair = await readFile(new URL('../db/repairs/018_revoke_deleted_accounts_entitlements.sql', import.meta.url), 'utf8');
    const seatsBefore = await seats();
    await refused(() => db.exec(repair), /Repair aborted: 1 rows matched, 2 expected/, 'repair with a mismatching expected count');
    assert.equal((await ent(legacy)).status, 'ACTIVE', 'aborted repair changed nothing');
    await db.exec(repair.replace('expected_rows int := 2', 'expected_rows int := 1'));
    assert.equal((await ent(legacy)).status, 'REVOKED');
    assert.equal((await ent(decoyNotBanned)).status, 'ACTIVE', 'email pattern alone is never enough');
    assert.equal((await ent(decoyMember)).status, 'ACTIVE', 'an account with a membership is never touched');
    assert.equal(await seats(), seatsBefore - 1);
  });

  await check('PAID_UNTOUCHED: deleting a non-BETA account leaves its entitlement to its own lifecycle', async () => {
    const paid = U(13);
    await addUser(paid, 'paid@test');
    await sql(`insert into public.account_entitlements(user_id,plan,status,starts_at,expires_at) values ($1,'PAID','ACTIVE',now(),now()+interval '30 days')`, [paid]);
    const before = await seats();
    await as(paid, 'select public.delete_own_account()');
    assert.deepEqual(await ent(paid), { plan: 'PAID', status: 'ACTIVE' }, 'Stripe still ends it at period end');
    assert.equal(await seats(), before, 'a paid plan never held a beta seat');
  });

  await check('MIGRATION_IDEMPOTENT: re-applying 018 changes no row', async () => {
    const before = (await sql('select user_id,status from public.account_entitlements order by user_id')).rows;
    await db.exec(await readFile(new URL('../db/migrations/018_deleted_accounts_release_beta_capacity.sql', import.meta.url), 'utf8'));
    assert.deepEqual((await sql('select user_id,status from public.account_entitlements order by user_id')).rows, before);
  });
} catch (error) {
  results.push(['SETUP', 'FAIL', String(error?.message ?? error).split('\n')[0]]);
} finally {
  await db.close();
}
for (const [name, status, detail] of results) console.log(`${status} ${name}${detail ? ` — ${detail}` : ''}`);
const failed = results.filter(r => r[1] !== 'PASS').length;
console.log(`DELETED_BETA_CAPACITY_DB ${results.length - failed}/${results.length}`);
if (failed) process.exit(1);
