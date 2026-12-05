// Migration 065 — aucune coordonnée stockée (PR D1, owner decisions of 5 Dec. 2026), on real PostgreSQL (PGlite) with the
// full chain. What was stored before is purged (a confirmed evidence keeps its confirmation, its excerpt masked); every
// later write is masked whatever the path; a phone or an e-mail is never a contact channel; the suppression list keeps
// every refusal as an unreadable key that still blocks the address; identifiers (SIRET, UUID) are never altered.
// WITHOUT_065=1 runs the checks without the migration: they must fail.
import { strict as assert } from 'node:assert';
import { readFile, readdir } from 'node:fs/promises';
import { PGlite } from '@electric-sql/pglite';
import { maskContacts } from '../src/domain/contact-mask.ts';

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
// Any phone number or e-mail address left in a text (the application's own patterns).
const PHONE = /(?:\+33\s*(?:\(0\)\s*)?|(?<![0-9A-Za-z-])(?:0033\s*|0))[1-9](?:[ .-]?[0-9]{2}){4}(?![0-9])/;
const EMAIL = /[A-Za-z0-9._%+-]+@[A-Za-z0-9-]+(?:\.[A-Za-z0-9-]+)+/;
const leaks = async table => (await sql(`select to_jsonb(t)::text j from public.${table} t`)).rows.filter(r => PHONE.test(r.j) || EMAIL.test(r.j)).length;
const MOBILE = '06 12 34 56 78', FIXED = '+33 (0)5 56 00 11 22', MAIL = 'jean.dupont@entreprise.example';

