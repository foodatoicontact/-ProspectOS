// Migration 074 — the 6-argument watch_preview relay kept by 073 for the code deployed before its merge is dropped
// (owner decision, 6 Dec. 2026); the 7-argument function is unchanged and still answers, for members only.
// WITHOUT_074=1 runs the checks without the migration: they must fail.
import { strict as assert } from 'node:assert';
import { readFile, readdir } from 'node:fs/promises';
import { PGlite } from '@electric-sql/pglite';

const db = new PGlite();
const sql = (t, p = []) => db.query(t, p);
async function as(user, text, params = []) {
  await sql('reset role');
  await sql("select set_config('request.jwt.claim.sub', $1, false)", [user ?? '']);
  await sql(`set role ${user === undefined ? 'anon' : user === 'service' ? 'service_role' : 'authenticated'}`);
  try { return await sql(text, params); } finally { await sql('reset role'); }
}
const results = [];
const check = async (n, f) => { try { await f(); results.push([n, 'PASS', '']); } catch (e) { results.push([n, 'FAIL', String(e?.message ?? e).split('\n')[0].slice(0, 300)]); } };
async function refused(op, pattern, what) {
  let msg = null; try { await op(); } catch (e) { msg = String(e.message); }
  if (msg === null) throw Error(`BYPASS: ${what}`);
  if (!pattern.test(msg)) throw Error(`refused for the wrong reason (${msg})`);
}
const A = '00000000-0000-4000-8000-000000000001';
const KEY = k => k.repeat(64).slice(0, 64);

try {
  await db.exec(`create role anon nologin;create role authenticated nologin;create role service_role nologin bypassrls;create schema auth;
    create table auth.users(id uuid primary key,email text,email_confirmed_at timestamptz,raw_user_meta_data jsonb not null default '{}'::jsonb);
    create function auth.uid() returns uuid language sql stable as $$ select nullif(current_setting('request.jwt.claim.sub',true),'')::uuid $$;
    grant usage on schema auth,public to anon,authenticated,service_role;grant execute on function auth.uid() to anon,authenticated,service_role;`);
  await db.exec(await readFile(new URL('../db/schema.sql', import.meta.url), 'utf8'));
  const files = (await readdir(new URL('../db/migrations/', import.meta.url))).filter(f => f.endsWith('.sql')).sort()
    .filter(f => !(process.env.WITHOUT_074 && f.startsWith('074_')));
  for (const f of files) await db.exec(await readFile(new URL(`../db/migrations/${f}`, import.meta.url), 'utf8'));

  await sql(`insert into auth.users(id,email,email_confirmed_at) values($1,'a@exemple.test',now())`, [A]);
  await sql(`insert into public.account_entitlements(user_id,plan,status,starts_at,expires_at,updated_at) values($1,'BETA','ACTIVE',now()-interval '1 day',now()+interval '30 days',now())`, [A]);
  const org = (await as(A, `select public.create_organization('A') id`)).rows[0].id;
  const project = (await sql(`insert into public.projects(organization_id,name) values($1,'Projet A') returning id`, [org])).rows[0].id;
  const sigs = async () => (await sql(`select p.oid::regprocedure::text s from pg_proc p where p.proname='watch_preview' order by 1`)).rows.map(r => r.s);

  await check('only the 7-argument watch_preview remains', async () => {
    assert.deepEqual(await sigs(), ['watch_preview(uuid,text[],text[],text[],text[],text[],integer)']);
  });
  await check('the 6-argument call is refused, the 7-argument one answers for a member', async () => {
    await refused(() => as(A, `select public.watch_preview($1,$2,$3,$4,$5,30) r`, [project, ['56.10'], ['77'], [], ['TRANSFERT']]), /does not exist/i, 'the relay still answers');
    const r = (await as(A, `select public.watch_preview($1,$2,$3,$4,$5,$6,30) r`, [project, ['56.10'], ['77'], [], [], ['TRANSFERT']])).rows[0].r;
    // Owner decision (2026-12-07, migration 077): the answer also carries `total`, each company once.
    assert.deepEqual(r, { days: 30, events: {}, total: 0 });
    await refused(() => as(undefined, `select public.watch_preview($1,$2,$3,$4,$5,$6,30) r`, [project, ['56.10'], ['77'], [], [], ['TRANSFERT']]), /permission denied/i, 'anon');
  });
  await check('the code calls the 7-argument function only', async () => {
    const api = await readFile(new URL('../src/onboarding/api.ts', import.meta.url), 'utf8');
    // Owner decision (2026-12-07): an event whose source is not connected yet (ETABLISSEMENT, SIRENE) is neither asked nor
    // shown — the events sent are the chosen ones that have a source (src/onboarding/event-sources.ts). Same 7 arguments.
    // Owner decision (22 Dec. 2026, table v9): eventShown = a connected source AND not a merger (never shown).
    assert.match(api, /const live=p\.data\.events\.filter\(eventShown\);/);
    assert.match(api, /db\.rpc\('watch_preview',\{p_project:b,p_naf:naf,p_departments:p\.data\.departments,p_communes:p\.data\.communes,p_postal_codes:p\.data\.postal_codes,p_events:live,p_days:30\}\)/);
    // Owner decision (6 Dec. 2026, after the Today fix): a second call, the empty day's count — 7 arguments as well.
    assert.match(api, /db\.rpc\('watch_preview',\{p_project:b,p_naf:\[\],p_departments:\[department\],p_communes:\[\],p_postal_codes:\[\],p_events:HOME_EVENTS,p_days:30\}\)/);
    // Owner decision (19 Dec. 2026): a third call, the same count on the project's own zone — 7 arguments as well.
    // Owner decision (20 Dec. 2026, trial PR): with a target, the zone count uses the profile's activities and events (the
    // same count as « Votre cible »), HOME_EVENTS only without a trade — still the 7-argument function.
    assert.match(api, /db\.rpc\('watch_preview',\{p_project:b,p_naf:naf,p_departments:zd,p_communes:zc,p_postal_codes:zp,p_events:trade&&evs\.length\?evs:HOME_EVENTS,p_days:30\}\)/);
    assert.equal((api.match(/rpc\('watch_preview'/g) ?? []).length, 3);
    for (const m of api.matchAll(/rpc\('watch_preview',\{([^}]*)\}/g)) assert.equal(m[1].split(',').filter(x => /^p_[a-z_]+:/.test(x)).length, 7, m[1]);
  });
} catch (e) {
  results.push(['SETUP', 'FAIL', String(e?.message ?? e).split('\n')[0].slice(0, 300)]);
}
for (const [n, s, m] of results) console.log(`${s} ${n}${m ? ' — ' + m : ''}`);
const failed = results.filter(r => r[1] === 'FAIL').length;
console.log(`\n${results.length - failed}/${results.length} passed`);
process.exit(failed ? 1 : 0);
