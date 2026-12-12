// Migration 086 — A : la règle de groupe et la domiciliation sur Aujourd'hui et le récap (owner decisions, 12 Dec. 2026), on
// real PostgreSQL (PGlite) with the full chain of migrations:
//  - the start of name ignores the legal forms and « Société civile immobilière », « S.C.I. », « SCI »;
//  - a move is « group » when another company moved the same day to the same address with the same start of name;
//  - « domiciliation » is 073's threshold (5 companies in 30 days), for moves and creations;
//  - a member reads the flags of its own notices only, never the address; another organization nothing; never a browser;
//  - nothing is written.
// WITHOUT_086=1 runs the checks without the migration: they must fail.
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
const ZONE = { departments: ['77'], communes: [], postal_codes: ['75001'], radius_km: 30 };
const TARGETS = [{ key: 'restaurants', naf: ['56.10'] }];
const KEY = n => n.repeat(64).slice(0, 64);

try {
  await db.exec(`create role anon nologin;create role authenticated nologin;create role service_role nologin bypassrls;create schema auth;
    create table auth.users(id uuid primary key,email text,email_confirmed_at timestamptz,raw_user_meta_data jsonb not null default '{}'::jsonb);
    create function auth.uid() returns uuid language sql stable as $$ select nullif(current_setting('request.jwt.claim.sub',true),'')::uuid $$;
    grant usage on schema auth,public to anon,authenticated,service_role;grant execute on function auth.uid() to anon,authenticated,service_role;`);
  await db.exec(await readFile(new URL('../db/schema.sql', import.meta.url), 'utf8'));
  const files = (await readdir(new URL('../db/migrations/', import.meta.url))).filter(f => f.endsWith('.sql')).sort()
    .filter(f => !(process.env.WITHOUT_086 && f.startsWith('086_')));
  for (const f of files) await db.exec(await readFile(new URL(`../db/migrations/${f}`, import.meta.url), 'utf8'));

  for (const u of [A, B]) await sql(`insert into auth.users(id,email,email_confirmed_at) values($1,$2,now())`, [u, `${u.slice(-2)}@exemple.test`]);
  const orgA = (await as(A, `select public.create_organization('A') id`)).rows[0].id;
  await as(B, `select public.create_organization('B') id`);
  const proj = (await as(A, `insert into public.projects(organization_id,name) values($1,'Démo') returning id`, [orgA])).rows[0].id;
  await as(A, `insert into public.watch_profiles(project_id,organization_id,source,table_version,trade_key,targets,zone,events) values($1,$2,'QUESTIONS','v2','securite-incendie',$3::jsonb,$4::jsonb,array['TRANSFERT'])`,
    [proj, orgA, JSON.stringify(TARGETS), JSON.stringify(ZONE)]);
  let k = 0;
  // A notice (move or creation) at an address fingerprint, and the project's signal citing it when cited.
  const notice = async (name, siren, key, { kind = 'TRANSFERT_SIEGE', days = 3, cited = true } = {}) => {
    const nid = `B2026${String(++k).padStart(6, '0')}`;
    await sql(`insert into public.public_events(source,source_id,kind,siren,name,published_on,department,commune,postal_code,source_url,address_key)
      values('bodacc',$1,$2,$3,$4,current_date-$5::int,'75','Paris','75001','https://www.bodacc.fr/x',$6)`, [nid, kind, siren, name, days, key]);
    if (cited) {
      const p = (await as(A, `insert into public.prospects(organization_id,project_id,name,website,siren) values($1,$2,$3,'https://x.example',$4) returning id`, [orgA, proj, name, siren])).rows[0].id;
      await as(A, `select public.save_signals($1,null,$2::jsonb)`, [p, JSON.stringify([{ provider: 'bodacc', signal_type: 'new_site', title: 'Annonce publiée au BODACC',
        excerpt: `Annonce ${k}.`, source_url: `https://www.bodacc.fr/pages/annonces-commerciales-detail/?q.id=id:${nid}`, source_type: 'legal_announcement',
        published_at: new Date(Date.now() - 3 * 86400000).toISOString(), observed_at: new Date(Date.now() - 60000).toISOString(), event_key: `bodacc:${nid}`, content_hash: String(k).padStart(64, 'c'),
        raw_metadata: { siren, notice_id: nid } }])]);
    }
    return nid;
  };
  const flags = async (ids, user = A) => (await as(user, `select public.address_flags($1::text[]) f`, [ids])).rows[0].f;
  const key = async n => (await sql(`select prospectos_private.group_name_key($1) k`, [n])).rows[0].k;

  await check('start of name — legal forms and every SCI spelling removed, then the first two words', async () => {
    assert.equal(await key('Q & P Voltaire'), 'q p');
    assert.equal(await key('SAS Q&P SUFFREN'), 'q p');
    assert.equal(await key('VGP PARK FRANCE SARL'), 'vgp park');
    for (const n of ['Société civile immobilière DES LILAS', 'SOCIETE CIVILE IMMOBILIERE des Lilas', 'S.C.I. DES LILAS', 'SCI des Lilas', 'Sci Des Lilas'])
      assert.equal(await key(n), 'des lilas', n);
    assert.equal(await key('SCI'), null, 'nothing left');
    assert.equal(await key(null), null);
  });

  // Q & P: two companies of the same group, same day, same address (under the domiciliation threshold).
  const qp1 = await notice('Q & P Voltaire', '111111111', KEY('a'));
  const qp2 = await notice('Q & P Suffren', '222222222', KEY('a'));
  // Two SCI with nothing in common but the legal form: never a group.
  const sci1 = await notice('Société civile immobilière DES LILAS', '333333333', KEY('b'));
  const sci2 = await notice('SCI LES ROSES', '444444444', KEY('b'));
  // Same name start, same address, but another day: not a group.
  const day1 = await notice('ALPHA BETA ONE', '555555555', KEY('c'), { days: 3 });
  const day2 = await notice('ALPHA BETA TWO', '666666666', KEY('c'), { days: 5 });
  // A domiciliation: 5 companies at one address in 30 days (073), names unrelated.
  const dom = [];
  for (let i = 0; i < 5; i++) dom.push(await notice(`DOMI ${'VWXYZ'[i]}${i} SAS`, `7777777${String(i).padStart(2, '0')}`, KEY('d'), { cited: i < 2, kind: i === 1 ? 'CREATION' : 'TRANSFERT_SIEGE' }));
  // A plain move, alone at its address.
  const alone = await notice('SEULE', '888888888', KEY('e'));

  await check('group — same day, same address, same start of name; the SCI spelling alone never makes one', async () => {
    const f = await flags([qp1, qp2, sci1, sci2, day1, day2, alone]);
    assert.deepEqual(f, { [qp1]: 'GROUP', [qp2]: 'GROUP' });
  });
  await check('domiciliation — 5 companies at the address: a move and a creation are flagged; a creation is never « group »', async () => {
    const f = await flags([dom[0], dom[1]]);
    assert.deepEqual(f, { [dom[0]]: 'DOMICILIATION', [dom[1]]: 'DOMICILIATION' });
  });
  await check('read — a member sees the flags of its own notices only; another organization nothing; never a browser', async () => {
    assert.deepEqual(await flags([qp1, dom[3]]), { [qp1]: 'GROUP' }, 'a notice no signal of A cites');
    assert.deepEqual(await flags([qp1], B), {});
    await refused(() => as('anon', `select public.address_flags($1::text[])`, [[qp1]]), /permission denied/, 'anon');
    await refused(() => as(A, `select prospectos_private.group_transfer(id) from public.public_events limit 1`), /permission denied/, 'private function');
    await refused(() => as(A, `select public.address_flags($1::text[])`, [['x;drop']]), /invalid/, 'bad id');
    assert.equal((await as('service', `select public.address_flags($1::text[]) f`, [[dom[3]]])).rows[0].f[dom[3]], 'DOMICILIATION', 'the server reads any');
  });
  await check('nothing else — no row written, no policy', async () => {
    assert.equal(Number((await sql(`select count(*) n from public.evidence`)).rows[0].n), 0);
    assert.equal(Number((await sql(`select count(*) n from pg_policies where policyname ilike '%address%'`)).rows[0].n), 0);
  });
} catch (e) { results.push(['SETUP', 'FAIL', String(e?.message ?? e).split('\n')[0].slice(0, 300)]); }
for (const [n, s, m] of results) console.log(`${s}  ${n}${m ? ` — ${m}` : ''}`);
const failed = results.filter(r => r[1] === 'FAIL').length;
console.log(`\n${results.length - failed}/${results.length} passed`);
if (failed) process.exit(1);
