// Migration 073 — domiciliation probable and arrondissements (C1-bis, owner decisions of 6 Dec. 2026), on real PostgreSQL
// (PGlite) with the full chain of migrations:
//  - ingest_public_events keeps the fingerprint of the head-office address of a creation or a move — never the address —
//    and a notice read again only gains its fingerprint, once, without changing anything else (its seller logic is kept);
//  - watch_preview: a move to an address where 5 companies or more settled in 30 days counts as « domiciliation probable »
//    (counted, never excluded); 4 is not enough; Paris, Lyon and Marseille are matched by the postal codes of their
//    arrondissements;
//  - the backfill bookkeeping functions are for the server only.
// WITHOUT_073=1 runs the checks without the migration: they must fail.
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
    .filter(f => !(process.env.WITHOUT_073 && f.startsWith('073_')));
  for (const f of files) await db.exec(await readFile(new URL(`../db/migrations/${f}`, import.meta.url), 'utf8'));

  await sql(`insert into auth.users(id,email,email_confirmed_at) values($1,'a@exemple.test',now())`, [A]);
  await sql(`insert into public.account_entitlements(user_id,plan,status,starts_at,expires_at,updated_at) values($1,'BETA','ACTIVE',now()-interval '1 day',now()+interval '30 days',now())`, [A]);
  const org = (await as(A, `select public.create_organization('A') id`)).rows[0].id;
  const project = (await sql(`insert into public.projects(organization_id,name) values($1,'Projet A') returning id`, [org])).rows[0].id;

  const day = (await sql(`select (current_date-3)::text d`)).rows[0].d;
  const ev = (id, kind, siren, extra = {}) => ({ source_id: id, kind, siren, name: null, published_on: day, department: '77', commune: 'Meaux',
    postal_code: '77100', activity: null, source_url: 'https://www.bodacc.fr/x', ...extra });
  const ingest = events => as('service', `select public.ingest_public_events('bodacc',$1,$2,0,0,'{}'::jsonb,'[]'::jsonb) r`, [day, JSON.stringify(events)]).then(r => r.rows[0].r);
  const stored = id => sql(`select kind,address_key,seller_kind,seller_siren,commune from public.public_events where source_id=$1`, [id]).then(r => r.rows[0]);
  const co = siren => sql(`insert into public.company_cache(siren,name,naf,active,individual,opposition,department,commune,expires_at) values($1,$2,'56.10A',true,false,false,'77','Meaux',now()+interval '30 days') on conflict do nothing`, [siren, `Société ${siren}`]);
  const preview = (deps, postal, events = ['TRANSFERT']) =>
    as(A, `select public.watch_preview($1,$2,$3,$4,$5,$6,30) r`, [project, ['56.10'], deps, [], postal, events]).then(r => r.rows[0].r);

  await check('a creation or a move keeps the fingerprint of its address, any other notice none', async () => {
    await ingest([ev('c1', 'CREATION', '400000001', { address_key: KEY('a') }), ev('v1', 'VENTE_FONDS', '400000002', { address_key: KEY('a') }),
      ev('t0', 'TRANSFERT_SIEGE', '400000003', { address_key: 'not-a-fingerprint' })]);
    assert.equal((await stored('c1')).address_key, KEY('a'));
    assert.equal((await stored('v1')).address_key, null);
    assert.equal((await stored('t0')).address_key, null);
    const cols = (await sql(`select column_name from information_schema.columns where table_name='public_events'`)).rows.map(r => r.column_name);
    assert.ok(!cols.some(c => /street|voie|adresse|address$/.test(c)), 'an address column exists');
  });
  await check('a notice read again only gains its fingerprint, once; the seller logic of 058 is kept', async () => {
    await ingest([ev('t1', 'TRANSFERT_SIEGE', '400000004', { commune: 'Ailleurs' })]);
    await ingest([ev('t1', 'TRANSFERT_SIEGE', '400000004', { commune: 'Changée', address_key: KEY('b') })]);
    assert.deepEqual(await stored('t1'), { kind: 'TRANSFERT_SIEGE', address_key: KEY('b'), seller_kind: null, seller_siren: null, commune: 'Ailleurs' });
    await ingest([ev('t1', 'TRANSFERT_SIEGE', '400000004', { address_key: KEY('c') })]);
    assert.equal((await stored('t1')).address_key, KEY('b'), 'a fingerprint was overwritten');
    await ingest([ev('v2', 'VENTE_FONDS', '400000005')]);
    await ingest([ev('v2', 'VENTE_FONDS', '400000005', { seller_kind: 'PM', seller_siren: '400000006' })]);
    assert.equal((await stored('v2')).seller_siren, '400000006');
    await ingest([ev('v2', 'VENTE_FONDS', '400000005', { seller_kind: 'PM', seller_siren: '400000007' })]);
    assert.equal((await stored('v2')).seller_siren, '400000006', 'a seller was overwritten');
  });
  await check('5 companies settled at one address in 30 days: a move there is a probable domiciliation; 4 is not', async () => {
    const at = (k, n, base) => Array.from({ length: n }, (_, i) => ev(`${k}${i}`, i % 2 ? 'CREATION' : 'TRANSFERT_SIEGE', String(base + i), { address_key: KEY(k) }));
    await ingest([...at('d', 5, 500000000), ...at('e', 4, 600000000)]);
    for (let i = 0; i < 5; i++) { await co(String(500000000 + i)); }
    for (let i = 0; i < 4; i++) { await co(String(600000000 + i)); }
    const r = await preview(['77'], []);
    // moves: d0,d2,d4 (domiciliation) and e0,e2 (not); t1 has its own address, t0 none.
    assert.deepEqual(r.events.TRANSFERT, { contactable: 5, opposed_hidden: 0, domiciliation: 3 });
    assert.ok(!JSON.stringify(r).match(/[0-9a-f]{64}|\d{9}/), 'a fingerprint or a SIREN left the database');
  });
  await check('Paris, Lyon and Marseille by the postal code of the arrondissement', async () => {
    await ingest([ev('p1', 'TRANSFERT_SIEGE', '700000001', { department: '75', commune: 'Paris', postal_code: '75020' }),
      ev('p2', 'TRANSFERT_SIEGE', '700000002', { department: '75', commune: 'Paris', postal_code: '75016' })]);
    await co('700000001'); await co('700000002');
    assert.equal((await preview([], ['75020'])).events.TRANSFERT.contactable, 1);
    await refused(() => preview([], ['7502']), /watch_preview_invalid/, 'a malformed postal code');
    const old = (await as(A, `select public.watch_preview($1,$2,$3,$4,$5,30) r`, [project, ['56.10'], ['75'], [], ['TRANSFERT']])).rows[0].r;
    assert.equal(old.events.TRANSFERT.contactable, 2, 'the 6-argument relay of 072 still answers');
    await refused(() => as(undefined, `select public.watch_preview($1,$2,$3,$4,$5,30) r`, [project, ['56.10'], ['75'], [], ['TRANSFERT']]), /permission denied/i, 'anon used the relay');
    await refused(() => preview([], Array.from({ length: 61 }, (_, i) => String(75001 + i))), /watch_preview_invalid/, '61 postal codes');
  });
  await check('the backfill bookkeeping is for the server only', async () => {
    const days = (await as('service', `select * from public.address_days_to_backfill(current_date-35,current_date-3,40)`)).rows;
    assert.ok(days.length > 0 && days.every(d => ['creation', 'modification'].includes(d.family)));
    const first = days[0];
    await as('service', `select public.mark_address_backfill_day($1,$2,12)`, [first.day, first.family]);
    const again = (await as('service', `select * from public.address_days_to_backfill(current_date-35,current_date-3,40)`)).rows;
    assert.ok(days.length <= 40 && !again.some(d => String(d.day) === String(first.day) && d.family === first.family), 'a day read again is listed');
    assert.ok(days.every(d => ![0, 6].includes(new Date(d.day).getUTCDay())), 'a weekend day listed');
    await refused(() => as(A, `select * from public.address_days_to_backfill(current_date-35,current_date-3,40)`), /permission denied/i, 'a member listed the days');
    await refused(() => as(A, `select public.mark_address_backfill_day(current_date-4,'creation',1)`), /permission denied/i, 'a member marked a day');
    await refused(() => as(undefined, `select prospectos_private.domiciliation_probable('x',current_date)`), /permission denied/i, 'anon called the private function');
  });
} catch (e) {
  results.push(['SETUP', 'FAIL', String(e?.message ?? e).split('\n')[0].slice(0, 300)]);
}
for (const [n, s, m] of results) console.log(`${s} ${n}${m ? ' — ' + m : ''}`);
const failed = results.filter(r => r[1] === 'FAIL').length;
console.log(`\n${results.length - failed}/${results.length} passed`);
process.exit(failed ? 1 : 0);
