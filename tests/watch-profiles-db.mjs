// Migration 072 — the watch profile of a project and the counts of the confirmation screen (PR C, step C1, owner decisions
// of 6 Dec. 2026), on real PostgreSQL (PGlite) with the full chain of migrations:
//  - rights: only the members of the organization that owns the project read and write its profile; another organization's
//    member sees nothing and can change nothing; anonymous access is refused; a profile cannot point at another
//    organization's project;
//  - watch_preview: counts only; rule 068 (only active companies, never a sole trader, opposed ones counted apart); FUSION
//    counts the absorbing company only — an absorbed company is never a lead, an ambiguous notice is left out; CEDANT
//    counts the selling company; the zone by department or by commune within the radius.
// WITHOUT_072=1 runs the checks without the migration: they must fail.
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
const results = [];
const check = async (n, f) => { try { await f(); results.push([n, 'PASS', '']); } catch (e) { results.push([n, 'FAIL', String(e?.message ?? e).split('\n')[0].slice(0, 300)]); } };
async function refused(op, pattern, what) {
  let msg = null; try { await op(); } catch (e) { msg = String(e.message); }
  if (msg === null) throw Error(`BYPASS: ${what}`);
  if (!pattern.test(msg)) throw Error(`refused for the wrong reason (${msg})`);
}
const U = n => `00000000-0000-4000-8000-${String(n).padStart(12, '0')}`;
const [A, B] = [U(1), U(2)];

