// Migration 062 — fin d'essai en lecture seule (owner decision, 5 Dec. 2026), on real PostgreSQL (PGlite) with the full chain.
// After the end of a trial without payment: the data stays readable, every direct write (insert / update / delete) of the
// business tables is refused, monitors pause, the morning recap stops; a payment or the administrator's 14-day
// reactivation reopens everything. The paths that must keep working: a demo copy right after sign-up, a team member on an
// active team plan, a payment after the end of the trial.
// WITHOUT_062=1 runs the checks without the migration: they must fail.
import { strict as assert } from 'node:assert';
import { readFile, readdir } from 'node:fs/promises';
import { createHash } from 'node:crypto';
import { PGlite } from '@electric-sql/pglite';

const db = new PGlite();
const sql = (t, p = []) => db.query(t, p);
async function as(user, text, params = []) {
  await sql('reset role');
  await sql("select set_config('request.jwt.claim.sub', $1, false)", [user ?? '']);
  await sql(`set role ${user === undefined ? 'anon' : 'authenticated'}`);
  try { return await sql(text, params); } finally { await sql('reset role'); }
}
async function service(text, params = []) {
  await sql('reset role');
  await sql("select set_config('request.jwt.claim.sub', '', false)");
  await sql('set role service_role');
  try { return await sql(text, params); } finally { await sql('reset role'); }
}
const results = [];
const check = async (n, f) => { try { await f(); results.push([n, 'PASS', '']); } catch (e) { results.push([n, 'FAIL', String(e?.message ?? e).split('\n')[0].slice(0, 300)]); } };
async function refused(op, pattern, what) {
  let msg = null; try { await op(); } catch (e) { msg = String(e.message); }
  if (msg === null) throw Error(`BYPASS: ${what}`);
  if (!pattern.test(msg)) throw Error(`refused for the wrong reason (${msg})`);
}
const hash = t => createHash('sha256').update(t).digest('hex');
const U = n => `00000000-0000-4000-8000-${String(n).padStart(12, '0')}`;
const n = async (q, p = []) => Number((await sql(q, p)).rows[0].n);

