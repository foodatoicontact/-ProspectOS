// Migration 099 — the whole zone paid for, never a region left aside (owner request, 2 Jan. 2027), on real PostgreSQL (PGlite)
// with the full migration chain. PERMANENT: with two regions, five regions or the whole of France, every region paid for has its
// companies in « Aujourd'hui » and in the Monday list, even when one region alone could take every place.
// WITHOUT_099=1 runs the same checks without the migration: they must fail (proof the test exercises 099).
import { strict as assert } from 'node:assert';
import { readFile, readdir } from 'node:fs/promises';
import { PGlite } from '@electric-sql/pglite';
import { FRANCE_REGIONS, WATCH_REGIONS, regionDepartments } from '../src/domain/billing-catalog.ts';
import { DEPARTMENTS } from '../src/discovery/geo-fr.ts';
import { todayTarget } from '../src/watch/starter.ts';
import { watchQuery } from '../src/watch/model.ts';
import { tradeByKey } from '../src/onboarding/target-table.ts';
import { storedTargets } from '../src/onboarding/preview-naf.ts';

const db = new PGlite();
const sql = (text, params = []) => db.query(text, params);
async function as(user, text, params = []) {
  await sql('reset role'); await sql("select set_config('request.jwt.claim.sub', $1, false)", [user]); await sql('set role authenticated');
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
try {
  await db.exec(`create role anon nologin; create role authenticated nologin; create role service_role nologin bypassrls; create schema auth;
    create table auth.users (id uuid primary key, email text);
    create function auth.uid() returns uuid language sql stable as $$ select nullif(current_setting('request.jwt.claim.sub', true), '')::uuid $$;
    grant usage on schema auth, public to anon, authenticated, service_role; grant execute on function auth.uid() to anon, authenticated, service_role;`);
  await db.exec(await readFile(new URL('../db/schema.sql', import.meta.url), 'utf8'));
  const dir = new URL('../db/migrations/', import.meta.url), files = (await readdir(dir)).filter(f => f.endsWith('.sql')).sort();
  for (const f of files.filter(f => f < '099')) await db.exec(await readFile(new URL(f, dir), 'utf8'));
  const grants = () => sql(`select p.proname, pg_get_function_identity_arguments(p.oid) args, p.prosecdef, p.proconfig::text cfg, coalesce((select string_agg(x::text, ',' order by x::text) from unnest(p.proacl) x), '') acl
    from pg_proc p join pg_namespace n on n.oid=p.pronamespace where n.nspname in ('public','prospectos_private') and p.proname<>'department_region' order by 1,2`).then(r => JSON.stringify(r.rows));

  const U = '00000000-0000-4000-8000-0000000000a1';
  await sql(`insert into auth.users(id,email) values ($1,'trial@test')`, [U]);
  const ORG = (await as(U, `select public.create_organization('Org') id`)).rows[0].id;
  await sql(`insert into public.account_entitlements(user_id,plan,status,starts_at,expires_at) values ($1,'BETA','ACTIVE',now()-interval '1 day',now()+interval '6 days')
    on conflict(user_id) do update set plan='BETA',status='ACTIVE',starts_at=excluded.starts_at,expires_at=excluded.expires_at`, [U]);
  // Paris alone: 160 fresh transfers, enough to take every place. Every other department: two older creations, the lowest priority.
  const EVERY = DEPARTMENTS.map(d => d.code);
  let n = 0; const ev = [], ca = [];
  const add = (dep, kind, days) => { n++; const siren = String(100000000 + n);
    ca.push({ siren, dep }); ev.push({ id: `A${n}`, kind, siren, days, dep }); };
  for (let i = 0; i < 160; i++) add('75', 'TRANSFERT_SIEGE', 1);
  for (const d of EVERY) if (d !== '75') { add(d, 'CREATION', 9); add(d, 'CREATION', 10); }
  await sql(`insert into public.company_cache(siren,name,naf,legal_form,employee_band,active,individual,opposition,department,commune,fetched_at,expires_at)
    select x->>'siren','SOCIETE '||(x->>'siren'),'56.10A','5710','01',true,false,false,x->>'dep','Ville',now(),now()+interval '30 days' from jsonb_array_elements($1::jsonb) x`, [JSON.stringify(ca)]);
  await sql(`insert into public.public_events(source,source_id,kind,siren,published_on,department,commune,activity,source_url,address_key)
    select 'bodacc',x->>'id',x->>'kind',x->>'siren',current_date-(x->>'days')::int,x->>'dep','Ville','Restauration traditionnelle','https://www.bodacc.fr/'||(x->>'id'),
     encode(sha256(convert_to(x->>'id','UTF8')),'hex') from jsonb_array_elements($1::jsonb) x`, [JSON.stringify(ev)]);

  const TRADE = tradeByKey('securite-incendie'), regionOfDep = new Map(WATCH_REGIONS.flatMap(r => regionDepartments(r.code).map(d => [d, r.code])));
  const ZONES = { 'two regions': { scope: 'REGIONS', regions: ['11', '76'] }, 'five regions': { scope: 'REGIONS', regions: ['11', '76', '84', '75', '44'] }, 'metropolitan France': { scope: 'FRANCE', regions: [] } };
  const paid = w => w.scope === 'FRANCE' ? FRANCE_REGIONS.map(r => r.code) : w.regions;
  const project = async (zone, name) => { const id = (await as(U, `insert into public.projects(organization_id,name) values($1,$2) returning id`, [ORG, name])).rows[0].id;
    await sql(`insert into public.watch_profiles(project_id,organization_id,source,table_version,trade_key,targets,zone,events) values($1,$2,'QUESTIONS','v10',$3,$4::jsonb,$5::jsonb,array['TRANSFERT','REPRISE','CREATION'])`,
      [id, ORG, TRADE.key, JSON.stringify(storedTargets(TRADE.targets)), JSON.stringify(zone)]); return id; };
  const fill = async zone => { const id = await project(zone, `P${++n}`); const r = (await as(U, `select public.fill_trial_today($1) r`, [id])).rows[0].r; assert.equal(r.state, 'done', JSON.stringify(r));
    return (await sql(`select p.siren, (select e.department from public.public_events e where e.siren=p.siren) dep from public.prospects p where p.project_id=$1 order by p.siren`, [id])).rows; };
  const near = { departments: ['77'], communes: ['75|ville'], postal_codes: [] }, single = { departments: regionDepartments('11'), communes: [], postal_codes: [] };
  const watch = async w => (await sql(`insert into public.watch_subscriptions(organization_id,owner_user_id,scope,regions,trade_key,billing_interval,status) values($1,$2,$3,$4,$5,'month','PENDING') returning id`,
    [ORG, U, w.scope, w.regions, TRADE.key])).rows[0].id;
  const since = days => new Date(Date.now() - days * 864e5).toISOString().slice(0, 10);
  const monday = async w => { const q = watchQuery({ ...w, trade_key: TRADE.key }); const id = await watch(w);
    return (await asService(`select public.watch_candidates($1,$2,$3,$4,$5,$6) r`, [id, q.departments, q.kinds, q.nafPrefixes, since(14), q.limit])).rows[0].r; };
  const before = { near: await fill(near), single: await fill(single), monday: await monday({ scope: 'REGIONS', regions: ['11'] }), grants: await grants() };
  if (!process.env.WITHOUT_099) for (let i = 0; i < 2; i++) await db.exec(await readFile(new URL('099_watch_whole_zone.sql', dir), 'utf8'));

  await check('A_REGIONS: the 101 departments have the region of the application’s own tables', async () => {
    assert.equal(EVERY.length, 101);
    const rows = (await sql(`select d, prospectos_private.department_region(d) r from unnest($1::text[]) d`, [EVERY])).rows;
    for (const x of rows) assert.equal(x.r, regionOfDep.get(x.d), x.d);
    assert.equal((await sql(`select prospectos_private.department_region('99') r`)).rows[0].r, null);
  });
  for (const [name, w] of Object.entries(ZONES)) {
    await check(`B_TODAY (${name}): every region paid for has a company in « Aujourd'hui »`, async () => {
      const t = todayTarget({ ...w, trade_key: TRADE.key }); const rows = await fill({ departments: t.departments, communes: [], postal_codes: [] });
      const got = new Set(rows.map(r => regionOfDep.get(r.dep))); assert.equal(rows.length, 20, 'the screen stays full');
      for (const r of paid(w)) assert.ok(got.has(r), `region ${r} left aside`);
    });
    await check(`C_MONDAY (${name}): every region paid for is in the Monday list`, async () => {
      const list = await monday(w), got = new Set(list.map(x => regionOfDep.get(x.department))); for (const r of paid(w)) assert.ok(got.has(r), `region ${r} left aside`);
      const rank = { TRANSFERT_SIEGE: 0, CREATION: 2 }; assert.deepEqual(list.map(x => rank[x.kind]), list.map(x => rank[x.kind]).sort(), 'still the transfers first');
      assert.equal(new Set(list.map(x => x.siren)).size, list.length, 'never twice');
    });
  }
  await check('D_COUNT: « Votre cible » counts a zone of every department; more than 120 is still refused', async () => {
    const id = await project(single, 'count'), ask = deps => as(U, `select public.watch_preview($1,array['56'],$2,'{}','{}',array['TRANSFERT','CREATION'],30) r`, [id, deps]);
    assert.equal((await ask(EVERY)).rows[0].r.total, ev.length);
    await assert.rejects(ask(Array.from({ length: 121 }, () => '75')), /watch_preview_invalid/);
  });
  await check('E_UNCHANGED: one region, or a zone around a town: exactly the companies and the order of before', async () => {
    assert.deepEqual(await fill(near), before.near); assert.deepEqual(await fill(single), before.single);
    assert.deepEqual((await monday({ scope: 'REGIONS', regions: ['11'] })).map(x => x.siren), before.monday.map(x => x.siren));
  });
  await check('F_RIGHTS: no right, signature nor setting changes; the new function is for the database only', async () => {
    assert.equal(await grants(), before.grants);
    for (const role of ['anon', 'authenticated', 'service_role']) assert.equal((await sql(`select has_function_privilege($1,'prospectos_private.department_region(text)','execute') x`, [role])).rows[0].x, false, role);
  });
} catch (error) {
  results.push(['SETUP', 'FAIL', String(error?.message ?? error).split('\n')[0]]);
} finally { await db.close(); }
for (const [name, status, detail] of results) console.log(`${status}  ${name}${detail ? ` — ${detail}` : ''}`);
const failed = results.filter(r => r[1] !== 'PASS');
console.log(`\n${results.length - failed.length}/${results.length} PASS`);
if (failed.length) process.exit(1);
