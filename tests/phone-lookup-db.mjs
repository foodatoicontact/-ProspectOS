// Migration 064 — téléphone de l'entreprise (PR B2, owner decisions of 5 Dec. 2026), on real PostgreSQL (PGlite) with the
// full chain. Only a number SHOWN is counted; the limit is decided by the database from the plan (20 a day on a trial or
// once access has ended, 100 for an active paid plan or INTERNAL; a team member counts with the owner's plan); nobody reads
// or writes another account's counter; the Google tables and the platform-wide ceiling are server only; no number column.
// WITHOUT_064=1 runs the checks without the migration: they must fail.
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
const U = n => `00000000-0000-4000-8000-${String(n).padStart(12, '0')}`;
const consume = async u => (await as(u, 'select public.phone_quota_consume() r')).rows[0].r;
const status = async u => (await as(u, 'select public.phone_quota_status() r')).rows[0].r;

try {
  await db.exec(`create role anon nologin;create role authenticated nologin;create role service_role nologin bypassrls;create schema auth;
    create table auth.users(id uuid primary key,email text,email_confirmed_at timestamptz,raw_user_meta_data jsonb not null default '{}'::jsonb);
    create function auth.uid() returns uuid language sql stable as $$ select nullif(current_setting('request.jwt.claim.sub',true),'')::uuid $$;
    grant usage on schema auth,public to anon,authenticated,service_role;grant execute on function auth.uid() to anon,authenticated,service_role;`);
  await db.exec(await readFile(new URL('../db/schema.sql', import.meta.url), 'utf8'));
  const files = (await readdir(new URL('../db/migrations/', import.meta.url))).filter(f => f.endsWith('.sql')).sort()
    .filter(f => !(process.env.WITHOUT_064 && f.startsWith('064_')));
  assert.ok(process.env.WITHOUT_064 || files.includes('064_phone_lookup.sql'), 'migration 064 present');
  for (const f of files) await db.exec(await readFile(new URL(`../db/migrations/${f}`, import.meta.url), 'utf8'));
  await db.exec(`alter table auth.users add column if not exists last_sign_in_at timestamptz;alter table auth.users add column if not exists created_at timestamptz not null default now();`);

  // T: trial; P: paid (PRO); E: trial ended; I: internal.
  const T = U(1), P = U(2), E = U(3), I = U(4);
  const plans = [[T, 'BETA', "now()+interval '10 days'"], [P, 'PRO', "now()+interval '30 days'"], [E, 'BETA', "now()-interval '1 day'"], [I, 'INTERNAL', "now()-interval '1 day'"]];
  for (const [u, plan, exp] of plans) {
    await sql(`insert into auth.users(id,email,email_confirmed_at,last_sign_in_at) values($1,$2,now(),now())`, [u, `${plan.toLowerCase()}${u.slice(-1)}@exemple.test`]);
    await sql(`insert into public.account_entitlements(user_id,plan,status,starts_at,expires_at,updated_at) values($1,$2,'ACTIVE',now()-interval '40 days',${exp},now())`, [u, plan]);
  }

  await check('a trial shows 20 numbers a day, then is refused (atomically counted, nothing else)', async () => {
    assert.deepEqual(await status(T), { limit: 20, used: 0 });
    for (let i = 1; i <= 20; i++) { const r = await consume(T); assert.equal(r.allowed, true); assert.equal(r.used, i); }
    const over = await consume(T); assert.equal(over.allowed, false); assert.equal(over.used, 20);
    assert.deepEqual(await status(T), { limit: 20, used: 20 });
  });
  await check('an active paid plan and INTERNAL: 100; an ended trial keeps the trial limit (20)', async () => {
    assert.equal((await status(P)).limit, 100); assert.equal((await status(I)).limit, 100); assert.equal((await status(E)).limit, 20);
    for (let i = 0; i < 21; i++) await consume(P);
    assert.deepEqual(await status(P), { limit: 100, used: 21 });
  });
  await check('one account never sees nor spends another one\'s counter; anonymous refused', async () => {
    assert.equal((await status(E)).used, 0);
    await refused(() => as(undefined, 'select public.phone_quota_consume()'), /permission denied|Not authenticated/i, 'anonymous consume');
    await refused(() => as(T, 'select * from public.phone_quota_daily'), /permission denied/i, 'direct read of the counters');
    await refused(() => as(T, `update public.phone_quota_daily set shown=0`), /permission denied/i, 'reset of one\'s own counter');
  });
  await check('the counter holds a count only: no number, no prospect, no company', async () => {
    const cols = (await sql(`select column_name from information_schema.columns where table_schema='public' and table_name='phone_quota_daily' order by ordinal_position`)).rows.map(r => r.column_name);
    assert.deepEqual(cols, ['subject', 'day', 'shown']);
    const placeCols = (await sql(`select column_name from information_schema.columns where table_schema='public' and table_name='company_places' order by ordinal_position`)).rows.map(r => r.column_name);
    assert.deepEqual(placeCols, ['siren', 'place_id', 'checked_at'], 'the place ID only — never a phone number');
  });
  await check('Google: place IDs and the daily ceiling are server only; the ceiling stops at p_max', async () => {
    await refused(() => as(T, 'select * from public.company_places'), /permission denied/i, 'member reads place ids');
    await refused(() => as(T, 'select public.google_places_take(30)'), /permission denied/i, 'member takes a Google call');
    let taken = 0; for (let i = 0; i < 5; i++) if ((await service('select public.google_places_take(3) r')).rows[0].r) taken++;
    assert.equal(taken, 3);
    await refused(() => service('select public.google_places_take(0)'), /Invalid ceiling/, 'zero ceiling');
    await service(`insert into public.company_places(siren,place_id) values('552100554','ChIJ_test')`);
    await refused(() => service(`insert into public.company_places(siren,place_id) values('5521','x')`), /check/i, 'bad SIREN');
  });
} catch (e) {
  results.push(['SETUP', 'FAIL', String(e?.message ?? e).split('\n')[0].slice(0, 300)]);
}

for (const [n, s, d] of results) console.log(`${s} ${n}${d ? ' — ' + d : ''}`);
const failed = results.filter(r => r[1] !== 'PASS');
if (process.env.WITHOUT_064) {
  if (!failed.length) { console.log('WITHOUT_064: every check passed — the test does not depend on the migration'); process.exit(1); }
  console.log(`WITHOUT_064: ${failed.length} check(s) fail as expected`);
  process.exit(0);
}
if (failed.length) process.exit(1);
console.log(`${results.length} checks passed`);
