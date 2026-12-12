// Migration 081 — the BOAMP public tenders watch (owner decisions, 7 and 12 Dec. 2026), on real PostgreSQL (PGlite) with the
// full chain of migrations:
//  - the notices are written by the server only, in a closed list of columns (no person, phone or e-mail column exists);
//  - a member reads the open notices of its own project's trade and zone, sorted by deadline; another organization nothing;
//    a browser never the table;
//  - BTP: only the trades of the building the client ticked; « Entreprise générale » only when ticked; nothing ticked → asked;
//  - a notice without a declared place is listed only when it was published in the zone; a cancelled or closed one never;
//  - nothing else is written (evidence, signals, billing, policies).
// Migration 085 (owner decision, 12 Dec. 2026) — the zone: a place of performance is in the zone by the rule of the fiches
// (main department, the zone's arrondissement postal codes, « département|commune » among the zone's communes); everything
// else touching the zone's departments is returned apart, in « neighbours ».
// WITHOUT_081=1 (or WITHOUT_085=1) runs the checks without the migration: they must fail.
import { strict as assert } from 'node:assert';
import { readFile, readdir } from 'node:fs/promises';
import { PGlite } from '@electric-sql/pglite';

const db = new PGlite();
const sql = (t, p = []) => db.query(t, p);
async function as(user, text, params = []) {
  await sql('reset role');
  await sql("select set_config('request.jwt.claim.sub', $1, false)", [user ?? '']);
  await sql(`set role ${user === undefined || user === 'anon' ? 'anon' : user === 'service' ? 'service_role' : 'authenticated'}`);
  if (user === 'service' || user === 'anon') await sql("select set_config('request.jwt.claim.sub', '', false)");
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
const [A, B] = [U(1), U(2)];
const day = n => new Date(Date.now() + n * 86400000).toISOString();
const N = (id, o = {}) => ({ idweb: id, published_on: day(-1).slice(0, 10), deadline: day(10), title: `Avis ${id}`, buyer_org: 'Commune de Serris',
  family: 'FNS', contract_types: ['TRAVAUX'], departments: ['77'], place_source: 'code_postal', pub_departments: ['77'], trades: ['btp-second-oeuvre'],
  corps: ['platrerie'], lots: [], source_url: `https://www.boamp.fr/pages/avis/?q=idweb:${id}`, table_version: 'boamp-v1.3-2026-12-12', ...o });

try {
  await db.exec(`create role anon nologin;create role authenticated nologin;create role service_role nologin bypassrls;create schema auth;
    create table auth.users(id uuid primary key,email text,email_confirmed_at timestamptz,raw_user_meta_data jsonb not null default '{}'::jsonb);
    create function auth.uid() returns uuid language sql stable as $$ select nullif(current_setting('request.jwt.claim.sub',true),'')::uuid $$;
    grant usage on schema auth,public to anon,authenticated,service_role;grant execute on function auth.uid() to anon,authenticated,service_role;`);
  await db.exec(await readFile(new URL('../db/schema.sql', import.meta.url), 'utf8'));
  const files = (await readdir(new URL('../db/migrations/', import.meta.url))).filter(f => f.endsWith('.sql')).sort()
    .filter(f => !(process.env.WITHOUT_081 && f.startsWith('081_')) && !(process.env.WITHOUT_085 && f.startsWith('085_')));
  for (const f of files) await db.exec(await readFile(new URL(`../db/migrations/${f}`, import.meta.url), 'utf8'));

  for (const u of [A, B]) await sql(`insert into auth.users(id,email,email_confirmed_at) values($1,$2,now())`, [u, `${u.slice(-2)}@exemple.test`]);
  const orgA = (await as(A, `select public.create_organization('A') id`)).rows[0].id;
  await as(B, `select public.create_organization('B') id`);
  const project = async (trade, corps) => {
    const id = (await as(A, `insert into public.projects(organization_id,name) values($1,$2) returning id`, [orgA, trade])).rows[0].id;
    await as(A, `insert into public.watch_profiles(project_id,organization_id,source,table_version,trade_key,targets,zone,events) values($1,$2,'QUESTIONS','v2',$3,$4::jsonb,$5::jsonb,array['TRANSFERT'])`,
      [id, orgA, trade, JSON.stringify([{ key: 'tertiaire', naf: ['70'] }]), JSON.stringify({ departments: ['77'], communes: ['94|vincennes'], postal_codes: ['75008'], radius_km: 30 })]);
    if (corps !== undefined) await as(A, `update public.watch_profiles set boamp_corps=$2::text[] where project_id=$1`, [id, corps]);
    return id;
  };
  const feed = async (p, user = A) => (await as(user, `select public.boamp_for_project($1) f`, [p])).rows[0].f;
  const save = rows => as('service', `select public.save_boamp_notices($1::jsonb) r`, [JSON.stringify(rows)]);

  await check('save — server only; a closed list of columns, no person, phone or e-mail', async () => {
    for (const u of [A, 'anon']) await refused(() => as(u, `select public.save_boamp_notices($1::jsonb)`, [JSON.stringify([N('26-1')])]), /permission denied/, `save by ${u}`);
    for (const u of [A, 'anon']) await refused(() => as(u, `select public.mark_boamp_links('{}','{}')`), /permission denied/, `links by ${u}`);
    await refused(() => as(A, `select * from public.boamp_notices`), /permission denied/, 'table read');
    const cols = (await sql(`select column_name from information_schema.columns where table_schema='public' and table_name='boamp_notices'`)).rows.map(r => r.column_name);
    assert.equal(cols.some(c => /contact|mail|phone|tel|person|nom_|name|siret/.test(c)), false, cols.join(','));
    await refused(() => save([N('26-2', { source_url: 'https://evil.example/x' })]), /check constraint/, 'foreign link');
    await refused(() => save([N('26-3', { departments: [], place_source: 'code_postal' })]), /check constraint/, 'a place source without a place');
    await refused(() => save([N('26-4', { trades: ['expert-comptable'] })]), /check constraint/, 'trade outside the table');
  });
  await save([
    N('26-10', { deadline: day(20) }),
    N('26-11', { deadline: day(5), corps: ['electricite'] }),
    N('26-12', { deadline: day(3), corps: ['entreprise-generale'] }),
    N('26-13', { deadline: day(2), departments: ['13'], pub_departments: ['13'] }),
    N('26-14', { deadline: day(4), departments: [], place_source: null, pub_departments: ['77', '93'] }),
    N('26-15', { deadline: day(4), departments: [], place_source: null, pub_departments: ['13'] }),
    N('26-16', { deadline: day(-1) }),
    N('26-17', { deadline: day(6) }),
    N('26-18', { deadline: day(7), departments: ['94'], trades: ['nettoyage'], corps: [], exec_places: [{ cp: '94300', dep: '94', commune: 'VINCENNES' }] }),
    N('26-19', { deadline: day(8), departments: ['75'], trades: ['courtage-assurance'], corps: [], exec_places: [{ cp: '75008', dep: '75', commune: 'Paris' }] }),
  ]);
  await as('service', `select public.mark_boamp_links($1::text[],$2::text[])`, [['26-17'], ['26-10']]);
  const btp = await project('btp-second-oeuvre', ['platrerie', 'electricite']);
  await check('BTP — only the ticked trades, open, in the zone, sorted by deadline; no place → only if published in the zone, AFTER every certain place', async () => {
    const f = await feed(btp);
    assert.equal(f.supported, true); assert.equal(f.needs_corps, false);
    // Owner decision (12 Dec. 2026): the notices whose place is certain first (by deadline), then those without a declared place.
    assert.deepEqual(f.notices.map(n => n.idweb), ['26-11', '26-10', '26-14'], JSON.stringify(f.notices.map(n => n.idweb)));
    assert.deepEqual(f.notices.map(n => n.place_known), [true, true, false]);
    assert.equal(f.notices.find(n => n.idweb === '26-10').rectified, true);
  });
  await check('BTP — « Entreprise générale » only when ticked; nothing ticked → the screen asks', async () => {
    const eg = await project('btp-second-oeuvre', ['entreprise-generale']);
    assert.deepEqual((await feed(eg)).notices.map(n => n.idweb), ['26-12']);
    const none = await project('btp-second-oeuvre', undefined);
    // Owner decision (12 Dec. 2026, 085): the answer carries the neighbouring departments apart, empty here.
    assert.deepEqual(await feed(none), { supported: true, needs_corps: true, notices: [], neighbours: [] });
    await refused(() => as(A, `update public.watch_profiles set boamp_corps=array['plombier'] where project_id=$1`, [none]), /check constraint/, 'unknown trade');
  });
  await check('other trades — zone by department, commune and postal code; a trade outside the table is not supported', async () => {
    assert.deepEqual((await feed(await project('nettoyage'))).notices.map(n => n.idweb), ['26-18']);
    assert.deepEqual((await feed(await project('courtage-assurance'))).notices.map(n => n.idweb), ['26-19']);
    assert.deepEqual(await feed(await project('agence-web-seo')), { supported: false, reason: 'TRADE' });
  });
  await check('085 zone — commune and postal code by the rule of the fiches; the rest in « neighbours », never mixed', async () => {
    await save([
      N('26-40', { deadline: day(9), departments: ['94'], trades: ['securite-incendie'], corps: [], exec_places: [{ cp: '94300', dep: '94', commune: 'Vincennes' }] }),
      N('26-41', { deadline: day(9), departments: ['94'], trades: ['securite-incendie'], corps: [], exec_places: [{ cp: '94510', dep: '94', commune: 'La Queue-en-Brie' }] }),
      N('26-42', { deadline: day(9), departments: ['94'], trades: ['securite-incendie'], corps: [], exec_places: [{ cp: '94270', dep: '94', commune: null }] }),
      N('26-43', { deadline: day(9), departments: ['75'], trades: ['securite-incendie'], corps: [], exec_places: [{ cp: '75019', dep: '75', commune: 'Paris' }] }),
      N('26-44', { deadline: day(9), departments: ['75'], trades: ['securite-incendie'], corps: [], exec_places: [{ cp: '75008', dep: '75', commune: 'Paris' }] }),
      N('26-45', { deadline: day(9), departments: ['93'], place_source: 'nuts', trades: ['securite-incendie'], corps: [] }),
      N('26-46', { deadline: day(9), departments: ['77'], place_source: 'nuts', trades: ['securite-incendie'], corps: [] }),
      N('26-47', { deadline: day(9), departments: [], place_source: null, pub_departments: ['94'], trades: ['securite-incendie'], corps: [] }),
      N('26-48', { deadline: day(1), departments: [], place_source: null, pub_departments: ['77'], trades: ['securite-incendie'], corps: [] }),
      N('26-49', { deadline: day(9), departments: ['75', '77', '78', '91', '92', '93', '94', '95'], place_source: 'region', trades: ['securite-incendie'], corps: [] }),
      N('26-50', { deadline: day(9), departments: ['94'], trades: ['securite-incendie'], corps: [] }),
      N('26-51', { deadline: day(9), departments: ['77'], trades: ['securite-incendie'], corps: [], exec_places: [{ cp: '77100', dep: '77', commune: null }] }),
    ]);
    const f = await feed(await project('securite-incendie'));
    // In the zone: 77 (postal code or NUTS), Vincennes (a commune of the zone), 75008 (an arrondissement of the zone); the
    // place-less notice published in 77 last. Neighbours: a commune outside the zone, a postal code without its commune
    // outside 77, 75019 (not an arrondissement of the zone), 94 by department, a region, a place-less notice published
    // in 94, an old row without its places read (department only).
    assert.deepEqual(f.notices.map(n => n.idweb), ['26-40', '26-44', '26-46', '26-51', '26-48'], JSON.stringify(f.notices.map(n => n.idweb)));
    assert.deepEqual(f.neighbours.map(n => n.idweb).sort(), ['26-41', '26-42', '26-43', '26-47', '26-49', '26-50'], JSON.stringify(f.neighbours.map(n => n.idweb)));
    // 93 touches no commune of this test zone (77, Vincennes, Paris 8e): in neither list.
    assert.equal([...f.notices, ...f.neighbours].some(n => n.idweb === '26-45'), false);
    assert.equal(f.notices.at(-1).place_known, false);
    assert.equal(f.neighbours.at(-1).idweb, '26-47', 'a place-less notice comes after every certain place in the neighbours too');
    // Only the three closed keys of a place are stored.
    await save([N('26-52', { trades: ['securite-incendie'], corps: [], exec_places: [{ cp: '77100', dep: '77', commune: 'Meaux', tel: '0102030405', mail: 'x@y.fr' }] })]);
    assert.deepEqual((await sql(`select exec_places from public.boamp_notices where idweb='26-52'`)).rows[0].exec_places, [{ cp: '77100', dep: '77', commune: 'Meaux' }]);
    // The collector reads again the open rows saved before 085 (server only).
    const stale = (await as('service', `select public.boamp_places_to_read(500) r`)).rows[0].r;
    assert.ok(stale.includes('26-50') && !stale.includes('26-40') && !stale.includes('26-16'), JSON.stringify(stale));
    await refused(() => as(A, `select public.boamp_places_to_read(10)`), /permission denied/, 'places to read by a member');
    // A save without exec_places keeps the places already read.
    await save([N('26-40', { deadline: day(9), departments: ['94'], trades: ['securite-incendie'], corps: [] })]);
    assert.equal((await sql(`select exec_places->0->>'commune' c from public.boamp_notices where idweb='26-40'`)).rows[0].c, 'Vincennes');
  });
  await check('rights — another organization and a browser read nothing', async () => {
    await refused(() => feed(btp, B), /Project access required/, 'other organization');
    await refused(() => as('anon', `select public.boamp_for_project($1)`, [btp]), /permission denied/, 'anon');
  });
  await check('purge — a notice closed for more than 30 days is deleted at the next save', async () => {
    await save([N('26-30', { deadline: day(-31) })]);
    await save([N('26-31')]);
    assert.equal(Number((await sql(`select count(*) n from public.boamp_notices where idweb='26-30'`)).rows[0].n), 0);
  });
  await check('nothing else — no evidence, signal or policy written', async () => {
    assert.equal(Number((await sql(`select count(*) n from public.evidence`)).rows[0].n), 0);
    assert.equal(Number((await sql(`select count(*) n from pg_policies where tablename='boamp_notices'`)).rows[0].n), 0);
  });
} catch (e) { results.push(['SETUP', 'FAIL', String(e?.message ?? e).split('\n')[0].slice(0, 300)]); }
for (const [n, s, m] of results) console.log(`${s}  ${n}${m ? ` — ${m}` : ''}`);
const failed = results.filter(r => r[1] === 'FAIL').length;
console.log(`\n${results.length - failed}/${results.length} passed`);
if (failed) process.exit(1);
