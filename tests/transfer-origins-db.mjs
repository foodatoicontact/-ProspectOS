// Migration 079 — the former head office of a move (owner decisions, 7 and 12 Dec. 2026), on real PostgreSQL (PGlite) with
// the full chain of migrations:
//  - the moves to look up are only those a watched project's notice cites, recent, never looked up yet — server only;
//  - an answer is stored once (insert only): never replaced, never asked again; only a move; a found place carries its source;
//  - a member reads the moves its own notices cite, another organization nothing, a browser never the table;
//  - nothing else is written (evidence, signals, billing, policies).
// WITHOUT_079=1 runs the checks without the migration: they must fail.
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
const ICP = [{ key: 'zone', label: 'Dans votre zone', weight: 40 }, { key: 'event', label: 'Événement utile à votre métier', weight: 30 }, { key: 'activity', label: 'Activité dans vos cibles', weight: 30 }];
const TARGETS = [{ key: 'restaurants', naf: ['56.10'] }, { key: 'commerces', naf: ['47'] }, { key: 'industrie', naf: ['10', '18'] }, { key: 'tertiaire', naf: ['70.10Z'] }];
// The zone of the fire-safety demo, by its shape: a department, communes, and Paris by arrondissement (8e in, 16e out).
const ZONE = { departments: ['77'], communes: ['94|vincennes'], postal_codes: ['75008'], radius_km: 30 };

