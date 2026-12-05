// Migration 067 — prospecting e-mail removed (owner decision of 5 Dec. 2026), on real PostgreSQL (PGlite) with the full
// chain. The 8 Self-Outreach tables and their functions are gone; the suppression list stays (as keys) and still blocks
// an address; drafts (public.outreach) and the writing style (outreach_style_profiles) stay; the nightly contact purge
// keeps its rule for channels; no remaining function reads a removed table.
// WITHOUT_067=1 runs the checks without the migration: they must fail.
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
// Table owner, in the name of a member (the audit triggers need one): fixtures only.
async function owner(user, text, params = []) {
  await sql('reset role');
  await sql("select set_config('request.jwt.claim.sub', $1, false)", [user]);
  return sql(text, params);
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

const REMOVED = ['outreach_campaigns', 'outreach_contacts', 'outreach_candidates', 'outreach_messages', 'outreach_events', 'outreach_inbound', 'outreach_daily_counters', 'outreach_meetings'];

try {
  await db.exec(`create role anon nologin;create role authenticated nologin;create role service_role nologin bypassrls;create schema auth;
    create table auth.users(id uuid primary key,email text,email_confirmed_at timestamptz,raw_user_meta_data jsonb not null default '{}'::jsonb);
    create function auth.uid() returns uuid language sql stable as $$ select nullif(current_setting('request.jwt.claim.sub',true),'')::uuid $$;
    grant usage on schema auth,public to anon,authenticated,service_role;grant execute on function auth.uid() to anon,authenticated,service_role;`);
  await db.exec(await readFile(new URL('../db/schema.sql', import.meta.url), 'utf8'));
  const all = (await readdir(new URL('../db/migrations/', import.meta.url))).filter(f => f.endsWith('.sql')).sort();
  assert.ok(all.includes('067_remove_email_prospecting.sql'), 'migration 067 present');
  for (const f of all.filter(f => f < '067_')) await db.exec(await readFile(new URL(`../db/migrations/${f}`, import.meta.url), 'utf8'));
  await db.exec(`alter table auth.users add column if not exists last_sign_in_at timestamptz;alter table auth.users add column if not exists created_at timestamptz not null default now();`);
  await sql('grant usage on schema prospectos_private to service_role');

  const A = U(1);
  await sql(`insert into auth.users(id,email,email_confirmed_at,last_sign_in_at) values($1,'a@exemple.test',now(),now())`, [A]);
  await sql(`insert into public.account_entitlements(user_id,plan,status,starts_at,expires_at,updated_at) values($1,'BETA','ACTIVE',now()-interval '1 day',now()+interval '10 days',now())`, [A]);
  const org = (await as(A, `select public.create_organization('Org A') id`)).rows[0].id;
  const proj = (await as(A, `insert into public.projects(organization_id,name) values($1,'Projet') returning id`, [org])).rows[0].id;
  const pr = (await as(A, `insert into public.prospects(organization_id,project_id,name,website,siren) values($1,$2,'CDS SARL','https://cds.example','829791268') returning id`, [org, proj])).rows[0].id;
  await sql(`insert into public.outreach_suppressions(email,reason) values('claire@hotel.example','OPT_OUT')`);
  await as(A, `select public.save_outreach_style_profile($1,$2::jsonb)`, [org, JSON.stringify({ tone: 'direct', address_mode: 'vous', length: 'short', max_chars: 600, banned_phrases: [], preferred_ctas: [], instructions: '' })]).catch(() => null);
  const styleBefore = Number((await one(`select count(*) n from public.outreach_style_profiles`)).n);

  if (!process.env.WITHOUT_067) await db.exec(await readFile(new URL('../db/migrations/067_remove_email_prospecting.sql', import.meta.url), 'utf8'));

  await check('REMOVED: the 8 prospecting tables and their functions are gone; no remaining function reads them', async () => {
    for (const t of REMOVED) assert.equal((await one(`select to_regclass($1) t`, [`public.${t}`])).t, null, t);
    const left = (await sql(`select p.proname from pg_proc p join pg_namespace n on n.oid=p.pronamespace where n.nspname in ('public','prospectos_private')
      and (p.prosrc ~ 'outreach_(campaigns|contacts|candidates|messages|events|inbound|daily_counters|meetings)\\M' or p.proname ~ 'self_outreach|outreach_(contact|campaign|candidate|followup|send|meeting|metrics|inbound|outcome|booking)')`)).rows.map(r => r.proname);
    assert.deepEqual(left, []);
  });
  await check('KEPT: every refusal stays, as an unreadable key, and still blocks the address (server only)', async () => {
    assert.equal((await one(`select count(*)::int n from public.outreach_suppressions`)).n, 1);
    assert.match((await one(`select email from public.outreach_suppressions`)).email, /^sha256:[0-9a-f]{64}$/);
    assert.equal((await service(`select public.outreach_is_suppressed(' Claire@Hotel.example ') s`)).rows[0].s, true);
    await refused(() => as(A, `select public.outreach_is_suppressed('claire@hotel.example')`), /permission denied/i, 'a member lookup');
    assert.equal((await one(`select count(*)::int n from information_schema.columns where table_schema='public' and table_name='outreach_suppressions' and column_name='source_candidate_id'`)).n, 0);
  });
  await check('KEPT: drafts (public.outreach) and the writing style (outreach_style_profiles) are untouched', async () => {
    assert.notEqual((await one(`select to_regclass('public.outreach') t`)).t, null);
    assert.notEqual((await one(`select to_regclass('public.outreach_style_profiles') t`)).t, null);
    assert.equal(Number((await one(`select count(*) n from public.outreach_style_profiles`)).n), styleBefore);
    assert.notEqual((await one(`select to_regprocedure('public.save_outreach_style_profile(uuid,jsonb)') f`)).f, null);
  });
  await check('RETENTION: the nightly purge keeps its rule for channels and no longer reports outreach contacts', async () => {
    // Fixtures dated in the past, written with triggers off (as tests/retention-db.mjs does).
    await sql('reset role'); await sql('set session_replication_role = replica');
    const old = (await sql(`insert into public.prospects(organization_id,project_id,name,created_at,updated_at) values($1,$2,'Ancienne',now()-interval '4 years',now()-interval '4 years') returning id`, [org, proj])).rows[0].id;
    await sql(`insert into public.channels(organization_id,prospect_id,kind,value,created_at) values($1,$2,'linkedin','https://www.linkedin.com/in/x',now()-interval '4 years'),($1,$2,'website','https://ancienne.example',now()-interval '4 years')`, [org, old]);
    const r = (await service(`select public.purge_inactive_contacts(10) r`)).rows[0].r;
    assert.deepEqual(r, { prospects: 1, channels: 1 });
    assert.deepEqual((await sql(`select kind from public.channels where prospect_id=$1`, [old])).rows.map(x => x.kind), ['website']);
    await refused(() => as(A, `select public.purge_inactive_contacts(10)`), /permission denied/i, 'a member purge');
  });
} catch (e) {
  results.push(['SETUP', 'FAIL', String(e?.message ?? e).split('\n')[0].slice(0, 300)]);
}

for (const [n, s, d] of results) console.log(`${s} ${n}${d ? ' — ' + d : ''}`);
const failed = results.filter(r => r[1] !== 'PASS');
if (process.env.WITHOUT_067) {
  if (!failed.length) { console.log('WITHOUT_067: every check passed — the test does not depend on the migration'); process.exit(1); }
  console.log(`WITHOUT_067: ${failed.length} check(s) fail as expected`);
  process.exit(0);
}
if (failed.length) process.exit(1);
console.log(`${results.length} checks passed`);
