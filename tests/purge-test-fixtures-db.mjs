// Migration 070 — purge of the TEST records of the owner's organisation (owner decision, 6 Dec. 2026, option a), on real
// PostgreSQL (PGlite) with the full chain. Only the four named records still TEST (name, .fixture.example site) and not
// used by a demo link go, with everything hanging on them; the audit event (ids, counts, date, actor) is written first
// and stays; the journal is append-only again afterwards; nothing else moves.
// WITHOUT_070=1 runs the checks without the migration: they must fail.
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
const hash = t => createHash('sha256').update(t).digest('hex');
const U = n => `00000000-0000-4000-8000-${String(n).padStart(12, '0')}`;
const one = async (q, p = []) => (await sql(q, p)).rows[0];

try {
  await db.exec(`create role anon nologin;create role authenticated nologin;create role service_role nologin bypassrls;create schema auth;
    create table auth.users(id uuid primary key,email text,email_confirmed_at timestamptz,raw_user_meta_data jsonb not null default '{}'::jsonb);
    create function auth.uid() returns uuid language sql stable as $$ select nullif(current_setting('request.jwt.claim.sub',true),'')::uuid $$;
    grant usage on schema auth,public to anon,authenticated,service_role;grant execute on function auth.uid() to anon,authenticated,service_role;`);
  await db.exec(await readFile(new URL('../db/schema.sql', import.meta.url), 'utf8'));
  const files = (await readdir(new URL('../db/migrations/', import.meta.url))).filter(f => f.endsWith('.sql')).sort()
    .filter(f => !f.startsWith('070_'));
  
  for (const f of files) await db.exec(await readFile(new URL(`../db/migrations/${f}`, import.meta.url), 'utf8'));
  await db.exec(`alter table auth.users add column if not exists last_sign_in_at timestamptz;alter table auth.users add column if not exists created_at timestamptz not null default now();`);
  await sql('grant usage on schema prospectos_private to service_role');

  const A = U(1), B = U(2);
  for (const [u, e] of [[A, 'a@exemple.test'], [B, 'b@exemple.test']])
    await sql(`insert into auth.users(id,email,email_confirmed_at,last_sign_in_at) values($1,$2,now(),now())`, [u, e]);
  for (const u of [A, B]) await sql(`insert into public.account_entitlements(user_id,plan,status,starts_at,expires_at,updated_at) values($1,'BETA','ACTIVE',now()-interval '1 day',now()+interval '10 days',now())`, [u]);
  const orgA = (await as(A, `select public.create_organization('Org A') id`)).rows[0].id;
  const orgB = (await as(B, `select public.create_organization('Org B') id`)).rows[0].id;
  const projA = (await as(A, `insert into public.projects(organization_id,name) values($1,'Tests') returning id`, [orgA])).rows[0].id;
  const projDemo = (await as(A, `insert into public.projects(organization_id,name) values($1,'Démo') returning id`, [orgA])).rows[0].id;
  const projB = (await as(B, `insert into public.projects(organization_id,name) values($1,'Autre') returning id`, [orgB])).rows[0].id;
  const ALPHA = '995f6537-3ed9-45bf-9bb3-d3a9bf11deb2', NOVA = '89ae934d-14dc-446e-a58f-3cef8e8d631a', BURGER = 'ba73ef48-30d1-41b2-9931-3abdd158f90e', PAIN = '4f7fe09f-0c82-433e-ba73-6a6f776a5b6d';
  const mk = (u, org, proj, id, name, site) => as(u, `insert into public.prospects(id,organization_id,project_id,name,website) values($1,$2,$3,$4,$5) returning id`, [id, org, proj, name, site]).then(r => r.rows[0].id);
  await mk(A, orgA, projA, ALPHA, 'TEST — Alpha Services', 'https://alpha.fixture.example/');
  await mk(A, orgA, projA, NOVA, 'TEST — Nova Assistance', 'https://nova.fixture.example/');
  await mk(A, orgA, projDemo, BURGER, 'TEST — Burger Démonstration', 'https://burger.fixture.example/menu');// used by a demo link: kept
  await mk(A, orgA, projA, PAIN, 'Boulangerie renommée', 'https://pain.fixture.example/');// no longer a TEST record: kept
  const real = await mk(A, orgA, projA, U(50), 'VRAIE SAS', 'https://vraie.example/');
  const otherTest = await mk(B, orgB, projB, U(51), 'TEST — Alpha Services', 'https://alpha.fixture.example/');// another organisation: kept
  await owner(A, `insert into public.demo_shares(organization_id,project_id,created_by,token_hash,expires_at) values($1,$2,$3,$4,now()+interval '7 days')`, [orgA, projDemo, A, hash('t')]);
  // Everything that can hang on a record, on every record.
  for (const [u, org, p] of [[A, orgA, ALPHA], [A, orgA, NOVA], [A, orgA, BURGER], [A, orgA, PAIN], [A, orgA, real], [B, orgB, otherTest]]) {
    await owner(u, `insert into public.evidence(organization_id,prospect_id,criterion,value,status,source_url,excerpt,observed_at) values($1,$2,'target_fit',true,'NOT_VERIFIED','https://x.example/','Extrait',now())`, [org, p]);
    await as(u, `insert into public.channels(organization_id,prospect_id,kind,value) values($1,$2,'form','https://x.example/contact')`, [org, p]);
    await as(u, `insert into public.outreach(organization_id,prospect_id,content,generated_content) values($1,$2,'Bonjour','Bonjour')`, [org, p]);
    await as(u, `update public.prospects set status='Qualifié' where id=$1`, [p]);// one more journal entry
  }
  const count = async (t, ids) => (await one(`select count(*)::int n from public.${t} where prospect_id = any($1::uuid[])`, [ids])).n;
  const TABLES = ['events', 'evidence', 'channels', 'outreach'];
  const before = {};
  for (const t of TABLES) before[t] = await count(t, [ALPHA, NOVA]);
  const keptBefore = {};
  for (const t of TABLES) keptBefore[t] = await count(t, [BURGER, PAIN, real, otherTest]);
  const totalEvents = (await one(`select count(*)::int n from public.events`)).n;

  if (!process.env.WITHOUT_070) await db.exec(await readFile(new URL('../db/migrations/070_purge_test_fixtures.sql', import.meta.url), 'utf8'));

  await check('PURGED: Alpha and Nova are gone with everything that hung on them', async () => {
    assert.equal((await one(`select count(*)::int n from public.prospects where id = any($1::uuid[])`, [[ALPHA, NOVA]])).n, 0);
    for (const t of TABLES) assert.equal(await count(t, [ALPHA, NOVA]), 0, t);
  });

  await check('KEPT: the demo link\'s record, a renamed record, a real record and another organisation\'s TEST record', async () => {
    assert.equal((await one(`select count(*)::int n from public.prospects where id = any($1::uuid[])`, [[BURGER, PAIN, real, otherTest]])).n, 4);
    for (const t of TABLES) assert.equal(await count(t, [BURGER, PAIN, real, otherTest]), keptBefore[t], t);
  });

  await check('AUDIT: one organisation-level event — ids, counts, date, actor (the owner) — written and kept', async () => {
    const ev = (await sql(`select organization_id,prospect_id,actor_id,payload from public.events where kind='prospects.purged'`)).rows;
    assert.equal(ev.length, 1);
    const [e] = ev;
    assert.deepEqual([e.organization_id, e.prospect_id, e.actor_id], [orgA, null, A]);
    assert.deepEqual(e.payload.prospect_ids, [NOVA, ALPHA].sort());
    assert.equal(e.payload.counts.prospects, 2);
    for (const t of TABLES) assert.equal(e.payload.counts[t], before[t], t);
    assert.ok(e.payload.purged_at && e.payload.decision.includes('070'));
    assert.equal((await one(`select count(*)::int n from public.events`)).n, totalEvents - before.events + 1, 'only the purged records\' entries left the journal');
  });

  await check('JOURNAL: append-only again after the purge (no update, no delete)', async () => {
    const id = (await one(`select id from public.events where kind='prospects.purged'`)).id;
    let msg = null; try { await sql(`delete from public.events where id=$1`, [id]); } catch (e) { msg = String(e.message); }
    assert.ok(msg, 'BYPASS: an event deleted after the purge');
    msg = null; try { await sql(`update public.events set kind='x' where id=$1`, [id]); } catch (e) { msg = String(e.message); }
    assert.ok(msg, 'BYPASS: an event updated after the purge');
    const trg = (await sql(`select count(*)::int n from pg_trigger t join pg_class c on c.oid=t.tgrelid where not t.tgisinternal and t.tgenabled='D' and c.relnamespace='public'::regnamespace`)).rows[0].n;
    assert.equal(trg, 0, 'every trigger switched off for the purge is on again');
  });

  await check('IDEMPOTENT: a second run changes nothing and writes no second event', async () => {
    if (process.env.WITHOUT_070) throw Error('no migration');
    await db.exec(await readFile(new URL('../db/migrations/070_purge_test_fixtures.sql', import.meta.url), 'utf8'));
    assert.equal((await one(`select count(*)::int n from public.events where kind='prospects.purged'`)).n, 1);
    assert.equal((await one(`select count(*)::int n from public.prospects`)).n, 4);
  });
} catch (e) {
  results.push(['SETUP', 'FAIL', String(e?.message ?? e).split('\n')[0].slice(0, 300)]);
}

for (const [n, s, d] of results) console.log(`${s} ${n}${d ? ' — ' + d : ''}`);
const failed = results.filter(r => r[1] !== 'PASS');
if (process.env.WITHOUT_070) {
  if (!failed.length) { console.log('WITHOUT_070: every check passed — the test does not depend on the migration'); process.exit(1); }
  console.log(`WITHOUT_070: ${failed.length} check(s) fail as expected`);
  process.exit(0);
}
if (failed.length) process.exit(1);
console.log(`${results.length} checks passed`);
