// Migration 092 — plafond de résultats par source (Owner decision (19 Dec. 2026)), on real PostgreSQL (PGlite) with the
// full migration chain: registry and BODACC sales accept up to 100 results per search, the paid web search and the
// fixture stay at 20, a search still costs exactly one unit, tenants stay isolated.
// WITHOUT_092=1 runs the same checks without the migration: they must fail (proof the test exercises 092).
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
  const migrations = (await readdir(new URL('../db/migrations/', import.meta.url))).filter(f => f.endsWith('.sql')).sort()
    .filter(f => !(process.env.WITHOUT_092 && f.startsWith('092_')));
  assert.ok(process.env.WITHOUT_092 || migrations.includes('092_discovery_results_cap.sql'), 'migration 092 present');
  for (const f of migrations) await db.exec(await readFile(new URL(`../db/migrations/${f}`, import.meta.url), 'utf8'));

  const A = '00000000-0000-4000-8000-0000000000a1';
  const B = '00000000-0000-4000-8000-0000000000b1';
  await sql(`insert into auth.users(id,email) values ($1,'a@test'),($2,'b@test')`, [A, B]);
  const org = async user => (await as(user, `select public.create_organization('Org') id`)).rows[0].id;
  const project = async (user, o) => (await as(user, `insert into public.projects(organization_id,name) values($1,'P') returning id`, [o])).rows[0].id;
  const ctx = {};
  for (const [k, u] of Object.entries({ A, B })) { const o = await org(u); ctx[k] = { user: u, org: o, project: await project(u, o) }; }
  await sql('update prospectos_private.discovery_quota_settings set runs_per_hour=1000, analyses_per_hour=1000, analyses_per_user_per_hour=1000, ai_offer_per_hour=1000');
  for (const u of [A, B]) await sql(`insert into public.account_entitlements(user_id,plan,status,starts_at,expires_at) values ($1,'BETA','ACTIVE',now()-interval '1 minute',now()+interval '7 days') on conflict (user_id) do update set plan='BETA',status='ACTIVE'`, [u]);
  const start = (c, provider, max) => as(c.user, `select public.start_discovery($1,'btp','France','[]',$2,$3,'{}'::jsonb) run`, [c.project, provider, max]).then(r => r.rows[0].run);
  const reset = () => sql('delete from prospectos_private.discovery_quota_usage');
  const billed = async user => Number((await sql(`select count(*) n from prospectos_private.discovery_quota_usage where user_id=$1 and action='discovery' and billable`, [user])).rows[0].n);

  await check('A_SETTING_100: the global ceiling is 100 results', async () => {
    assert.equal((await sql('select max_results from prospectos_private.discovery_quota_settings where singleton')).rows[0].max_results, 100);
  });
  await check('B_OFFICIAL_SOURCES_100: registry and BODACC sales accept 100 results', async () => {
    await reset();
    for (const p of ['registry', 'bodacc_sales']) { const r = await start(ctx.A, p, 100); assert.equal(r.filters_json.max_results, 100, p); }
  });
  await check('C_ONE_UNIT_PER_SEARCH: a 100-result search still costs exactly one search', async () => {
    await reset(); await start(ctx.A, 'registry', 100); assert.equal(await billed(A), 1);
  });
  await check('D_WEB_STAYS_20: brave and fixture are refused above 20, accepted at 20', async () => {
    await reset();
    for (const p of ['brave', 'fixture']) {
      await refused(() => start(ctx.A, p, 21), /max_results_exceeded/, `${p} with 21 results`);
      assert.equal((await start(ctx.A, p, 20)).filters_json.max_results, 20);
    }
  });
  await check('E_ABOVE_100_REFUSED: 101 results is refused for every source', async () => {
    for (const p of ['registry', 'bodacc_sales', 'brave']) await refused(() => start(ctx.A, p, 101), /Invalid discovery input|max_results_exceeded/, `${p} with 101`);
  });
  await check('F_TENANT_ISOLATION: a non-member cannot launch on another project', async () => {
    await refused(() => as(B, `select public.start_discovery($1,'btp','France','[]','registry',100,'{}'::jsonb)`, [ctx.A.project]), /member|permission|denied/i, 'a non-member launch');
  });
  await check('IDEMPOTENT: re-applying migration 092 changes nothing', async () => {
    if (!process.env.WITHOUT_092) await db.exec(await readFile(new URL('../db/migrations/092_discovery_results_cap.sql', import.meta.url), 'utf8'));
    await reset(); assert.equal((await start(ctx.A, 'registry', 100)).filters_json.max_results, 100);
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
