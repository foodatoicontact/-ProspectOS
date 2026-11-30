// Migration 061 — pages « Créations d'entreprises » : les chiffres en base (plan BODACC, étape 3 ; owner decision,
// 30 nov. 2026), on real PostgreSQL (PGlite), full chain. Anyone reads the figures (aggregates of public pages); only the
// server writes them; a month never goes backwards; nothing but an object of bounded size is stored.
// WITHOUT_061=1: the checks must fail.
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
  await sql('reset role'); await sql("select set_config('request.jwt.claim.sub', '', false)"); await sql('set role service_role');
  try { return await sql(text, params); } finally { await sql('reset role'); }
}
const results = [];
async function check(name, fn) {
  try { await fn(); results.push([name, 'PASS', '']); }
  catch (error) { results.push([name, 'FAIL', String(error?.message ?? error).replace(/\n/g, ' ').slice(0, 400)]); }
}
async function refused(operation, pattern, what) {
  let outcome;
  try { await operation(); outcome = null; } catch (error) { outcome = String(error?.message); }
  if (outcome === null) throw new Error(`BYPASS: ${what} was accepted by the database`);
  if (!pattern.test(outcome)) throw new Error(`refused for the wrong reason (${outcome})`);
}

try {
  await db.exec(`
    create role anon nologin; create role authenticated nologin; create role service_role nologin bypassrls;
    create schema auth;
    create table auth.users (id uuid primary key, email text, email_confirmed_at timestamptz, raw_user_meta_data jsonb not null default '{}'::jsonb);
    create function auth.uid() returns uuid language sql stable as $$ select nullif(current_setting('request.jwt.claim.sub', true), '')::uuid $$;
    grant usage on schema auth, public to anon, authenticated, service_role;
    grant execute on function auth.uid() to anon, authenticated, service_role;
  `);
  await db.exec(await readFile(new URL('../db/schema.sql', import.meta.url), 'utf8'));
  const migrations = (await readdir(new URL('../db/migrations/', import.meta.url))).filter(f => f.endsWith('.sql')).sort()
    .filter(f => !(process.env.WITHOUT_061 && f.startsWith('061_')));
  assert.ok(process.env.WITHOUT_061 || migrations.includes('061_creation_figures.sql'), 'migration 061 present');
  for (const f of migrations) await db.exec(await readFile(new URL(`../db/migrations/${f}`, import.meta.url), 'utf8'));
  const save = (zone, kind, month, data) => asService('select public.save_creation_figures($1,$2,$3,$4)', [zone, kind, month, JSON.stringify(data)]);
  const read = async (who, zone) => (await as(who, 'select month,data from public.creation_figures where zone=$1', [zone])).rows[0];

  await check('SAVE: the server stores a zone; a newer month replaces it, an older one never does', async () => {
    await save('gers', 'department', '2026-10', { month: '2026-10', total: 120 });
    await save('gers', 'department', '2026-11', { month: '2026-11', total: 130 });
    await save('gers', 'department', '2026-10', { month: '2026-10', total: 1 });
    const r = (await sql("select month,data from public.creation_figures where zone='gers'")).rows[0];
    assert.equal(r.month, '2026-11'); assert.equal(r.data.total, 130);
    await save('france', 'france', '2026-11', { month: '2026-11', total: 90000 });
  });

  await check('READ: anyone reads the figures (aggregates of public pages): a visitor and a signed-in account', async () => {
    assert.equal((await read(undefined, 'gers')).data.total, 130);
    assert.equal((await read('00000000-0000-4000-8000-000000000001', 'france')).data.total, 90000);
  });

  await check('WRITE: no browser writes — neither a visitor nor an account, directly or through the function', async () => {
    for (const who of [undefined, '00000000-0000-4000-8000-000000000001']) {
      await refused(() => as(who, "insert into public.creation_figures(zone,kind,month,data) values('lot','department','2026-11','{}')"), /permission denied/i, 'a direct insert');
      await refused(() => as(who, "update public.creation_figures set data='{}'"), /permission denied/i, 'an update');
      await refused(() => as(who, "delete from public.creation_figures"), /permission denied/i, 'a delete');
      await refused(() => as(who, "select public.save_creation_figures('lot','department','2026-11','{}')"), /permission denied/i, 'the writer');
    }
  });

  await check('CHECKS: malformed zone, kind, month or data are refused; the size is bounded', async () => {
    await refused(() => save('Gers!', 'department', '2026-11', {}), /check constraint/i, 'a malformed zone');
    await refused(() => save('lot', 'city', '2026-11', {}), /check constraint/i, 'an unknown kind');
    await refused(() => save('lot', 'department', '2026-13', {}), /check constraint/i, 'a malformed month');
    await refused(() => asService("select public.save_creation_figures('lot','department','2026-11','[1]')"), /check constraint/i, 'an array');
    await refused(() => save('lot', 'department', '2026-11', { x: 'y'.repeat(300001) }), /check constraint/i, 'figures too large');
  });
} catch (error) {
  results.push(['SETUP', 'FAIL', String(error?.message ?? error).split('\n')[0]]);
}
for (const [name, status, detail] of results) console.log(`${status}  ${name}${detail ? ` — ${detail}` : ''}`);
const failed = results.filter(r => r[1] !== 'PASS').length;
console.log(`${results.length - failed}/${results.length} PASS`);
process.exit(failed ? 1 : 0);
