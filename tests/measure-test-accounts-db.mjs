// Migration 071 — étape 1 (mesure), owner decision of 6 Dec. 2026, on real PostgreSQL (PGlite) with the full chain:
// the « compte de test » marker (administrator only, noted in the append-only admin notes), the cockpit's 48-hour indicator
// (counts only; test accounts and the administrator's own accounts never counted; an account created before the measure
// started is « not measured », one younger than 48 hours « in progress »), and beta_analytics leaving test accounts out.
// WITHOUT_071=1 runs the checks without the migration: they must fail.
import { strict as assert } from 'node:assert';
import { readFile, readdir } from 'node:fs/promises';
import { PGlite } from '@electric-sql/pglite';

const db = new PGlite();
const sql = (t, p = []) => db.query(t, p);
async function as(user, text, params = []) {
  await sql('reset role');
  await sql("select set_config('request.jwt.claim.sub', $1, false)", [user ?? '']);
  await sql(`set role ${user === undefined ? 'anon' : 'authenticated'}`);
  try { return await sql(text, params); } finally { await sql('reset role'); }
}
const results = [];
const check = async (n, f) => { try { await f(); results.push([n, 'PASS', '']); } catch (e) { results.push([n, 'FAIL', String(e?.message ?? e).split('\n')[0].slice(0, 300)]); } };
async function refused(op, pattern, what) {
  let msg = null; try { await op(); } catch (e) { msg = String(e.message); }
  if (msg === null) throw Error(`BYPASS: ${what}`);
  if (!pattern.test(msg)) throw Error(`refused for the wrong reason (${msg})`);
}
const U = n => `00000000-0000-4000-8000-${String(n).padStart(12, '0')}`;
const one = async (q, p = []) => (await sql(q, p)).rows[0];
const activation = async days => (await as(ADM, 'select public.admin_activation($1) r', [days])).rows[0].r;
const ADM = U(9);

