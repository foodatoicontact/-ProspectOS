// Migration 063 — opposition à la prospection (owner rule, 5 Dec. 2026), on real PostgreSQL (PGlite) with the full chain.
// A company the register marks as opposed to prospecting is never proposed: a record someone added by hand stays visible,
// marked, with its contact tools off and no monitoring; the flag follows the server's company cache only, never a member's
// own update; the demo link, the morning recap and the sellers' list leave it out; the lists only say how many.
// WITHOUT_063=1 runs the checks without the migration: they must fail.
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
    .filter(f => !(process.env.WITHOUT_063 && f.startsWith('063_')));
  assert.ok(process.env.WITHOUT_063 || files.includes('063_prospecting_opposition.sql'), 'migration 063 present');
  for (const f of files) await db.exec(await readFile(new URL(`../db/migrations/${f}`, import.meta.url), 'utf8'));
  await db.exec(`alter table auth.users add column if not exists last_sign_in_at timestamptz;alter table auth.users add column if not exists created_at timestamptz not null default now();`);
  await sql('grant usage on schema prospectos_private to service_role');

  // A owns the prospects; B is another tenant.
  const A = U(1), B = U(2);
  for (const [u, e] of [[A, 'a@exemple.test'], [B, 'b@exemple.test']])
    await sql(`insert into auth.users(id,email,email_confirmed_at,last_sign_in_at) values($1,$2,now(),now())`, [u, e]);
  for (const u of [A, B]) await sql(`insert into public.account_entitlements(user_id,plan,status,starts_at,expires_at,updated_at) values($1,'BETA','ACTIVE',now()-interval '1 day',now()+interval '10 days',now())`, [u]);
  const orgA = (await as(A, `select public.create_organization('Org A') id`)).rows[0].id;
  await as(B, `select public.create_organization('Org B') id`);
  const proj = (await as(A, `insert into public.projects(organization_id,name) values($1,'Projet') returning id`, [orgA])).rows[0].id;
  const mk = async (name, siren) => (await as(A, `insert into public.prospects(organization_id,project_id,name,website,siren) values($1,$2,$3,'https://x.example',$4) returning id`, [orgA, proj, name, siren])).rows[0].id;
  const OPP = '111111111', OK = '222222222', OTHER = '333333333';
  const pOpp = await mk('OPPOSEE SAS', OPP), pOk = await mk('OUVERTE SAS', OK), pNoSiren = await mk('SANS SIREN', null);
  const flag = async id => (await one(`select registry_opposition_at is not null f from public.prospects where id=$1`, [id])).f;
  const cache = rows => service(`select public.upsert_company_cache($1::jsonb)`, [JSON.stringify(rows.map(([siren, opposition, active = true, individual = false]) =>
    ({ siren, name: 'SOC ' + siren, naf: '56.10A', legal_form: '5710', employee_band: '01', active, individual, opposition, department: '75', commune: 'Paris' })))]);
  // A monitor and a pending signal on each prospect, a draft on the open one.
  for (const id of [pOpp, pOk]) {
    await owner(A, `insert into public.monitored_prospects(prospect_id,organization_id,project_id,created_by,frequency_days) values($1,$2,$3,$4,7)`, [id, orgA, proj, A]);
    await owner(A, `insert into public.signals(organization_id,project_id,prospect_id,provider,signal_type,title,excerpt,source_url,source_type,observed_at,confidence,content_hash,event_key)
      values($1,$2,$3,'bodacc','acquisition','Reprise','Reprise publiée','https://www.bodacc.fr/x','legal_announcement',now(),.9,$4,$5)`, [orgA, proj, id, hash(id), 'k' + id]);
  }

  await check('LOCK: a member can neither set nor clear the flag by a direct update', async () => {
    await refused(() => as(A, `update public.prospects set registry_opposition_at=now() where id=$1`, [pOk]), /registry_opposition_locked/, 'member set the flag');
    const ins = (await as(A, `insert into public.prospects(organization_id,project_id,name,website,registry_opposition_at) values($1,$2,'X','https://y.example',now()) returning registry_opposition_at`, [orgA, proj])).rows[0];
    assert.equal(ins.registry_opposition_at, null, 'an insert never brings the flag');
  });

  await check('UNKNOWN: without a fresh cache row, nothing changes', async () => {
    const r = (await as(A, `select public.sync_registry_opposition($1,$2) r`, [pOpp, OPP])).rows[0].r;
    assert.equal(r.verdict, 'UNKNOWN'); assert.equal(await flag(pOpp), false);
  });

  await check('OPPOSED: the cache verdict marks the record and pauses its monitor', async () => {
    await cache([[OPP, true], [OK, false]]);
    const r = (await as(A, `select public.sync_registry_opposition($1,$2) r`, [pOpp, OPP])).rows[0].r;
    assert.equal(r.verdict, 'OPPOSED'); assert.equal(r.opposed, true); assert.equal(await flag(pOpp), true);
    assert.equal((await one(`select paused_reason from public.monitored_prospects where prospect_id=$1`, [pOpp])).paused_reason, 'registry_opposition');
    assert.equal((await one(`select paused_reason from public.monitored_prospects where prospect_id=$1`, [pOk])).paused_reason, null);
    // Still visible to its team.
    assert.equal((await as(A, `select count(*)::int n from public.prospects where id=$1`, [pOpp])).rows[0].n, 1);
  });

  await check('NO CLEARING: a member cannot lift it — not by update, not with another SIREN, not from another tenant', async () => {
    await refused(() => as(A, `update public.prospects set registry_opposition_at=null where id=$1`, [pOpp]), /registry_opposition_locked/, 'member cleared the flag');
    await as(A, `select public.sync_registry_opposition($1,$2)`, [pOpp, OK]);// an open company's SIREN, not this record's
    assert.equal(await flag(pOpp), true, 'cleared with a foreign SIREN');
    await refused(() => as(B, `select public.sync_registry_opposition($1,$2)`, [pOpp, OPP]), /Prospect not found/, 'another tenant called it');
    await refused(() => as(undefined, `select public.sync_registry_opposition($1,$2)`, [pOpp, OPP]), /permission denied|Not authenticated/, 'anon called it');
  });

  await check('MONITORING: a flagged prospect stays paused (re-enable, claim)', async () => {
    await owner(A, `update public.monitored_prospects set paused_reason=null,next_run_at=now()-interval '1 hour' where prospect_id=$1`, [pOpp]);
    assert.equal((await one(`select paused_reason from public.monitored_prospects where prospect_id=$1`, [pOpp])).paused_reason, 'registry_opposition');
    const claimed = (await service(`select prospect_id from public.claim_signal_monitors(10)`)).rows.map(r => r.prospect_id);
    assert.ok(!claimed.includes(pOpp), 'an opposed prospect was claimed for monitoring');
  });

  await check('OUTREACH: no draft is created, approved or copied for a flagged prospect', async () => {
    await refused(() => as(A, `insert into public.outreach(organization_id,prospect_id,content,generated_content) values($1,$2,'Bonjour','Bonjour')`, [orgA, pOpp]), /registry_opposition/, 'draft created');
    const d = (await as(A, `insert into public.outreach(organization_id,prospect_id,content,generated_content) values($1,$2,'Bonjour','Bonjour') returning id`, [orgA, pOk])).rows[0].id;
    assert.ok(d, 'an open company keeps its drafts');
  });

  await check('RECAP: the morning recap leaves the flagged prospect out', async () => {
    await sql(`insert into public.morning_digest_subscriptions(user_id,enabled,consented_at) values($1,true,now())`, [A]);
    const names = (await service(`select prospect_name from public.morning_digest_signals($1,now()-interval '1 day',30)`, [A])).rows.map(r => r.prospect_name);
    assert.deepEqual(names, ['OUVERTE SAS']);
  });

  await check('DEMO LINK: read and claim leave the flagged prospect out', async () => {
    const t = hash('demo-token');
    await owner(A, `insert into public.demo_shares(organization_id,project_id,created_by,token_hash,expires_at) values($1,$2,$3,$4,now()+interval '7 days')`, [orgA, proj, A, t]);
    const page = (await service(`select public.read_demo_share($1) d`, [t])).rows[0].d;
    const shown = page.prospects.map(p => p.name);
    assert.ok(!shown.includes('OPPOSEE SAS') && shown.includes('OUVERTE SAS'), `shown: ${shown}`);
    const copy = (await as(B, `select public.claim_demo_share($1) c`, [t])).rows[0].c;
    // Owner decision (6 Dec. 2026, migration 068): the copy carries the SIREN and the exclusion of each record — the
    // opposed record is copied STILL MARKED (contact off), never as an open prospect.
    const copied = (await as(B, `select name,registry_opposition_at is not null f from public.prospects where project_id=$1`, [copy.project_id])).rows;
    assert.ok(copied.some(r => r.name === 'OUVERTE SAS' && !r.f), `copied: ${JSON.stringify(copied)}`);
    assert.ok(copied.filter(r => r.name === 'OPPOSEE SAS').every(r => r.f), `an opposed record copied unmarked: ${JSON.stringify(copied)}`);
  });

  await check('CLEARING: the cache says open again → the record with that SIREN is cleared and monitoring resumes', async () => {
    await cache([[OPP, false]]);
    await as(A, `select public.sync_registry_opposition($1,$2)`, [pNoSiren, OPP]);// not its SIREN: never clears anything
    await as(A, `select public.sync_registry_opposition($1,$2)`, [pOpp, OPP]);
    assert.equal(await flag(pOpp), false);
    assert.equal((await one(`select paused_reason from public.monitored_prospects where prospect_id=$1`, [pOpp])).paused_reason, null);
  });

  await check('NO SIREN ON THE RECORD: an opposed verdict still marks it, an open one never clears', async () => {
    await cache([[OTHER, true]]);
    await as(A, `select public.sync_registry_opposition($1,$2)`, [pNoSiren, OTHER]);
    assert.equal(await flag(pNoSiren), true);
    await cache([[OTHER, false]]);
    await as(A, `select public.sync_registry_opposition($1,$2)`, [pNoSiren, OTHER]);
    assert.equal(await flag(pNoSiren), true, 'cleared a record whose SIREN is not the one checked');
  });

  await check('SELLERS: only active, non-opposed companies; the opposed ones are counted, never named', async () => {
    const ev = (id, seller) => ({ source_id: id, kind: 'VENTE_FONDS', siren: '999999999', name: 'ACHETEUR', published_on: new Date().toISOString().slice(0, 10), department: '75',
      commune: 'Paris', postal_code: '75001', activity: 'restaurant', source_url: `https://www.bodacc.fr/pages/annonces-commerciales-detail/?q.id=id:${id}`, sale_rule: 'purchase', seller_kind: 'PM', seller_siren: seller });
    const S1 = '444444441', S2 = '444444442', S3 = '444444443';
    await sql(`insert into public.public_events(source,source_id,kind,siren,name,published_on,department,commune,postal_code,activity,source_url,sale_rule,seller_kind,seller_siren)
      select 'bodacc',e->>'source_id',e->>'kind',e->>'siren',e->>'name',(e->>'published_on')::date,e->>'department',e->>'commune',e->>'postal_code',e->>'activity',e->>'source_url',e->>'sale_rule',e->>'seller_kind',e->>'seller_siren'
      from jsonb_array_elements($1::jsonb) e`, [JSON.stringify([ev('A1', S1), ev('A2', S2), ev('A3', S3)])]);
    await cache([[S1, false, true], [S2, true, true], [S3, false, false]]);
    const since = new Date(Date.now() - 30 * 86400000).toISOString().slice(0, 10);
    const rows = (await service(`select public.sale_sellers(array['75'],$1::date,'{}',100) r`, [since])).rows[0].r;
    assert.deepEqual(rows.map(r => r.siren), [S1], 'only the active, open seller');
    assert.equal((await service(`select public.sale_sellers_opposed(array['75'],$1::date,'{}') n`, [since])).rows[0].n, 1);
  });

  await check('CONSENT: the cache verdict per SIREN, for the server only', async () => {
    const v = (await service(`select public.prospecting_consent(array['444444441','444444442','444444443','000000000']) v`)).rows[0].v;
    assert.deepEqual(v, { '444444441': 'PROSPECTABLE', '444444442': 'OPPOSED', '444444443': 'EXCLUDED' });
    await refused(() => as(A, `select public.prospecting_consent(array['444444441'])`), /permission denied/, 'a member read the verdicts');
    await refused(() => as(A, `select public.sale_sellers_opposed(array['75'],current_date,'{}')`), /permission denied/, 'a member read the count');
  });

  await check('LEAD POOL: answers opposed_hidden (a count)', async () => {
    const src = (await one(`select pg_get_functiondef('public.admin_lead_pool(uuid,int,int)'::regprocedure) s`)).s;
    assert.match(src, /'opposed_hidden',opposed/);
    assert.match(src, /not c\.opposition/, 'the pool still filters the opposed companies');
  });
} catch (e) {
  results.push(['SETUP', 'FAIL', String(e?.message ?? e).split('\n')[0].slice(0, 300)]);
}

for (const [n, s, d] of results) console.log(`${s} ${n}${d ? ' — ' + d : ''}`);
const failed = results.filter(r => r[1] !== 'PASS');
if (process.env.WITHOUT_063) {
  if (!failed.length) { console.log('WITHOUT_063: every check passed — the test does not depend on the migration'); process.exit(1); }
  console.log(`WITHOUT_063: ${failed.length} check(s) fail as expected`);
  process.exit(0);
}
if (failed.length) process.exit(1);
console.log(`${results.length} checks passed`);
