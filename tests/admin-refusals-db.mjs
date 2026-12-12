// Owner decision (12 Dec. 2026, PR cockpit): every administrator function refuses an ordinary account and a visitor who is
// not signed in — without exception. On real PostgreSQL (PGlite) with the full chain of migrations, the list is read from
// the database itself (every public function whose body checks « Admin access required » or is_internal_admin()), so a
// new administrator function is covered the day it is written; a function named admin_* without that check fails here.
import { strict as assert } from 'node:assert';
import { readFile, readdir } from 'node:fs/promises';
import { PGlite } from '@electric-sql/pglite';

const db = new PGlite();
const sql = (t, p = []) => db.query(t, p);
async function as(user, text, params = []) {
  await sql('reset role');
  await sql("select set_config('request.jwt.claim.sub', $1, false)", [user ?? '']);
  await sql(`set role ${user === 'anon' ? 'anon' : 'authenticated'}`);
  try { return await sql(text, params); } finally { await sql('reset role'); }
}
const results = [];
const check = async (n, f) => { try { await f(); results.push([n, 'PASS', '']); } catch (e) { results.push([n, 'FAIL', String(e?.message ?? e).split('\n')[0].slice(0, 400)]); } };
const A = '00000000-0000-4000-8000-000000000001';

try {
  await db.exec(`create role anon nologin;create role authenticated nologin;create role service_role nologin bypassrls;create schema auth;
    create table auth.users(id uuid primary key,email text,email_confirmed_at timestamptz,raw_user_meta_data jsonb not null default '{}'::jsonb);
    create function auth.uid() returns uuid language sql stable as $$ select nullif(current_setting('request.jwt.claim.sub',true),'')::uuid $$;
    grant usage on schema auth,public to anon,authenticated,service_role;grant execute on function auth.uid() to anon,authenticated,service_role;`);
  await db.exec(await readFile(new URL('../db/schema.sql', import.meta.url), 'utf8'));
  const files = (await readdir(new URL('../db/migrations/', import.meta.url))).filter(f => f.endsWith('.sql')).sort();
  for (const f of files) await db.exec(await readFile(new URL(`../db/migrations/${f}`, import.meta.url), 'utf8'));
  await sql(`insert into auth.users(id,email,email_confirmed_at) values($1,'ordinaire@exemple.test',now())`, [A]);
  // An ordinary account: an organization of its own and an active trial (BETA), never the INTERNAL entitlement.
  await as(A, `select public.create_organization('Ordinaire')`);
  await sql(`insert into public.account_entitlements(user_id,plan,status,starts_at,expires_at,updated_at) values($1,'BETA','ACTIVE',now()-interval '1 day',now()+interval '30 days',now())`, [A]);

  const fns = (await sql(`select p.oid::regprocedure::text sig, p.proname name, p.pronargs n
    from pg_proc p join pg_namespace s on s.oid=p.pronamespace
    where s.nspname='public' and (p.prosrc like '%Admin access required%' or p.prosrc like '%is_internal_admin()%' or p.proname like 'admin\\_%')
    order by 1`)).rows;
  // Functions an ordinary user may call although they read is_internal_admin() — for their own rows (member) only.
  const MEMBER_FUNCTIONS = new Set(['get_effective_entitlement', 'get_commercial_usage', 'reserve_ai_outreach', 'apply_stripe_subscription_state']);
  const admin = fns.filter(f => !MEMBER_FUNCTIONS.has(f.name));
  const call = f => `select public.${f.name}(${Array.from({ length: f.n }, () => 'null').join(',')})`;

  await check(`inventory — ${admin.length} administrator functions found; every admin_* function checks the administrator`, async () => {
    assert.ok(admin.length >= 25, `only ${admin.length}`);
    // The API test (tests/admin-routes-refusal.test.ts) reads the same list: it must be exactly the database's.
    const listed = JSON.parse(await readFile(new URL('./admin-functions.json', import.meta.url), 'utf8'));
    assert.deepEqual(admin.map(f => f.name).sort(), [...listed].sort(), 'tests/admin-functions.json is the database\'s list');
    for (const f of fns.filter(f => f.name.startsWith('admin_'))) {
      const src = (await sql(`select prosrc from pg_proc where oid=$1::regprocedure`, [f.sig])).rows[0].prosrc;
      assert.match(src, /Admin access required|is_internal_admin\(\)/, `${f.sig} has no administrator check`);
    }
  });
  await check('ordinary account — every administrator function refuses (Admin access required, or no execute grant)', async () => {
    const leaks = [];
    for (const f of admin) {
      let msg = null; try { await as(A, call(f)); } catch (e) { msg = String(e.message); }
      if (msg === null || !/Admin access required|permission denied/.test(msg)) leaks.push(`${f.sig}: ${msg ?? 'ANSWERED'}`);
    }
    assert.deepEqual(leaks, []);
  });
  await check('visitor not signed in — every administrator function refuses', async () => {
    const leaks = [];
    for (const f of admin) {
      let msg = null; try { await as('anon', call(f)); } catch (e) { msg = String(e.message); }
      if (msg === null || !/Admin access required|permission denied|Not authenticated/.test(msg)) leaks.push(`${f.sig}: ${msg ?? 'ANSWERED'}`);
    }
    assert.deepEqual(leaks, []);
  });
  await check('self-test — an admin_* function without the check, or answering an ordinary account, is caught', async () => {
    await db.exec(`create function public.admin_probe() returns int language sql security definer set search_path='' as $$ select 1 $$;grant execute on function public.admin_probe() to authenticated,anon;`);
    try {
      const src = (await sql(`select prosrc from pg_proc where proname='admin_probe'`)).rows[0].prosrc;
      assert.doesNotMatch(src, /Admin access required|is_internal_admin\(\)/, 'the inventory check flags it');
      assert.equal((await as(A, `select public.admin_probe() v`)).rows[0].v, 1, 'and it answers: a leak the refusal check reports');
    } finally { await sql(`drop function public.admin_probe()`); }
  });
  console.log(`administrator functions checked: ${admin.map(f => f.name).join(', ')}`);
} catch (e) { results.push(['SETUP', 'FAIL', String(e?.message ?? e).split('\n')[0].slice(0, 300)]); }
for (const [n, s, m] of results) console.log(`${s}  ${n}${m ? ` — ${m}` : ''}`);
const failed = results.filter(r => r[1] === 'FAIL').length;
console.log(`\n${results.length - failed}/${results.length} passed`);
if (failed) process.exit(1);
