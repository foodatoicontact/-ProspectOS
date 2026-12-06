// Migration 068 — exclusion au registre avec motif, SIREN écrit dès la création (owner decisions, 6 Dec. 2026), on real
// PostgreSQL (PGlite) with the full chain. Guard: a record created from the register always has its SIREN, or is
// excluded (opposed) or refused (sole trader, ceased); the SIREN already taken in the project is refused with the
// existing record; the 063 marks are carried over; the demo copy keeps the SIREN and the exclusion.
// WITHOUT_068=1 runs the checks without the migration: they must fail.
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
    .filter(f => !(process.env.WITHOUT_068 && f.startsWith('068_')));
  assert.ok(process.env.WITHOUT_068 || files.includes('068_registry_exclusion.sql'), 'migration 068 present');
  for (const f of files) await db.exec(await readFile(new URL(`../db/migrations/${f}`, import.meta.url), 'utf8'));
  await db.exec(`alter table auth.users add column if not exists last_sign_in_at timestamptz;alter table auth.users add column if not exists created_at timestamptz not null default now();`);
  await sql('grant usage on schema prospectos_private to service_role');

  const A = U(1), B = U(2);
  for (const [u, e] of [[A, 'a@exemple.test'], [B, 'b@exemple.test']])
    await sql(`insert into auth.users(id,email,email_confirmed_at,last_sign_in_at) values($1,$2,now(),now())`, [u, e]);
  for (const u of [A, B]) await sql(`insert into public.account_entitlements(user_id,plan,status,starts_at,expires_at,updated_at) values($1,'BETA','ACTIVE',now()-interval '1 day',now()+interval '10 days',now())`, [u]);
  const orgA = (await as(A, `select public.create_organization('Org A') id`)).rows[0].id;
  await as(B, `select public.create_organization('Org B') id`);
  const proj = (await as(A, `insert into public.projects(organization_id,name) values($1,'Projet') returning id`, [orgA])).rows[0].id;
  const cache = rows => service(`select public.upsert_company_cache($1::jsonb)`, [JSON.stringify(rows.map(([siren, opposition, active = true, individual = false]) =>
    ({ siren, name: individual ? null : 'SOC ' + siren, naf: '56.10A', legal_form: individual ? '1000' : '5710', employee_band: '01', active, individual, opposition, department: '75', commune: 'Paris' })))]);
  const OPEN = '111111111', OPP = '222222222', EI = '333333333', CEASED = '444444444', NOCACHE = '555555555', LEGACY = '666666666';
  await cache([[OPEN, false], [OPP, true], [EI, false, true, true], [CEASED, false, false], [LEGACY, true]]);
  const page = s => `https://annuaire-entreprises.data.gouv.fr/entreprise/${s}`;
  const create = (name, website, project = proj) => as(A, `insert into public.prospects(organization_id,project_id,name,website) values($1,$2,$3,$4)
    returning id,siren,registry_exclusion,registry_excluded_at is not null excluded,registry_opposition_at is not null opposed`, [orgA, project, name, website]).then(r => r.rows[0]);
  const err = async op => { try { await op(); return null; } catch (e) { return e; } };

  // A record marked by 063 before the migration: carried over (the migration runs after it in this chain, so it is
  // re-marked the 063 way, as the production rows are, and the backfill statement is replayed).
  const legacy = (await as(A, `insert into public.prospects(organization_id,project_id,name,website,siren) values($1,$2,'ANCIENNE','https://old.example',$3) returning id`, [orgA, proj, LEGACY])).rows[0].id;
  await sql(`alter table public.prospects disable trigger user`);
  await sql(`update public.prospects set registry_opposition_at='2026-12-05T10:00:00Z',registry_excluded_at=null,registry_exclusion=null where id=$1`, [legacy]).catch(() => {});
  await sql(`alter table public.prospects enable trigger user`);

  await check('CARRY-OVER: the 063 marks become OPPOSED with their own date, nothing lost', async () => {
    const m = (await readFile(new URL('../db/migrations/068_registry_exclusion.sql', import.meta.url), 'utf8'));
    const backfill = m.slice(m.indexOf('alter table public.prospects disable trigger user;'), m.indexOf('alter table public.prospects enable trigger user;') + 49);
    await db.exec(backfill);
    const r = await one(`select registry_exclusion r,registry_excluded_at=registry_opposition_at same,registry_excluded_at='2026-12-05T10:00:00Z'::timestamptz kept from public.prospects where id=$1`, [legacy]);
    assert.deepEqual(r, { r: 'OPPOSED', same: true, kept: true });
  });

  await check('REGISTER ADDRESS: a record created from it gets its SIREN at once', async () => {
    const r = await create('OUVERTE SAS', page(OPEN));
    assert.equal(r.siren, OPEN); assert.equal(r.excluded, false);
    const n = await create('SANS CACHE SAS', page(NOCACHE) + '/');
    assert.equal(n.siren, NOCACHE, 'no cache row: the SIREN is still written');
  });

  await check('SIREN TAKEN: refused, pointing to the existing record — never a second record, never one without its SIREN', async () => {
    const before = (await one(`select count(*)::int n from public.prospects where project_id=$1`, [proj])).n;
    const existing = (await one(`select id from public.prospects where project_id=$1 and siren=$2`, [proj, OPEN])).id;
    const e = await err(() => create('OUVERTE SAS (doublon)', page(OPEN)));
    assert.ok(e, 'BYPASS: a second record with the same SIREN');
    assert.match(String(e.message), /siren_taken/);
    assert.equal(e.detail, existing, 'the existing record is named');
    assert.equal((await one(`select count(*)::int n from public.prospects where project_id=$1`, [proj])).n, before);
  });

  await check('OPPOSED: created excluded with its reason, contact off (outreach refused, monitor paused, recap and demo out)', async () => {
    const r = await create('OPPOSEE SAS', page(OPP));
    assert.deepEqual([r.siren, r.registry_exclusion, r.excluded, r.opposed], [OPP, 'OPPOSED', true, true]);
    await refused(() => as(A, `insert into public.outreach(organization_id,prospect_id,content,generated_content) values($1,$2,'Bonjour','Bonjour')`, [orgA, r.id]), /registry_opposition/, 'draft created');
    await owner(A, `insert into public.monitored_prospects(prospect_id,organization_id,project_id,created_by,frequency_days) values($1,$2,$3,$4,7)`, [r.id, orgA, proj, A]);
    assert.equal((await one(`select paused_reason from public.monitored_prospects where prospect_id=$1`, [r.id])).paused_reason, 'registry_opposition');
  });

  await check('SOLE TRADER and CEASED: the creation is refused, with the reason', async () => {
    for (const [s, reason] of [[EI, 'SOLE_TRADER'], [CEASED, 'CEASED']]) {
      const e = await err(() => create('X ' + s, page(s)));
      assert.ok(e, `BYPASS: ${reason} created`);
      assert.match(String(e.message), /registry_excluded/); assert.equal(e.detail, reason);
      assert.equal((await one(`select count(*)::int n from public.prospects where siren=$1`, [s])).n, 0);
    }
    // Same rule for a register result (its dedupe key brings the SIREN).
    const e = await err(() => as(A, `insert into public.prospects(organization_id,project_id,name,website,discovery_dedupe_key) values($1,$2,'EI','https://ei.example',$3)`, [orgA, proj, 'siren:' + EI]));
    assert.ok(e && /registry_excluded/.test(String(e.message)), 'a sole trader from a register result');
  });

  await check('LOCK: a member can neither set nor clear the marker or its reason', async () => {
    const opp = (await one(`select id from public.prospects where siren=$1 and project_id=$2`, [OPP, proj])).id;
    for (const q of [`update public.prospects set registry_exclusion=null,registry_excluded_at=null where id=$1`, `update public.prospects set registry_exclusion='CEASED' where id=$1`,
      `update public.prospects set registry_opposition_at=null where id=$1`])
      assert.match(String((await err(() => as(A, q, [opp])))?.message), /registry_opposition_locked/, q);
    const r = (await as(A, `insert into public.prospects(organization_id,project_id,name,website,registry_exclusion,registry_excluded_at) values($1,$2,'Y','https://y.example','OPPOSED',now()) returning registry_excluded_at`, [orgA, proj])).rows[0];
    assert.equal(r.registry_excluded_at, null, 'an insert never brings the marker');
  });

  await check('SYNC: the register marks a sole trader or a ceased company with its reason, and clears only its own SIREN', async () => {
    const p = (await as(A, `insert into public.prospects(organization_id,project_id,name,website) values($1,$2,'A LA MAIN','https://main.example') returning id`, [orgA, proj])).rows[0].id;
    const v = (await as(A, `select public.sync_registry_opposition($1,$2) v`, [p, CEASED])).rows[0].v;
    assert.deepEqual([v.verdict, v.excluded, v.reason, v.opposed], ['EXCLUDED', true, 'CEASED', false]);
    assert.equal((await one(`select registry_opposition_at is not null f from public.prospects where id=$1`, [p])).f, true, 'contact off for every reason (compatibility column)');
    await as(A, `select public.sync_registry_opposition($1,$2)`, [p, OPEN]);// not its SIREN: never clears
    assert.equal((await one(`select registry_exclusion r from public.prospects where id=$1`, [p])).r, 'CEASED');
  });

  await check('DEMO: the page hides every excluded record and counts the opposed ones; the copy keeps SIREN and exclusion', async () => {
    const t = hash('demo-068');
    await owner(A, `insert into public.demo_shares(organization_id,project_id,created_by,token_hash,expires_at) values($1,$2,$3,$4,now()+interval '7 days')`, [orgA, proj, A, t]);
    const d = (await service(`select public.read_demo_share($1) d`, [t])).rows[0].d;
    const shown = d.prospects.map(p => p.name);
    assert.ok(shown.includes('OUVERTE SAS') && !shown.includes('OPPOSEE SAS') && !shown.includes('ANCIENNE') && !shown.includes('A LA MAIN'), `shown: ${shown}`);
    assert.equal(d.excluded_opposed, 2);
    assert.ok(!JSON.stringify(d).includes('OPPOSEE'), 'never named');
    const copy = (await as(B, `select public.claim_demo_share($1) c`, [t])).rows[0].c;
    const rows = (await as(B, `select name,siren,registry_exclusion r,registry_opposition_at is not null o from public.prospects where project_id=$1 order by name`, [copy.project_id])).rows;
    const src = (await sql(`select name,siren,registry_exclusion r,registry_opposition_at is not null o from public.prospects where project_id=$1 order by name`, [proj])).rows;
    assert.deepEqual(rows, src, 'same SIREN and same exclusion on every copied record');
  });
} catch (e) {
  results.push(['SETUP', 'FAIL', String(e?.message ?? e).split('\n')[0].slice(0, 300)]);
}

for (const [n, s, d] of results) console.log(`${s} ${n}${d ? ' — ' + d : ''}`);
const failed = results.filter(r => r[1] !== 'PASS');
if (process.env.WITHOUT_068) {
  if (!failed.length) { console.log('WITHOUT_068: every check passed — the test does not depend on the migration'); process.exit(1); }
  console.log(`WITHOUT_068: ${failed.length} check(s) fail as expected`);
  process.exit(0);
}
if (failed.length) process.exit(1);
console.log(`${results.length} checks passed`);