try {
  await db.exec(`create role anon nologin;create role authenticated nologin;create role service_role nologin bypassrls;create schema auth;
    create table auth.users(id uuid primary key,email text,email_confirmed_at timestamptz,raw_user_meta_data jsonb not null default '{}'::jsonb);
    create function auth.uid() returns uuid language sql stable as $$ select nullif(current_setting('request.jwt.claim.sub',true),'')::uuid $$;
    grant usage on schema auth,public to anon,authenticated,service_role;grant execute on function auth.uid() to anon,authenticated,service_role;`);
  await db.exec(await readFile(new URL('../db/schema.sql', import.meta.url), 'utf8'));
  const files = (await readdir(new URL('../db/migrations/', import.meta.url))).filter(f => f.endsWith('.sql')).sort()
    .filter(f => !(process.env.WITHOUT_079 && f.startsWith('079_')));
  for (const f of files) await db.exec(await readFile(new URL(`../db/migrations/${f}`, import.meta.url), 'utf8'));

  for (const u of [A, B]) {
    await sql(`insert into auth.users(id,email,email_confirmed_at) values($1,$2,now())`, [u, `${u.slice(-2)}@exemple.test`]);
    await sql(`insert into public.account_entitlements(user_id,plan,status,starts_at,expires_at,updated_at) values($1,'BETA','ACTIVE',now()-interval '1 day',now()+interval '30 days',now())`, [u]);
  }
  const orgA = (await as(A, `select public.create_organization('A') id`)).rows[0].id;
  await as(B, `select public.create_organization('B') id`);
  const newProject = async (name, events) => {
    const id = (await as(A, `insert into public.projects(organization_id,name) values($1,$2) returning id`, [orgA, name])).rows[0].id;
    await sql(`insert into public.icps(project_id,organization_id,criteria) values($1,$2,$3::jsonb)`, [id, orgA, JSON.stringify(ICP)]);
    if (events) await as(A, `insert into public.watch_profiles(project_id,organization_id,source,table_version,trade_key,targets,zone,events) values($1,$2,'QUESTIONS','v1-2026-12-06','securite-incendie',$3::jsonb,$4::jsonb,$5::text[])`,
      [id, orgA, JSON.stringify(TARGETS), JSON.stringify(ZONE), events]);
    return id;
  };
  const proj = await newProject('Démo incendie', ['TRANSFERT', 'ETABLISSEMENT', 'REPRISE', 'CREATION', 'FUSION']);
  const bare = await newProject('Sans profil', null);
  let k = 0;
  const pubEvent = (id, kind, siren, days = 3) => sql(`insert into public.public_events(source,source_id,kind,siren,name,published_on,department,commune,postal_code,source_url)
    values('bodacc',$1,$2,$3,'X',current_date-$4::int,'77','Serris','77700','https://www.bodacc.fr/x') returning id`, [id, kind, siren, days]);
  // A move (or another event) and, when project is given, a record of that project whose notice cites it.
  const move = async (siren, { kind = 'TRANSFERT_SIEGE', project = proj, days = 3 } = {}) => {
    const nid = `B2026${String(++k).padStart(6, '0')}`;
    const e = (await pubEvent(nid, kind, siren, days)).rows[0].id;
    if (project) {
      const p = (await as(A, `insert into public.prospects(organization_id,project_id,name,website,siren) values($1,$2,$3,'https://x.example',$4) returning id`, [orgA, project, `Société ${k}`, siren])).rows[0].id;
      await as(A, `select public.save_signals($1,null,$2::jsonb)`, [p, JSON.stringify([{ provider: 'bodacc', signal_type: 'new_site', title: 'Annonce publiée au BODACC',
        excerpt: `Modifications diverses — annonce ${k}.`, source_url: `https://www.bodacc.fr/pages/annonces-commerciales-detail/?q.id=id:${nid}`,
        source_type: 'legal_announcement', published_at: new Date(Date.now() - 3 * 86400000).toISOString(), observed_at: new Date(Date.now() - 60000).toISOString(), event_key: `bodacc:${nid}`, content_hash: String(k).padStart(64, 'b'),
        raw_metadata: { siren, notice_id: nid } }])]);
    }
    return { nid, e };
  };
  const todo = async () => (await as('service', `select public.transfer_origins_todo(50,45) t`)).rows[0].t.map(x => x.source_id);
  const FOUND = nid => ({ source_id: nid, status: 'FOUND', source: 'BODACC_HISTORY', commune: 'Drancy', postal_code: '93700', department: '93',
    source_notice_id: 'A202403100001', source_url: 'https://www.bodacc.fr/pages/annonces-commerciales-detail/?q.id=id:A202403100001', source_published_on: '2024-03-10' });

  const watched = await move('111111111');
  const other = await move('222222222', { kind: 'CREATION' });
  const unwatched = await move('333333333', { project: bare });
  const nobody = await move('444444444', { project: null });
  const old = await move('555555555', { days: 80 });

  await check('todo — only the moves a watched project cites, recent, not yet looked up; server only', async () => {
    assert.deepEqual(await todo(), [watched.nid]);
    for (const u of [A, B, 'anon']) await refused(() => as(u, `select public.transfer_origins_todo(50,45)`), /permission denied/, `todo by ${u}`);
    void other; void unwatched; void nobody; void old;
  });
  await check('save — server only, stored once, insert only (a later answer never replaces the first)', async () => {
    for (const u of [A, 'anon']) await refused(() => as(u, `select public.save_transfer_origins($1::jsonb)`, [JSON.stringify([FOUND(watched.nid)])]), /permission denied/, `save by ${u}`);
    const r = (await as('service', `select public.save_transfer_origins($1::jsonb) r`, [JSON.stringify([FOUND(watched.nid)])])).rows[0].r;
    assert.deepEqual(r, { saved: 1, already_stored: 0 });
    const again = (await as('service', `select public.save_transfer_origins($1::jsonb) r`, [JSON.stringify([{ source_id: watched.nid, status: 'NOT_FOUND' }])])).rows[0].r;
    assert.deepEqual(again, { saved: 0, already_stored: 1 });
    assert.equal((await sql(`select status from public.transfer_origins where public_event_id=$1`, [watched.e])).rows[0].status, 'FOUND');
    await refused(() => sql(`update public.transfer_origins set commune='Autre'`), /transfer_origins_insert_only/, 'update');
    assert.deepEqual(await todo(), [], 'never asked again');
  });
  await check('save — only a move; a found place needs its source; never a street (no such column)', async () => {
    await refused(() => as('service', `select public.save_transfer_origins($1::jsonb)`, [JSON.stringify([FOUND(other.nid)])]), /unknown_move/, 'a creation');
    await refused(() => as('service', `select public.save_transfer_origins($1::jsonb)`, [JSON.stringify([{ ...FOUND(unwatched.nid), source_url: null }])]), /check constraint/, 'no source');
    await refused(() => as('service', `select public.save_transfer_origins($1::jsonb)`, [JSON.stringify([{ ...FOUND(unwatched.nid), source_notice_id: null }])]), /check constraint/, 'history without notice');
    const cols = (await sql(`select column_name from information_schema.columns where table_schema='public' and table_name='transfer_origins'`)).rows.map(r => r.column_name);
    assert.equal(cols.some(c => /street|adresse|address|numero|voie/.test(c)), false, cols.join(','));
  });
  await check('read — a member sees the moves its notices cite; another organization sees nothing; no browser access to the table', async () => {
    const mine = (await as(A, `select public.transfer_origins($1::text[]) m`, [[watched.nid]])).rows[0].m;
    assert.deepEqual(mine[watched.nid].former, { commune: 'Drancy', postal_code: '93700', department: '93' });
    assert.deepEqual(mine[watched.nid].new, { commune: 'Serris', postal_code: '77700', department: '77' });
    assert.deepEqual((await as(B, `select public.transfer_origins($1::text[]) m`, [[watched.nid]])).rows[0].m, {});
    await refused(() => as('anon', `select public.transfer_origins($1::text[])`, [[watched.nid]]), /permission denied/, 'anon');
    await refused(() => as(A, `select * from public.transfer_origins`), /permission denied/, 'table read');
    await refused(() => as(A, `select public.transfer_origins($1::text[])`, [['x;drop']]), /invalid/, 'bad id');
    assert.ok((await as('service', `select public.transfer_origins($1::text[]) m`, [[watched.nid]])).rows[0].m[watched.nid]);
  });
  await check('nothing else — no evidence, signal, billing or policy written', async () => {
    assert.equal(Number((await sql(`select count(*) n from public.evidence`)).rows[0].n), 0);
    const pol = (await sql(`select count(*) n from pg_policies where tablename='transfer_origins'`)).rows[0].n;
    assert.equal(Number(pol), 0);
  });
} catch (e) { results.push(['SETUP', 'FAIL', String(e?.message ?? e).split('\n')[0].slice(0, 300)]); }
for (const [n, s, m] of results) console.log(`${s}  ${n}${m ? ` — ${m}` : ''}`);
const failed = results.filter(r => r[1] === 'FAIL').length;
console.log(`\n${results.length - failed}/${results.length} passed`);
if (failed) process.exit(1);