try {
  await db.exec(`create role anon nologin;create role authenticated nologin;create role service_role nologin bypassrls;create schema auth;
    create table auth.users(id uuid primary key,email text,email_confirmed_at timestamptz,raw_user_meta_data jsonb not null default '{}'::jsonb);
    create function auth.uid() returns uuid language sql stable as $$ select nullif(current_setting('request.jwt.claim.sub',true),'')::uuid $$;
    grant usage on schema auth,public to anon,authenticated,service_role;grant execute on function auth.uid() to anon,authenticated,service_role;`);
  await db.exec(await readFile(new URL('../db/schema.sql', import.meta.url), 'utf8'));
  const all = (await readdir(new URL('../db/migrations/', import.meta.url))).filter(f => f.endsWith('.sql')).sort();
  assert.ok(all.includes('065_no_contact_data.sql'), 'migration 065 present');
  // Everything before 065, then the data 065 must purge, then 065.
  for (const f of all.filter(f => f < '065_')) await db.exec(await readFile(new URL(`../db/migrations/${f}`, import.meta.url), 'utf8'));
  await db.exec(`alter table auth.users add column if not exists last_sign_in_at timestamptz;alter table auth.users add column if not exists created_at timestamptz not null default now();`);
  await sql('grant usage on schema prospectos_private to service_role');

  const A = U(1);
  await sql(`insert into auth.users(id,email,email_confirmed_at,last_sign_in_at) values($1,'a@exemple.test',now(),now())`, [A]);
  await sql(`insert into public.account_entitlements(user_id,plan,status,starts_at,expires_at,updated_at) values($1,'BETA','ACTIVE',now()-interval '1 day',now()+interval '10 days',now())`, [A]);
  const org = (await as(A, `select public.create_organization('Org A') id`)).rows[0].id;
  const proj = (await as(A, `insert into public.projects(organization_id,name) values($1,'Projet') returning id`, [org])).rows[0].id;
  const criteria = JSON.stringify([{ key: 'contact', label: 'Canal de contact documenté', weight: 10 }]);
  await owner(A, `insert into public.icps(organization_id,project_id,criteria) values($1,$2,$3::jsonb) on conflict(project_id) do update set criteria=excluded.criteria`, [org, proj, criteria]);
  const pr = (await as(A, `insert into public.prospects(organization_id,project_id,name,website,siren) values($1,$2,'CDS SARL','https://cds.example','829791268') returning id`, [org, proj])).rows[0].id;
  const line = `Contact : ${MOBILE} ou ${MAIL} — SIRET 82979126800016`;
  // Before 065: a confirmed phone evidence and its PHONE_RAW observation, a context observation, a search result, channels, suppressions.
  const ev = (await owner(A, `insert into public.evidence(organization_id,prospect_id,criterion,value,status,source_url,excerpt,verified_by) values($1,$2,'contact',true,'VERIFIED','https://cds.example/contact',$3,$4) returning id`, [org, pr, line, A])).rows[0].id;
  await owner(A, `insert into public.prospect_observations(organization_id,prospect_id,criterion,observation_type,claim,value,status,source_url,source_title,source_excerpt,source_type,confidence,collected_at,expires_at,content_hash,evidence_id,review_status)
    values($1,$2,'contact','PHONE_RAW','Numéro de téléphone professionnel public documenté',true,'OBSERVED','https://cds.example/contact','Contact',$3,'official_website',.8,now(),now()+interval '90 days','h1',$4,'VERIFIED')`, [org, pr, MOBILE, ev]);
  await owner(A, `insert into public.prospect_observations(organization_id,prospect_id,criterion,observation_type,claim,value,status,source_url,source_title,source_excerpt,source_type,confidence,collected_at,expires_at,content_hash)
    values($1,$2,null,'GENERIC_KEYWORD_MATCH','Mot-clé trouvé',null,'OBSERVED','https://cds.example/','Accueil',$3,'official_website',.3,now(),now()+interval '90 days','h2')`, [org, pr, `Appelez le ${FIXED}`]);
  const run = (await owner(A, `insert into public.discovery_runs(organization_id,project_id,query,location,provider) values($1,$2,'maçon','Gironde','fixture') returning id`, [org, proj])).rows[0].id;
  await owner(A, `insert into public.discovery_results(organization_id,project_id,discovery_run_id,company_name,phone,source_url,provider,raw_payload,normalized_payload,dedupe_key,dedupe_status)
    values($1,$2,$3,'CDS',$4,'https://cds.example','fixture',$5::jsonb,$6::jsonb,'k1','unique')`, [org, proj, run, MOBILE, JSON.stringify({ tel: MOBILE, ref: U(7) }), JSON.stringify({ name: 'CDS', phone: MOBILE, email: MAIL })]);
  for (const [kind, value] of [['phone', MOBILE], ['email', MAIL], ['linkedin', 'https://www.linkedin.com/company/cds']])
    await owner(A, `insert into public.channels(organization_id,prospect_id,kind,value) values($1,$2,$3,$4)`, [org, pr, kind, value]);
  await sql(`insert into public.outreach_suppressions(email,reason) values('claire@hotel.example','OPT_OUT')`);

  if (!process.env.WITHOUT_065) await db.exec(await readFile(new URL('../db/migrations/065_no_contact_data.sql', import.meta.url), 'utf8'));

  await check('PURGE: no phone number nor e-mail address is left in observations, evidence, search results or channels', async () => {
    for (const t of ['prospect_observations', 'evidence', 'discovery_results', 'channels']) assert.equal(await leaks(t), 0, t);
    assert.equal((await one(`select count(*)::int n from public.prospect_observations where observation_type='PHONE_RAW'`)).n, 0, 'no PHONE_RAW left');
    const o = await one(`select observation_type,source_excerpt,claim from public.prospect_observations where content_hash='h1'`);
    assert.equal(o.observation_type, 'PHONE_PUBLISHED'); assert.equal(o.source_excerpt, '[numéro masqué]'); assert.match(o.claim, /publié sur le site/);
    assert.equal((await one(`select phone from public.discovery_results`)).phone, null);
  });
  await check('PURGE: a confirmed evidence keeps its confirmation (option a) — only its excerpt is masked; identifiers intact', async () => {
    const e = await one(`select status,verified_by,excerpt from public.evidence where id=$1`, [ev]);
    assert.equal(e.status, 'VERIFIED'); assert.equal(e.verified_by, A);
    assert.equal(e.excerpt, 'Contact : [numéro masqué] ou [e-mail masqué] — SIRET 82979126800016', 'the SIRET is not a phone number');
    const raw = (await one(`select raw_payload from public.discovery_results`)).raw_payload;
    assert.equal(raw.ref, U(7), 'a UUID is never masked'); assert.equal(raw.tel, '[numéro masqué]');
  });
  await check('CHANNELS: phone and e-mail channels are gone, a LinkedIn page stays; none can be recorded again', async () => {
    assert.deepEqual((await sql(`select kind from public.channels order by kind`)).rows.map(r => r.kind), ['linkedin']);
    await refused(() => as(A, `insert into public.channels(organization_id,prospect_id,kind,value) values($1,$2,'phone',$3)`, [org, pr, MOBILE]), /channels_no_contact_data/, 'phone channel');
    await refused(() => as(A, `insert into public.channels(organization_id,prospect_id,kind,value) values($1,$2,'email',$3)`, [org, pr, MAIL]), /channels_no_contact_data/, 'e-mail channel');
    await refused(() => as(A, `insert into public.channels(organization_id,prospect_id,kind,value) values($1,$2,'form',$3)`, [org, pr, `https://cds.example/?tel=${MOBILE.replace(/ /g, '')}`]), /channels_no_contact_data/, 'a number hidden in a channel value');
  });
  await check('WRITES: every later write is masked, whatever the path (analysis RPC, a member, a privileged write)', async () => {
    const saved = (await as(A, `select public.save_discovery_observations($1,$2::jsonb) r`, [pr, JSON.stringify([{ criterion: 'contact', observation_type: 'PHONE_RAW', claim: `Numéro ${MOBILE}`, value: true, status: 'OBSERVED',
      source_url: 'https://cds.example/mentions', source_title: `Mentions ${MAIL}`, source_excerpt: `Tél. ${FIXED}`, source_type: 'official_website', confidence: .8,
      collected_at: new Date().toISOString(), expires_at: new Date(Date.now() + 864e5).toISOString(), content_hash: 'h3' }])])).rows[0].r;
    assert.ok(saved);
    const o = await one(`select observation_type,claim,source_title,source_excerpt,evidence_id from public.prospect_observations where content_hash='h3'`);
    assert.equal(o.observation_type, 'PHONE_PUBLISHED'); assert.equal(o.source_excerpt, 'Tél. [numéro masqué]'); assert.equal(o.source_title, 'Mentions [e-mail masqué]');
    assert.equal((await one(`select excerpt from public.evidence where id=$1`, [o.evidence_id])).excerpt, 'Tél. [numéro masqué]', 'the evidence the RPC wrote');
    const typed = (await as(A, `insert into public.evidence(organization_id,prospect_id,criterion,value,status,source_url,excerpt) values($1,$2,'contact',true,'NOT_VERIFIED','https://cds.example/a',$3) returning excerpt`, [org, pr, `Écrire à ${MAIL}`])).rows[0];
    assert.equal(typed.excerpt, 'Écrire à [e-mail masqué]');
    await owner(A, `insert into public.discovery_results(organization_id,project_id,discovery_run_id,company_name,phone,source_url,provider,normalized_payload,dedupe_key,dedupe_status)
      values($1,$2,$3,'CDS 2',$4,'https://cds2.example','fixture',$5::jsonb,'k2','unique')`, [org, proj, run, FIXED, JSON.stringify({ phone: FIXED })]);
    for (const t of ['prospect_observations', 'evidence', 'discovery_results']) assert.equal(await leaks(t), 0, t);
  });
  await check('SUPPRESSIONS: every refusal is kept as an unreadable key that still blocks the address', async () => {
    const rows = (await sql(`select email from public.outreach_suppressions`)).rows;
    assert.equal(rows.length, 1); assert.match(rows[0].email, /^sha256:[0-9a-f]{64}$/); assert.ok(!rows[0].email.includes('claire'));
    assert.equal((await service(`select public.outreach_is_suppressed(' Claire@Hotel.example ') s`)).rows[0].s, true, 'still blocked');
    assert.equal((await service(`select public.outreach_is_suppressed('autre@hotel.example') s`)).rows[0].s, false);
    await sql(`insert into public.outreach_suppressions(email,reason) values('CLAIRE@hotel.example','HARD_BOUNCE') on conflict(email) do nothing`);
    await sql(`insert into public.outreach_suppressions(email,reason) values('zoe@zulu.example','OPT_OUT')`);
    assert.equal((await one(`select count(*)::int n from public.outreach_suppressions where email !~ '^sha256:'`)).n, 0, 'a new refusal is keyed too');
    assert.equal((await one(`select count(*)::int n from public.outreach_suppressions`)).n, 2, 'the same address is one refusal');
  });
  await check('PATTERNS: the database masks exactly like the application (src/domain/contact-mask.ts)', async () => {
    const corpus = [`Tél : ${MOBILE}`, FIXED, '0033 6 12 34 56 78', '05.56.00.11.22', `<${MAIL}>`, 'SIRET 82979126800016', 'SIREN 829 791 268', U(9), 'Créée le 2017-05-01, 120 salariés',
      'Réf. A0612345678', 'Contactez-nous au 0556001122.', 'n° 0612345678901'];
    for (const t of corpus) assert.equal((await one(`select prospectos_private.mask_contacts($1) m`, [t])).m, maskContacts(t), t);
  });
} catch (e) {
  results.push(['SETUP', 'FAIL', String(e?.message ?? e).split('\n')[0].slice(0, 300)]);
}

for (const [n, s, d] of results) console.log(`${s} ${n}${d ? ' — ' + d : ''}`);
const failed = results.filter(r => r[1] !== 'PASS');
if (process.env.WITHOUT_065) {
  if (!failed.length) { console.log('WITHOUT_065: every check passed — the test does not depend on the migration'); process.exit(1); }
  console.log(`WITHOUT_065: ${failed.length} check(s) fail as expected`);
  process.exit(0);
}
if (failed.length) process.exit(1);
console.log(`${results.length} checks passed`);