try {
  await db.exec(`create role anon nologin;create role authenticated nologin;create role service_role nologin bypassrls;create schema auth;
    create table auth.users(id uuid primary key,email text,email_confirmed_at timestamptz,raw_user_meta_data jsonb not null default '{}'::jsonb);
    create function auth.uid() returns uuid language sql stable as $$ select nullif(current_setting('request.jwt.claim.sub',true),'')::uuid $$;
    grant usage on schema auth,public to anon,authenticated,service_role;grant execute on function auth.uid() to anon,authenticated,service_role;`);
  await db.exec(await readFile(new URL('../db/schema.sql', import.meta.url), 'utf8'));
  const files = (await readdir(new URL('../db/migrations/', import.meta.url))).filter(f => f.endsWith('.sql')).sort()
    .filter(f => !(process.env.WITHOUT_071 && f.startsWith('071_')));
  for (const f of files) await db.exec(await readFile(new URL(`../db/migrations/${f}`, import.meta.url), 'utf8'));
  await db.exec(`alter table auth.users add column if not exists last_sign_in_at timestamptz;alter table auth.users add column if not exists created_at timestamptz not null default now();`);

  // Users 1..7 (BETA) and the administrator (INTERNAL), one organization each.
  const users = [1, 2, 3, 4, 5, 6, 7, 9].map(U);
  for (const u of users) {
    await sql(`insert into auth.users(id,email,email_confirmed_at,last_sign_in_at) values($1,$2,now(),now())`, [u, `${u.slice(-2)}@exemple.test`]);
    await sql(`insert into public.account_entitlements(user_id,plan,status,starts_at,expires_at,updated_at) values($1,$2,'ACTIVE',now()-interval '1 day',now()+interval '30 days',now())`, [u, u === ADM ? 'INTERNAL' : 'BETA']);
  }
  const org = {};
  for (const u of users) org[u] = (await as(u, `select public.create_organization('Org') id`)).rows[0].id;
  const [X, A, B, C, E, F, G] = [1, 2, 3, 4, 5, 6, 7].map(n => org[U(n)]);
  const D = org[ADM];
  const born = (o, ago) => sql(`update public.organizations set created_at=now()-$2::interval where id=$1`, [o, ago]);
  const ev = (o, kind, at) => sql(`insert into public.events(organization_id,prospect_id,actor_id,kind,payload) values($1,null,null,$2,'{"schema":1}'::jsonb)`, [o, kind])
    .then(() => sql(`alter table public.events disable trigger user`)).then(() => sql(`update public.events set created_at=$2::timestamptz where id=(select id from public.events where organization_id=$1 order by created_at desc limit 1)`, [o, at]))
    .then(() => sql(`alter table public.events enable trigger user`));
  const at = async (o, plus) => (await one(`select (created_at+$2::interval)::text t from public.organizations where id=$1`, [o, plus])).t;
  // X: the measure starts (its first record opened and first list shown, 10 days ago); X itself was created 60 days ago.
  await born(X, '60 days'); await ev(X, 'product.prospect_opened', (await one(`select (now()-interval '10 days')::text t`)).t); await ev(X, 'product.list_viewed', (await one(`select (now()-interval '10 days')::text t`)).t);
  // A: record and list within 47 h → counted. B: record at 49 h, no list → eligible, not opened. C: opened at 1 h but a test account.
  // D: the administrator's own organization. E: created an hour ago → in progress. F: created 20 days ago, before the measure → not measured.
  // G: created 5 days ago, nothing opened.
  for (const o of [A, B, C, D, G]) await born(o, '5 days');
  await born(E, '1 hour'); await born(F, '20 days');
  await ev(A, 'product.prospect_opened', await at(A, '47 hours')); await ev(A, 'product.list_viewed', await at(A, '47 hours'));
  await ev(B, 'product.prospect_opened', await at(B, '49 hours'));
  await ev(C, 'product.prospect_opened', await at(C, '1 hour')); await ev(D, 'product.prospect_opened', await at(D, '1 hour'));

  await check('ACCESS: only the administrator marks accounts or reads the indicator; the marker table is never readable', async () => {
    const user = U(2);
    await refused(() => as(user, 'select public.admin_set_test_account($1,true)', [C]), /Admin access required/, 'a member marked an account');
    await refused(() => as(user, 'select public.admin_activation(30)'), /Admin access required/, 'a member read the indicator');
    await refused(() => as(user, 'select public.admin_test_accounts()'), /Admin access required/, 'a member listed test accounts');
    await refused(() => as(undefined, 'select public.admin_activation(30)'), /permission denied/, 'anon read the indicator');
    await refused(() => as(user, 'select * from prospectos_private.test_accounts'), /permission denied/, 'a member read the marker table');
    await refused(() => as(user, `insert into prospectos_private.test_accounts(organization_id) values('${A}')`), /permission denied/, 'a member wrote the marker');
  });

  await check('MARK: the administrator marks and unmarks; each real change leaves one admin note, a repeat none', async () => {
    let r = (await as(ADM, 'select public.admin_set_test_account($1,true) r', [C])).rows[0].r;
    assert.deepEqual([r.test_account, r.changed], [true, true]);
    r = (await as(ADM, 'select public.admin_set_test_account($1,true) r', [C])).rows[0].r;
    assert.equal(r.changed, false);
    await as(ADM, 'select public.admin_set_test_account($1,true)', [B]); await as(ADM, 'select public.admin_set_test_account($1,false)', [B]);
    const notes = (await sql(`select organization_id,body from public.admin_notes order by id`)).rows;
    assert.deepEqual(notes.map(n => [n.organization_id, n.body.split(' :')[0]]),
      [[C, 'Marqué comme compte de test'], [B, 'Marqué comme compte de test'], [B, 'Retiré des comptes de test']]);
    const list = (await as(ADM, 'select public.admin_test_accounts() r')).rows[0].r;
    assert.deepEqual(list.map(x => x.organization_id), [C]);
    assert.deepEqual(Object.keys(list[0]).sort(), ['marked_at', 'organization_id']);
    await refused(() => as(ADM, 'select public.admin_set_test_account($1,true)', [U(99)]), /admin_client_not_found/, 'an unknown organization was marked');
  });

  await check('INDICATOR: 48 h exactly; test and administrator accounts excluded; not measured and in progress apart', async () => {
    const r = await activation(30);
    assert.equal(r.created, 7, 'A, B, C, D, E, F, G (X is 60 days old)');
    assert.equal(r.excluded, 2, 'C (test) and D (administrator)');
    assert.equal(r.not_measured, 1, 'F, created before the first record opened');
    assert.equal(r.in_progress, 1, 'E, younger than 48 hours');
    assert.equal(r.eligible, 3, 'A, B, G');
    assert.equal(r.opened_48h, 1, 'A only: B opened at 49 h');
    assert.equal(r.list_eligible, 3); assert.equal(r.listed_48h, 1);
    const w = await activation(7);
    assert.equal(w.created, 6, 'F (20 days) is outside 7 days');
    await refused(() => activation(5), /admin_query_invalid/, 'a period other than 7, 30 or 90 days');
  });

  await check('NO PERSONAL DATA: the indicator is counts and the start dates, nothing else', async () => {
    const r = await activation(90);
    // Owner decision (2026-12-07, migration 077): the targets tile adds three counts and its start date — still counts only.
    assert.deepEqual(Object.keys(r).sort(), ['created', 'days', 'eligible', 'excluded', 'in_progress', 'list_eligible', 'list_measure_from', 'listed_48h', 'measure_from', 'not_measured', 'opened_48h',
      'target_measure_from', 'targets_confirmed', 'targets_proposed', 'targets_proposed_not_confirmed'].sort());
    for (const [k, v] of Object.entries(r)) if (!k.endsWith('measure_from')) assert.equal(typeof v, 'number', k);
    assert.doesNotMatch(JSON.stringify(r), /[0-9a-f]{8}-[0-9a-f]{4}-|@/);
  });

  await check('UNMARKED AGAIN: an account taken out of the test accounts is counted again', async () => {
    await as(ADM, 'select public.admin_set_test_account($1,false)', [C]);
    const r = await activation(30);
    assert.deepEqual([r.excluded, r.eligible, r.opened_48h], [1, 4, 2]);
    await as(ADM, 'select public.admin_set_test_account($1,true)', [C]);
  });

  await check('BETA ANALYTICS: a test account is left out of the administrator statistics, like the INTERNAL ones', async () => {
    const ids = async () => (await as(ADM, 'select public.beta_analytics() r')).rows[0].r.users.map(u => u.organization_id);
    let list = await ids();
    assert.ok(!list.includes(C), 'the test account');
    assert.ok(!list.includes(D), 'the administrator');
    assert.ok(list.includes(A) && list.includes(B));
    await as(ADM, 'select public.admin_set_test_account($1,false)', [C]);
    list = await ids(); assert.ok(list.includes(C), 'counted again once unmarked');
  });
} catch (e) {
  results.push(['SETUP', 'FAIL', String(e?.message ?? e).split('\n')[0].slice(0, 300)]);
}

for (const [n, s, d] of results) console.log(`${s} ${n}${d ? ' — ' + d : ''}`);
const failed = results.filter(r => r[1] !== 'PASS');
if (process.env.WITHOUT_071) {
  if (failed.length < results.length) { console.log(`WITHOUT_071: ${results.length - failed.length} check(s) pass without the migration`); process.exit(1); }
  console.log(`WITHOUT_071: ${failed.length} check(s) fail as expected`);
  process.exit(0);
}
if (failed.length) process.exit(1);
console.log(`${results.length} checks passed`);
