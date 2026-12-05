// Migration 066 — a WhatsApp link that carries a number is a phone number (owner decision of 5 Dec. 2026), on real
// PostgreSQL (PGlite) with the full chain. Links stored before are masked (a confirmed evidence keeps its confirmation),
// every later write is masked, a channel can no longer carry one; a link without a number and identifiers stay intact.
// WITHOUT_066=1 runs the checks without the migration: they must fail.
import { strict as assert } from 'node:assert';
import { readFile, readdir } from 'node:fs/promises';
import { PGlite } from '@electric-sql/pglite';
import { maskContacts, WHATSAPP_RE } from '../src/domain/contact-mask.ts';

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

const WA = 'https://wa.me/33612345678', WA2 = 'https://api.whatsapp.com/send?phone=%2B33612345678&text=Bonjour', WA_NO_NUMBER = 'https://wa.me/message/CDSRENO';
const hasWa = t => new RegExp(WHATSAPP_RE.source, 'i').test(t) || t.includes('612345678');
const leaks = async table => (await sql(`select to_jsonb(t)::text j from public.${table} t`)).rows.filter(r => hasWa(r.j)).length;

try {
  await db.exec(`create role anon nologin;create role authenticated nologin;create role service_role nologin bypassrls;create schema auth;
    create table auth.users(id uuid primary key,email text,email_confirmed_at timestamptz,raw_user_meta_data jsonb not null default '{}'::jsonb);
    create function auth.uid() returns uuid language sql stable as $$ select nullif(current_setting('request.jwt.claim.sub',true),'')::uuid $$;
    grant usage on schema auth,public to anon,authenticated,service_role;grant execute on function auth.uid() to anon,authenticated,service_role;`);
  await db.exec(await readFile(new URL('../db/schema.sql', import.meta.url), 'utf8'));
  const all = (await readdir(new URL('../db/migrations/', import.meta.url))).filter(f => f.endsWith('.sql')).sort();
  assert.ok(all.includes('066_whatsapp_links_masked.sql'), 'migration 066 present');
  // Everything before 066 (065 included: its masking did not know WhatsApp links), then the data 066 must mask, then 066.
  for (const f of all.filter(f => f < '066_')) await db.exec(await readFile(new URL(`../db/migrations/${f}`, import.meta.url), 'utf8'));
  await db.exec(`alter table auth.users add column if not exists last_sign_in_at timestamptz;alter table auth.users add column if not exists created_at timestamptz not null default now();`);
  await sql('grant usage on schema prospectos_private to service_role');

  const A = U(1);
  await sql(`insert into auth.users(id,email,email_confirmed_at,last_sign_in_at) values($1,'a@exemple.test',now(),now())`, [A]);
  await sql(`insert into public.account_entitlements(user_id,plan,status,starts_at,expires_at,updated_at) values($1,'BETA','ACTIVE',now()-interval '1 day',now()+interval '10 days',now())`, [A]);
  const org = (await as(A, `select public.create_organization('Org A') id`)).rows[0].id;
  const proj = (await as(A, `insert into public.projects(organization_id,name) values($1,'Projet') returning id`, [org])).rows[0].id;
  await owner(A, `insert into public.icps(organization_id,project_id,criteria) values($1,$2,$3::jsonb) on conflict(project_id) do update set criteria=excluded.criteria`, [org, proj, JSON.stringify([{ key: 'contact', label: 'Canal de contact documenté', weight: 10 }])]);
  const pr = (await as(A, `insert into public.prospects(organization_id,project_id,name,website,siren) values($1,$2,'CDS SARL','https://cds.example','829791268') returning id`, [org, proj])).rows[0].id;
  const line = `Écrivez-nous sur WhatsApp : ${WA} — SIRET 82979126800016`;
  const ev = (await owner(A, `insert into public.evidence(organization_id,prospect_id,criterion,value,status,source_url,excerpt,verified_by) values($1,$2,'contact',true,'VERIFIED','https://cds.example/contact',$3,$4) returning id`, [org, pr, line, A])).rows[0].id;
  await owner(A, `insert into public.prospect_observations(organization_id,prospect_id,criterion,observation_type,claim,value,status,source_url,source_title,source_excerpt,source_type,confidence,collected_at,expires_at,content_hash)
    values($1,$2,null,'GENERIC_KEYWORD_MATCH','Mot-clé trouvé',null,'OBSERVED','https://cds.example/','Accueil',$3,'official_website',.3,now(),now()+interval '90 days','h2')`, [org, pr, `Devis : ${WA2}`]);
  const run = (await owner(A, `insert into public.discovery_runs(organization_id,project_id,query,location,provider) values($1,$2,'maçon','Gironde','fixture') returning id`, [org, proj])).rows[0].id;
  await owner(A, `insert into public.discovery_results(organization_id,project_id,discovery_run_id,company_name,source_url,provider,raw_payload,normalized_payload,dedupe_key,dedupe_status)
    values($1,$2,$3,'CDS','https://cds.example','fixture',$4::jsonb,$5::jsonb,'k1','unique')`, [org, proj, run, JSON.stringify({ whatsapp: WA, ref: U(7) }), JSON.stringify({ name: 'CDS', links: [WA2, WA_NO_NUMBER] })]);
  for (const value of [WA, WA_NO_NUMBER])
    await owner(A, `insert into public.channels(organization_id,prospect_id,kind,value) values($1,$2,'whatsapp',$3)`, [org, pr, value]);

  if (!process.env.WITHOUT_066) await db.exec(await readFile(new URL('../db/migrations/066_whatsapp_links_masked.sql', import.meta.url), 'utf8'));

  await check('PURGE: no WhatsApp link with a number is left in observations, evidence, search results or channels', async () => {
    for (const t of ['prospect_observations', 'evidence', 'discovery_results', 'channels']) assert.equal(await leaks(t), 0, t);
    assert.match((await one(`select excerpt from public.evidence where id=$1`, [ev])).excerpt, /WhatsApp : \[numéro masqué\] — SIRET 82979126800016$/);
  });
  await check('PURGE: the confirmed evidence keeps its confirmation; identifiers and a link without a number stay', async () => {
    const e = await one(`select status,verified_by from public.evidence where id=$1`, [ev]);
    assert.equal(e.status, 'VERIFIED'); assert.equal(e.verified_by, A);
    const d = await one(`select raw_payload,normalized_payload from public.discovery_results`);
    assert.equal(d.raw_payload.ref, U(7)); assert.equal(d.normalized_payload.links[1], WA_NO_NUMBER);
    assert.equal((await one(`select siren from public.prospects where id=$1`, [pr])).siren, '829791268');
  });
  await check('CHANNELS: the WhatsApp channel with a number is gone, the one without stays; none can be recorded again', async () => {
    assert.deepEqual((await sql(`select value from public.channels order by value`)).rows.map(r => r.value), [WA_NO_NUMBER]);
    for (const value of [WA, 'wa.me/0612345678', 'https://api.whatsapp.com/send/?phone=33612345678'])
      await refused(() => owner(A, `insert into public.channels(organization_id,prospect_id,kind,value) values($1,$2,'whatsapp',$3)`, [org, pr, value]), /channels_no_contact_data/, value);
  });
  await check('WRITES: a later write carrying a WhatsApp number is masked', async () => {
    const o = await one(`insert into public.prospect_observations(organization_id,prospect_id,criterion,observation_type,claim,value,status,source_url,source_title,source_excerpt,source_type,confidence,collected_at,expires_at,content_hash)
      values($1,$2,null,'GENERIC_KEYWORD_MATCH','x',null,'OBSERVED','https://cds.example/','Accueil',$3,'official_website',.3,now(),now()+interval '90 days','h9') returning source_excerpt`, [org, pr, `WhatsApp ${WA}`]);
    assert.equal(o.source_excerpt, 'WhatsApp [numéro masqué]');
  });
  await check('PATTERNS: the database masks exactly like the application (src/domain/contact-mask.ts)', async () => {
    const corpus = [WA, WA2, WA_NO_NUMBER, 'wa.me/+33612345678?text=Bonjour', 'WA.ME/0612345678', 'whatsapp://send?phone=612345678', 'https://api.whatsapp.com/send/?text=a&phone=33612345678',
      `"${WA}"`, '06 12 34 56 78', 'jean.dupont@entreprise.example', 'SIRET 82979126800016', U(9), 'https://wa.me/', 'Réf. A0612345678'];
    for (const t of corpus) assert.equal((await one(`select prospectos_private.mask_contacts($1) m`, [t])).m, maskContacts(t), t);
  });
} catch (e) {
  results.push(['SETUP', 'FAIL', String(e?.message ?? e).split('\n')[0].slice(0, 300)]);
}

for (const [n, s, d] of results) console.log(`${s} ${n}${d ? ' — ' + d : ''}`);
const failed = results.filter(r => r[1] !== 'PASS');
if (process.env.WITHOUT_066) {
  if (!failed.length) { console.log('WITHOUT_066: every check passed — the test does not depend on the migration'); process.exit(1); }
  console.log(`WITHOUT_066: ${failed.length} check(s) fail as expected`);
  process.exit(0);
}
if (failed.length) process.exit(1);
console.log(`${results.length} checks passed`);