try {
  await db.exec(`create role anon nologin;create role authenticated nologin;create role service_role nologin bypassrls;create schema auth;
    create table auth.users(id uuid primary key,email text,email_confirmed_at timestamptz,raw_user_meta_data jsonb not null default '{}'::jsonb);
    create function auth.uid() returns uuid language sql stable as $$ select nullif(current_setting('request.jwt.claim.sub',true),'')::uuid $$;
    grant usage on schema auth,public to anon,authenticated,service_role;grant execute on function auth.uid() to anon,authenticated,service_role;`);
  await db.exec(await readFile(new URL('../db/schema.sql', import.meta.url), 'utf8'));
  const files = (await readdir(new URL('../db/migrations/', import.meta.url))).filter(f => f.endsWith('.sql')).sort()
    .filter(f => !(process.env.WITHOUT_062 && f.startsWith('062_')));
  assert.ok(process.env.WITHOUT_062 || files.includes('062_trial_end_read_only.sql'), 'migration 062 present');
  for (const f of files) await db.exec(await readFile(new URL(`../db/migrations/${f}`, import.meta.url), 'utf8'));
  await db.exec(`alter table auth.users add column if not exists last_sign_in_at timestamptz;alter table auth.users add column if not exists created_at timestamptz not null default now();`);
  await sql('grant usage on schema prospectos_private to service_role');

  // K administrator; X trial over; A trial running; N no entitlement row; P paid then over; Z revoked; M new user (demo copy).
  const K = U(0xad), X = U(1), A = U(2), N = U(3), P = U(4), Z = U(5), M = U(6);
  for (const [u, e] of [[K, 'admin@prospectos.test'], [X, 'fini@exemple.test'], [A, 'actif@exemple.test'], [N, 'sans@exemple.test'], [P, 'payant@exemple.test'], [Z, 'revoque@exemple.test'], [M, 'nouveau@exemple.test']])
    await sql(`insert into auth.users(id,email,email_confirmed_at,last_sign_in_at) values($1,$2,now(),now())`, [u, e]);
  const ent = (u, plan, status, ends) => sql(`insert into public.account_entitlements(user_id,plan,status,starts_at,expires_at,updated_at) values($1,$2,$3,now()-interval '40 days',${ends},now())
    on conflict(user_id) do update set plan=excluded.plan,status=excluded.status,starts_at=excluded.starts_at,expires_at=excluded.expires_at,updated_at=now()`, [u, plan, status]);
  await ent(K, 'INTERNAL', 'ACTIVE', "now()-interval '1 day'"); // INTERNAL never ends, whatever its stored date
  const org = async u => (await as(u, `select public.create_organization('Org') id`)).rows[0].id;
  const orgs = {};
  for (const u of [X, A, N, P, Z, K]) orgs[u] = await org(u);
  // Data created while every account could still write.
  for (const u of [X, A, N, P, Z, K]) await ent(u === K ? K : u, u === K ? 'INTERNAL' : 'BETA', 'ACTIVE', "now()+interval '5 days'");
  const proj = {}, pros = {};
  for (const u of [X, A, N, P, Z, K]) {
    proj[u] = (await as(u, `insert into public.projects(organization_id,name) values($1,'Projet') returning id`, [orgs[u]])).rows[0].id;
    pros[u] = (await as(u, `insert into public.prospects(organization_id,project_id,name,website) values($1,$2,'ACME','https://acme.example') returning id`, [orgs[u], proj[u]])).rows[0].id;
    await as(u, `insert into public.channels(prospect_id,organization_id,kind,value,source_url) values($1,$2,'form','https://acme.example/contact','https://acme.example/contact')`, [pros[u], orgs[u]]);
  }
  await sql(`delete from public.account_entitlements where user_id=$1`, [N]);
  await ent(X, 'BETA', 'ACTIVE', "now()-interval '2 days'");
  await ent(P, 'PAID', 'ACTIVE', "now()-interval '1 day'");
  await ent(Z, 'BETA', 'REVOKED', "now()+interval '5 days'");
  await ent(A, 'BETA', 'ACTIVE', "now()+interval '5 days'");

  const writes = u => [
    () => as(u, `insert into public.projects(organization_id,name) values($1,'Nouveau')`, [orgs[u]]),
    () => as(u, `insert into public.prospects(organization_id,project_id,name,website) values($1,$2,'BETA SAS','https://beta.example')`, [orgs[u], proj[u]]),
    () => as(u, `insert into public.channels(prospect_id,organization_id,kind,value,source_url) values($1,$2,'form','https://acme.example/b','https://acme.example/b')`, [pros[u], orgs[u]]),
  ];

  await check('READ_ONLY: a trial over keeps reading its projects, prospects and channels', async () => {
    for (const t of ['projects', 'prospects', 'channels']) assert.equal(Number((await as(X, `select count(*) n from public.${t}`)).rows[0].n), 1, t);
  });
  await check('NO_WRITE: a trial over, a paid plan over and a revoked trial cannot insert, update or delete', async () => {
    for (const u of [X, P, Z]) {
      for (const w of writes(u)) await refused(w, /row-level security/i, `an insert by ${u}`);
      for (const [t, id] of [['projects', proj[u]], ['prospects', pros[u]]]) {
        await as(u, `update public.${t} set name='Changé' where id=$1`, [id]);
        assert.equal((await sql(`select name from public.${t} where id=$1`, [id])).rows[0].name, t === 'projects' ? 'Projet' : 'ACME', `${t} unchanged for ${u}`);
      }
      await as(u, `delete from public.channels`); await as(u, `delete from public.prospects`);
      assert.equal(await n(`select count(*) n from public.prospects where organization_id=$1`, [orgs[u]]), 1, 'the data is kept');
      assert.equal(await n(`select count(*) n from public.channels where organization_id=$1`, [orgs[u]]), 1, 'the data is kept');
    }
  });
  await check('OPEN: a running trial, an administrator (INTERNAL never ends) and an account without any row (server fail-closed) still write', async () => {
    for (const u of [A, K, N]) for (const w of writes(u)) await w();
    await as(A, `update public.prospects set status='À contacter' where id=$1`, [pros[A]]);
    assert.equal((await sql(`select status from public.prospects where id=$1`, [pros[A]])).rows[0].status, 'À contacter');
  });
  await check('DISCOVERY_RUNS: the user-writable update of a search follows the same rule', async () => {
    const run = U(0x5e);
    await sql(`insert into public.discovery_runs(id,organization_id,project_id,query,location,provider,status) values ($1,$2,$3,'restaurants','Toulouse','fixture','completed')`, [run, orgs[X], proj[X]]);
    await as(X, `update public.discovery_runs set query='autre' where id=$1`, [run]);
    assert.equal((await sql(`select query from public.discovery_runs where id=$1`, [run])).rows[0].query, 'restaurants');
    const runA = U(0x5f);
    await sql(`insert into public.discovery_runs(id,organization_id,project_id,query,location,provider,status) values ($1,$2,$3,'restaurants','Toulouse','fixture','completed')`, [runA, orgs[A], proj[A]]);
    await as(A, `update public.discovery_runs set query='autre' where id=$1`, [runA]);
    assert.equal((await sql(`select query from public.discovery_runs where id=$1`, [runA])).rows[0].query, 'autre', 'a running trial still updates');
  });
  await check('POLICIES: the 19 write policies carry the access rule; the read policies are unchanged', async () => {
    const r = (await sql(`select tablename,policyname,cmd,coalesce(with_check,qual) e from pg_policies where schemaname='public'
      and tablename in ('projects','icps','prospects','evidence','channels','outreach','discovery_runs') and cmd in ('INSERT','UPDATE','DELETE')`)).rows;
    assert.equal(r.length, 19);
    // Owner decision (28 Dec. 2026, migration 102): a paid watch opens the daily work only. These eight keep 062's own rule (the trial or a
    // plan) under the name plan_access_open(); the eleven others also open for a paid watch. None is left without a rule.
    const plan = ['discovery_runs.UPDATE', 'icps.DELETE', 'icps.INSERT', 'icps.UPDATE', 'projects.DELETE', 'projects.INSERT', 'projects.UPDATE', 'prospects.INSERT'];
    for (const p of r) assert.match(p.e, /(write|plan)_access_open\(\)/, `${p.tablename}.${p.policyname}`);
    assert.deepEqual(r.filter(p => /plan_access_open/.test(p.e)).map(p => `${p.tablename}.${p.cmd}`).sort(), plan);
    assert.equal(r.filter(p => /write_access_open/.test(p.e)).length, 11);
    const reads = (await sql(`select coalesce(qual,'') e from pg_policies where schemaname='public' and tablename in ('projects','prospects','channels') and cmd='SELECT'`)).rows;
    for (const p of reads) assert.doesNotMatch(p.e, /(write|plan)_access_open/);
  });
  await check('DEMO_COPY: a demo shared link is copied right after sign-up (security definer, not subject to the policies)', async () => {
    await ent(M, 'BETA', 'ACTIVE', "now()+interval '7 days'");
    await as(A, `select public.create_demo_share($1,$2,null)`, [proj[A], hash('jeton-demo-062')]);
    const r = (await as(M, `select public.claim_demo_share($1) r`, [hash('jeton-demo-062')])).rows[0].r;
    assert.equal(r.copied, true); assert.ok(r.prospects >= 1);
  });
  await check('PAYMENT_AFTER_END: Stripe state applied after the end reopens every write', async () => {
    await service(`select public.link_stripe_customer($1,'cus_x062')`, [X]);
    await service(`select public.apply_stripe_subscription_state('evt_x062','invoice.paid','cus_x062','sub_x062','price_beta49','PAID','active',now(),now()+interval '30 days',false,true)`);
    for (const w of writes(X)) await w();
    await ent(X, 'BETA', 'ACTIVE', "now()-interval '2 days'"); // back to a trial over for the next checks
  });
  await check('MONITORING: an ended access is paused (expired) at the next claim and resumes once open again', async () => {
    for (const u of [X, A]) await sql(`insert into public.monitored_prospects(prospect_id,organization_id,project_id,created_by,frequency_days,next_run_at) values($1,$2,$3,$4,7,now()+interval '1 day')`, [pros[u], orgs[u], proj[u], u]);
    await service('select * from public.claim_signal_monitors(10)');
    assert.equal((await sql(`select paused_reason from public.monitored_prospects where prospect_id=$1`, [pros[X]])).rows[0].paused_reason, 'expired');
    assert.equal((await sql(`select paused_reason from public.monitored_prospects where prospect_id=$1`, [pros[A]])).rows[0].paused_reason, null);
    await ent(X, 'BETA', 'ACTIVE', "now()+interval '14 days'");
    await service('select * from public.claim_signal_monitors(10)');
    assert.equal((await sql(`select paused_reason from public.monitored_prospects where prospect_id=$1`, [pros[X]])).rows[0].paused_reason, null);
    await ent(X, 'BETA', 'ACTIVE', "now()-interval '2 days'");
  });
  await check('MORNING_RECAP: an ended access is never claimed; a running one is', async () => {
    for (const u of [X, A]) await as(u, 'select public.set_morning_digest(true)');
    const claimed = (await service(`select user_id from public.claim_morning_digests(50, now()-interval '1 hour')`)).rows.map(r => r.user_id);
    assert.ok(claimed.includes(A)); assert.ok(!claimed.includes(X));
  });
  await check('REACTIVATION: administrator only; 14 days by default; an event in the feed; then the account writes again', async () => {
    await refused(() => as(A, `select public.admin_reactivate_trial($1)`, [orgs[X]]), /Admin access required/, 'a client reactivating');
    await refused(() => as(undefined, `select public.admin_reactivate_trial($1)`, [orgs[X]]), /permission denied/, 'an anonymous call');
    const r = (await as(K, `select public.admin_reactivate_trial($1) r`, [orgs[X]])).rows[0].r;
    assert.equal(r.extended, false);
    const e = (await sql(`select status,expires_at,starts_at from public.account_entitlements where user_id=$1`, [X])).rows[0];
    assert.equal(e.status, 'ACTIVE');
    const days = (new Date(e.expires_at) - Date.now()) / 86400000; assert.ok(days > 13.9 && days <= 14.01, String(days));
    assert.ok(Date.now() - new Date(e.starts_at) < 60000, 'a new trial period starts now');
    assert.equal(await n(`select count(*) n from public.admin_events where kind='TRIAL_REACTIVATED' and organization_id=$1 and (detail->>'days')::int=14`, [orgs[X]]), 1);
    assert.equal(await n(`select count(*) n from prospectos_private.admin_push_queue q join public.admin_events a on a.id=q.event_id where a.kind='TRIAL_REACTIVATED'`), 0, 'nothing pushed');
    for (const w of writes(X)) await w();
  });
  await check('REACTIVATION_LIMITS: never a paid plan, never a revoked trial, 1..30 days; a running trial is only extended', async () => {
    await refused(() => as(K, `select public.admin_reactivate_trial($1)`, [orgs[P]]), /trial_reactivation_not_trial/, 'reactivating a paid plan');
    await refused(() => as(K, `select public.admin_reactivate_trial($1)`, [orgs[Z]]), /trial_reactivation_revoked/, 'bringing back a revoked trial');
    await refused(() => as(K, `select public.admin_reactivate_trial($1,0)`, [orgs[A]]), /trial_reactivation_days/, '0 day');
    await refused(() => as(K, `select public.admin_reactivate_trial($1,31)`, [orgs[A]]), /trial_reactivation_days/, '31 days');
    await refused(() => as(K, `select public.admin_reactivate_trial($1)`, [U(0x999)]), /admin_client_not_found/, 'an unknown organization');
    const before = (await sql(`select expires_at,starts_at from public.account_entitlements where user_id=$1`, [A])).rows[0];
    const r = (await as(K, `select public.admin_reactivate_trial($1,3) r`, [orgs[A]])).rows[0].r;
    assert.equal(r.extended, true);
    const after = (await sql(`select expires_at,starts_at from public.account_entitlements where user_id=$1`, [A])).rows[0];
    assert.equal(+new Date(after.expires_at), +new Date(before.expires_at), 'never shortened');
    assert.equal(+new Date(after.starts_at), +new Date(before.starts_at));
    assert.equal((await sql(`select plan from public.account_entitlements where user_id=$1`, [P])).rows[0].plan, 'PAID', 'the paid plan is untouched');
  });
  await check('HELPERS: access_open_for is server-only; write_access_open is callable by a signed-in account and answers for itself only', async () => {
    await refused(() => as(A, `select prospectos_private.access_open_for($1)`, [X]), /permission denied/, 'reading another account’s access');
    assert.equal((await as(Z, 'select prospectos_private.write_access_open() r')).rows[0].r, false);
    assert.equal((await as(N, 'select prospectos_private.write_access_open() r')).rows[0].r, true);
  });
} catch (e) {
  results.push(['SETUP', 'FAIL', String(e?.message ?? e).split('\n')[0].slice(0, 300)]);
}
for (const [name, status, detail] of results) console.log(`${status} ${name}${detail ? ` — ${detail}` : ''}`);
if (results.some(r => r[1] === 'FAIL')) process.exitCode = 1;