try {
  await db.exec(`create role anon nologin;create role authenticated nologin;create role service_role nologin bypassrls;create schema auth;
    create table auth.users(id uuid primary key,email text,email_confirmed_at timestamptz,raw_user_meta_data jsonb not null default '{}'::jsonb);
    create function auth.uid() returns uuid language sql stable as $$ select nullif(current_setting('request.jwt.claim.sub',true),'')::uuid $$;
    grant usage on schema auth,public to anon,authenticated,service_role;grant execute on function auth.uid() to anon,authenticated,service_role;`);
  await db.exec(await readFile(new URL('../db/schema.sql', import.meta.url), 'utf8'));
  const files = (await readdir(new URL('../db/migrations/', import.meta.url))).filter(f => f.endsWith('.sql')).sort()
    .filter(f => !(process.env.WITHOUT_072 && f.startsWith('072_')));
  for (const f of files) await db.exec(await readFile(new URL(`../db/migrations/${f}`, import.meta.url), 'utf8'));

  for (const u of [A, B]) {
    await sql(`insert into auth.users(id,email,email_confirmed_at) values($1,$2,now())`, [u, `${u.slice(-2)}@exemple.test`]);
    await sql(`insert into public.account_entitlements(user_id,plan,status,starts_at,expires_at,updated_at) values($1,'BETA','ACTIVE',now()-interval '1 day',now()+interval '30 days',now())`, [u]);
  }
  const orgA = (await as(A, `select public.create_organization('A') id`)).rows[0].id;
  const orgB = (await as(B, `select public.create_organization('B') id`)).rows[0].id;
  const pA = (await sql(`insert into public.projects(organization_id,name) values($1,'Projet A') returning id`, [orgA])).rows[0].id;
  const pB = (await sql(`insert into public.projects(organization_id,name) values($1,'Projet B') returning id`, [orgB])).rows[0].id;

  // Public data: companies (register cache) and events of the last days.
  const co = (siren, naf, dep, commune, { active = true, individual = false, opposition = false } = {}) =>
    sql(`insert into public.company_cache(siren,name,naf,active,individual,opposition,department,commune,expires_at) values($1,$2,$3,$4,$5,$6,$7,$8,now()+interval '30 days')`,
      [siren, individual ? null : `Société ${siren}`, naf, active, individual, opposition, dep, commune]);
  let n = 0;
  const ev = (kind, siren, dep, commune, seller = {}) => sql(`insert into public.public_events(source,source_id,kind,siren,name,published_on,department,commune,source_url,seller_kind,seller_siren)
    values('bodacc',$1,$2,$3,null,current_date-3,$4,$5,'https://www.bodacc.fr/x',$6,$7)`, [`n${++n}`, kind, siren, dep, commune, seller.kind ?? null, seller.siren ?? null]);
  // 77 restaurants, one per situation.
  await co('100000001', '56.10A', '77', 'Meaux');                       // moved: contactable
  await co('100000002', '56.10A', '77', 'Meaux', { opposition: true });  // moved, opposed
  await co('100000003', null, '77', 'Meaux', { individual: true });      // moved, sole trader
  await co('100000004', '56.10A', '77', 'Meaux', { active: false });     // moved, ceased
  await co('100000005', '62.01Z', '77', 'Meaux');                        // moved, not a target
  await co('100000006', '56.30Z', '93', 'Noisy-le-Grand');               // moved, in the 30 km ring (commune)
  await co('100000007', '56.30Z', '93', 'Bobigny');                      // moved, outside the communes given
  await ev('TRANSFERT_SIEGE', '100000001', '77', 'Meaux'); await ev('TRANSFERT_SIEGE', '100000002', '77', 'Meaux');
  await ev('TRANSFERT_SIEGE', '100000003', '77', 'Meaux'); await ev('TRANSFERT_SIEGE', '100000004', '77', 'Meaux');
  await ev('TRANSFERT_SIEGE', '100000005', '77', 'Meaux'); await ev('TRANSFERT_SIEGE', '100000006', '93', 'Noisy-le-Grand');
  await ev('TRANSFERT_SIEGE', '100000007', '93', 'Bobigny');
  // Mergers: 200000001 absorbs 200000002 (lead = 200000001). 200000002 later appears as the beneficiary of another notice:
  // it was absorbed, it is never a lead. 200000003 is on both sides of its notice: ambiguous, left out.
  await co('200000001', '47.11F', '77', 'Chelles'); await co('200000002', '47.11F', '77', 'Chelles'); await co('200000003', '47.11F', '77', 'Chelles');
  await co('200000009', '47.11F', '77', 'Chelles');
  await ev('FUSION', '200000001', '77', 'Chelles', { kind: 'PM', siren: '200000002' });
  await ev('FUSION', '200000002', '77', 'Chelles', { kind: 'PM', siren: '200000009' });
  await ev('FUSION', '200000003', '77', 'Chelles', { kind: 'PM', siren: '200000003' });
  // A sale: 300000001 buys from the company 300000002 (cedant), and from a natural person (no cedant).
  await co('300000001', '56.10A', '77', 'Torcy'); await co('300000002', '56.10A', '77', 'Torcy');
  await ev('VENTE_FONDS', '300000001', '77', 'Torcy', { kind: 'PM', siren: '300000002' });
  await ev('VENTE_FONDS', '300000001', '77', 'Torcy', { kind: 'PP' });

  const profile = (org, project) => [project, org, 'SITE', '989875547', 'v1-2026-12-06', 'securite-incendie',
    JSON.stringify([{ key: 'restaurants', naf: ['56.10', '56.30'] }]), JSON.stringify({ departments: ['77'], radius_km: 30 }), ['TRANSFERT', 'ETABLISSEMENT', 'REPRISE']];
  const insert = `insert into public.watch_profiles(project_id,organization_id,source,client_siren,table_version,trade_key,targets,zone,events) values($1,$2,$3,$4,$5,$6,$7::jsonb,$8::jsonb,$9)`;
  // 073 added the postal codes of the arrondissements (Paris, Lyon, Marseille) and the domiciliation count per event.
  const preview = (u, project, naf, deps, communes, events, postal = []) =>
    as(u, `select public.watch_preview($1,$2,$3,$4,$5,$6,30) r`, [project, naf, deps, communes, postal, events]).then(r => r.rows[0].r);

  await check('a member of the owning organization writes, reads, changes and deletes the profile', async () => {
    await as(A, insert, profile(orgA, pA));
    assert.equal((await as(A, `select trade_key from public.watch_profiles where project_id=$1`, [pA])).rows[0].trade_key, 'securite-incendie');
    assert.equal((await as(A, `update public.watch_profiles set events=$2 where project_id=$1 returning events`, [pA, ['REPRISE', 'CREATION']])).rows.length, 1);
    assert.equal((await as(A, `delete from public.watch_profiles where project_id=$1 returning project_id`, [pA])).rows.length, 1);
    await as(A, insert, profile(orgA, pA));
  });
  await check('a member of another organization neither reads nor changes it', async () => {
    assert.equal((await as(B, `select * from public.watch_profiles`)).rows.length, 0);
    assert.equal((await as(B, `update public.watch_profiles set trade_key='nettoyage' where project_id=$1 returning 1`, [pA])).rows.length, 0);
    assert.equal((await as(B, `delete from public.watch_profiles where project_id=$1 returning 1`, [pA])).rows.length, 0);
    assert.equal((await sql(`select trade_key from public.watch_profiles where project_id=$1`, [pA])).rows[0].trade_key, 'securite-incendie');
    await refused(() => as(B, insert, profile(orgA, pB)), /row-level security|violates|foreign key/i, 'B wrote a profile under A');
  });
  await check('a profile cannot point at another organization\'s project, and anonymous access is refused', async () => {
    await refused(() => as(B, insert, profile(orgB, pA)), /foreign key|violates/i, 'B attached a profile to A\'s project');
    await refused(() => as(undefined, `select * from public.watch_profiles`), /permission denied/i, 'anon read the profiles');
    const pA2 = (await sql(`insert into public.projects(organization_id,name) values($1,'Projet A2') returning id`, [orgA])).rows[0].id;
    const bad = profile(orgA, pA2); bad[8] = ['TOUT'];
    await refused(() => as(A, insert, bad), /check constraint/i, 'unknown event saved');
  });
  await check('watch_preview: rule 068, zone by department or commune, counts only', async () => {
    const r = await preview(A, pA, ['56.10', '56.30'], ['77'], ['93|noisy le grand'], ['TRANSFERT']);
    assert.deepEqual(r.events, { TRANSFERT: { contactable: 2, opposed_hidden: 1, domiciliation: 0 } });
    assert.ok(!JSON.stringify(r).match(/\d{9}|Société/), 'a SIREN or a name left the database');
  });
  await check('watch_preview: the absorbed company is never a lead, an ambiguous merger is left out', async () => {
    const r = await preview(A, pA, ['47'], ['77'], [], ['FUSION']);
    assert.deepEqual(r.events, { FUSION: { contactable: 1, opposed_hidden: 0, domiciliation: 0 } });
  });
  await check('watch_preview: the buyer and the selling company, never a natural person', async () => {
    const r = await preview(A, pA, ['56.10'], ['77'], [], ['REPRISE', 'CEDANT']);
    assert.deepEqual(r.events, { REPRISE: { contactable: 1, opposed_hidden: 0, domiciliation: 0 }, CEDANT: { contactable: 1, opposed_hidden: 0, domiciliation: 0 } });
  });
  await check('watch_preview: refused outside the project\'s organization, anonymous, or with a bad request', async () => {
    await refused(() => preview(B, pA, ['56.10'], ['77'], [], ['TRANSFERT']), /Project access required/, 'B previewed A\'s project');
    await refused(() => preview(undefined, pA, ['56.10'], ['77'], [], ['TRANSFERT']), /permission denied/i, 'anon previewed');
    await refused(() => preview(A, pA, ['56.10'], ['77'], [], ['TOUT']), /watch_preview_invalid/, 'unknown event');
    await refused(() => preview(A, pA, ['56.10'], [], [], ['TRANSFERT']), /watch_preview_invalid/, 'no zone');
  });
} catch (e) {
  results.push(['SETUP', 'FAIL', String(e?.message ?? e).split('\n')[0].slice(0, 300)]);
}
for (const [n, s, m] of results) console.log(`${s} ${n}${m ? ' — ' + m : ''}`);
const failed = results.filter(r => r[1] === 'FAIL').length;
console.log(`\n${results.length - failed}/${results.length} passed`);
process.exit(failed ? 1 : 0);
