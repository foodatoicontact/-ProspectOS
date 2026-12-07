// Migration 077 — « Votre cible » (owner decisions, 7 Dec. 2026):
//  - watch_preview gains `total`: each company once, whatever the number of events it appears in; per-event counts unchanged;
//  - the public demo link shows « Votre cible » read-only through public.read_demo_target(token hash): anonymous access ONLY
//    through the link's token, which expires with the link; counts only — never a company list, a SIREN or a name;
//    an expired, revoked or unknown token returns nothing; a visitor without a token cannot call the counting function;
//  - every creation or change of the watch profile is audited in the author's name, with the old and the new version;
//  - admin_activation: targets proposed / confirmed over the period (accounts, test accounts left out).
// WITHOUT_077=1 runs the checks without the migration: they must fail.
import { strict as assert } from 'node:assert';
import { readFile, readdir } from 'node:fs/promises';
import { createHash } from 'node:crypto';
import { PGlite } from '@electric-sql/pglite';

const db = new PGlite();
const sql = (t, p = []) => db.query(t, p);
async function as(user, text, params = []) {
  await sql('reset role');
  await sql("select set_config('request.jwt.claim.sub', $1, false)", [user && user !== 'service' ? user : '']);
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
const B = '00000000-0000-4000-8000-000000000002';
const ADMIN = '00000000-0000-4000-8000-000000000003';
const hash = t => createHash('sha256').update(t).digest('hex');

try {
  await db.exec(`create role anon nologin;create role authenticated nologin;create role service_role nologin bypassrls;create schema auth;
    create table auth.users(id uuid primary key,email text,email_confirmed_at timestamptz,raw_user_meta_data jsonb not null default '{}'::jsonb);
    create function auth.uid() returns uuid language sql stable as $$ select nullif(current_setting('request.jwt.claim.sub',true),'')::uuid $$;
    grant usage on schema auth,public to anon,authenticated,service_role;grant execute on function auth.uid() to anon,authenticated,service_role;`);
  await db.exec(await readFile(new URL('../db/schema.sql', import.meta.url), 'utf8'));
  const files = (await readdir(new URL('../db/migrations/', import.meta.url))).filter(f => f.endsWith('.sql')).sort()
    .filter(f => !(process.env.WITHOUT_077 && f.startsWith('077_')));
  for (const f of files) await db.exec(await readFile(new URL(`../db/migrations/${f}`, import.meta.url), 'utf8'));

  for (const [u, plan] of [[A, 'BETA'], [B, 'BETA'], [ADMIN, 'INTERNAL']]) {
    await sql(`insert into auth.users(id,email,email_confirmed_at) values($1,$2,now())`, [u, `${u.slice(-1)}@exemple.test`]);
    await sql(`insert into public.account_entitlements(user_id,plan,status,starts_at,expires_at,updated_at) values($1,$2,'ACTIVE',now()-interval '1 day',now()+interval '30 days',now())`, [u, plan]);
  }
  const org = (await as(A, `select public.create_organization('A') id`)).rows[0].id;
  const orgB = (await as(B, `select public.create_organization('B') id`)).rows[0].id;
  const project = (await sql(`insert into public.projects(organization_id,name) values($1,'Projet A') returning id`, [org])).rows[0].id;
  const bare = (await sql(`insert into public.projects(organization_id,name) values($1,'Sans profil') returning id`, [org])).rows[0].id;

  // Public data: one company moved AND was taken over (counts once in the total); one moved only; one opposed; one sole trader;
  // one outside the zone.
  const company = (siren, naf, dep, { individual = false, opposition = false } = {}) => sql(`insert into public.company_cache(siren,name,naf,legal_form,active,individual,opposition,department,commune,fetched_at,expires_at)
    values($1,case when $3 then null else 'SOCIETE '||$1 end,$2,'5710',true,$3,$4,$5,'Cesson',now(),now()+interval '30 days')`, [siren, naf, individual, opposition, dep]);
  await company('111111111', '56.10A', '77');
  await company('222222222', '56.10A', '77');
  await company('333333333', '56.10A', '77', { opposition: true });
  await company('444444444', '56.10A', '77', { individual: true });
  await company('555555555', '56.10A', '13');
  const today = new Date().toISOString().slice(0, 10);
  let n = 0;
  const ev = (siren, kind, dep) => sql(`insert into public.public_events(source,source_id,kind,siren,name,published_on,department,commune,postal_code,source_url)
    values('bodacc',$1,$2,$3,'SOCIETE '||$3,$4,$5,'Cesson','77240','https://www.bodacc.fr/annonce/'||$1)`, [`A${++n}`, kind, siren, today, dep]);
  await ev('111111111', 'TRANSFERT_SIEGE', '77');
  await ev('111111111', 'VENTE_FONDS', '77');
  await ev('222222222', 'TRANSFERT_SIEGE', '77');
  await ev('333333333', 'TRANSFERT_SIEGE', '77');
  await ev('444444444', 'TRANSFERT_SIEGE', '77');
  await ev('555555555', 'TRANSFERT_SIEGE', '13');

  const preview = () => as(A, `select public.watch_preview($1,$2,$3,$4,$5,$6,30) r`, [project, ['56.10'], ['77'], [], [], ['TRANSFERT', 'REPRISE']]).then(r => r.rows[0].r);

  await check('total: each company once (moved AND taken over → 1); the per-event counts are unchanged', async () => {
    const r = await preview();
    assert.equal(r.events.TRANSFERT.contactable, 2);
    assert.equal(r.events.TRANSFERT.opposed_hidden, 1);
    assert.equal(r.events.REPRISE.contactable, 1);
    assert.equal(r.total, 2, 'the sum of the events would say 3');
    assert.deepEqual(Object.keys(r).sort(), ['days', 'events', 'total']);
  });
  await check('watch_preview: still members only (anon refused, another organization refused)', async () => {
    await refused(() => as(undefined, `select public.watch_preview($1,$2,$3,$4,$5,$6,30) r`, [project, [], ['77'], [], [], ['TRANSFERT']]), /permission denied/i, 'anon');
    await refused(() => as(B, `select public.watch_preview($1,$2,$3,$4,$5,$6,30) r`, [project, [], ['77'], [], [], ['TRANSFERT']]), /Project access required/i, 'another organization');
  });
  await check('the counting function: nobody calls it directly (anon, authenticated, service_role)', async () => {
    for (const who of [undefined, A, 'service']) {
      await refused(() => as(who, `select prospectos_private.watch_counts('{}','{77}','{}','{}','{TRANSFERT}',30)`), /permission denied/i, `watch_counts as ${who ?? 'anon'}`);
    }
  });

  // The profile, written by A (the audit must name A).
  const zone = { departments: ['77'], communes: [], postal_codes: [], radius_km: 30, centre_label: 'Annet-sur-Marne' };
  const targets = [{ key: 'restaurants', naf: ['56.10'] }];
  await as(A, `insert into public.watch_profiles(project_id,organization_id,source,table_version,trade_key,targets,zone,events)
    values($1,$2,'SITE','2026-12-07','securite-incendie',$3,$4,'{TRANSFERT,REPRISE}')`, [project, org, JSON.stringify(targets), JSON.stringify(zone)]);

  await check('audit: the creation is recorded in the author\'s name, with the new version', async () => {
    const r = (await sql(`select organization_id,actor_id,payload from public.events where kind='watch_profile.saved' order by created_at`)).rows;
    assert.equal(r.length, 1);
    assert.equal(r[0].actor_id, A); assert.equal(r[0].organization_id, org);
    assert.equal(r[0].payload.operation, 'insert'); assert.equal(r[0].payload.old, null);
    assert.equal(r[0].payload.new.trade_key, 'securite-incendie'); assert.deepEqual(r[0].payload.new.events, ['TRANSFERT', 'REPRISE']);
  });
  await check('audit: a change is recorded with the old and the new version; the record cannot be altered', async () => {
    await as(A, `update public.watch_profiles set events='{TRANSFERT}',updated_at=now() where project_id=$1`, [project]);
    const r = (await sql(`select actor_id,payload from public.events where kind='watch_profile.saved' order by created_at,payload->>'operation'`)).rows;
    assert.equal(r.length, 2);
    const u = r.find(x => x.payload.operation === 'update');
    assert.equal(u.actor_id, A);
    assert.deepEqual(u.payload.old.events, ['TRANSFERT', 'REPRISE']); assert.deepEqual(u.payload.new.events, ['TRANSFERT']);
    await refused(() => sql(`update public.events set payload='{}' where kind='watch_profile.saved'`), /./, 'the audit record changed');
    await as(A, `update public.watch_profiles set events='{TRANSFERT,REPRISE}',updated_at=now() where project_id=$1`, [project]);
  });

  // Demo links: valid, expired, revoked, another project without a profile.
  const share = async (token, proj, expires, revoked = false) => sql(`insert into public.demo_shares(organization_id,project_id,created_by,token_hash,expires_at,revoked_at)
    values($1,$2,$3,$4,$5,$6)`, [org, proj, A, hash(token), expires, revoked ? new Date().toISOString() : null]);
  const future = new Date(Date.now() + 7 * 864e5).toISOString(), past = new Date(Date.now() - 864e5).toISOString();
  await share('valid-token', project, future);
  await share('expired-token', project, past);
  await share('revoked-token', project, future, true);
  await share('bare-token', bare, future);
  const target = (who, token) => as(who, `select public.read_demo_target($1) r`, [token === null ? null : hash(token)]).then(r => r.rows[0].r);

  await check('demo link, valid token: the identification and the counts per event and total — no company, no SIREN, no name', async () => {
    const r = await target('service', 'valid-token');
    assert.equal(r.trade_key, 'securite-incendie');
    assert.deepEqual(r.targets, ['restaurants']);
    assert.deepEqual(r.events, ['TRANSFERT', 'REPRISE']);
    assert.deepEqual(r.zone, { departments: ['77'], radius_km: 30, centre_label: 'Annet-sur-Marne' });
    assert.deepEqual(r.counts, { TRANSFERT: 2, REPRISE: 1 });
    assert.equal(r.total, 2); assert.equal(r.days, 30);
    assert.deepEqual(Object.keys(r).sort(), ['counts', 'days', 'events', 'table_version', 'targets', 'total', 'trade_key', 'zone']);
    const text = JSON.stringify(r);
    assert.doesNotMatch(text, /\d{9}/, 'no SIREN'); assert.doesNotMatch(text, /SOCIETE/, 'no company name');
    assert.doesNotMatch(text, /naf|siren|name|commune|postal/i, 'no company field, no commune list');
  });
  await check('demo link: an expired, revoked or unknown token, no token, or a link without a profile → nothing', async () => {
    for (const t of ['expired-token', 'revoked-token', 'unknown-token', null, 'bare-token']) assert.equal(await target('service', t), null, String(t));
  });
  await check('demo link: a visitor (anon) or a signed-in user cannot call it — only the server, after reading the token', async () => {
    await refused(() => target(undefined, 'valid-token'), /permission denied/i, 'anon');
    await refused(() => target(B, 'valid-token'), /permission denied/i, 'another account');
    await refused(() => target(A, 'valid-token'), /permission denied/i, 'even the owner (the app reads its own profile elsewhere)');
  });

  // Cockpit tile: product events as the app writes them (no actor), A proposed and confirmed, B proposed only.
  const product = (o, kind) => sql(`insert into public.events(organization_id,prospect_id,actor_id,kind,payload) values($1,null,null,$2,'{"schema":1}')`, [o, `product.${kind}`]);
  await product(org, 'cible_proposee'); await product(org, 'cible_proposee'); await product(org, 'cible_confirmee');
  await product(orgB, 'cible_proposee');
  await check('cockpit: targets proposed / confirmed over the period, by account; proposed without confirming', async () => {
    const r = (await as(ADMIN, `select public.admin_activation(30) r`)).rows[0].r;
    assert.equal(r.targets_proposed, 2); assert.equal(r.targets_confirmed, 1); assert.equal(r.targets_proposed_not_confirmed, 1);
    assert.ok(r.target_measure_from);
    // A test account is left out, like the other indicators.
    await sql(`insert into prospectos_private.test_accounts(organization_id) values($1)`, [orgB]);
    const t = (await as(ADMIN, `select public.admin_activation(30) r`)).rows[0].r;
    assert.equal(t.targets_proposed, 1); assert.equal(t.targets_proposed_not_confirmed, 0);
    await sql(`delete from prospectos_private.test_accounts where organization_id=$1`, [orgB]);
  });
  await check('cockpit: refused to a non-administrator', async () => {
    await refused(() => as(A, `select public.admin_activation(30) r`), /Admin access required/i, 'a customer');
    await refused(() => as(undefined, `select public.admin_activation(30) r`), /permission denied/i, 'anon');
  });
} catch (e) {
  results.push(['SETUP', 'FAIL', String(e?.message ?? e).split('\n')[0].slice(0, 300)]);
}
for (const [n, s, m] of results) console.log(`${s} ${n}${m ? ' — ' + m : ''}`);
const failed = results.filter(r => r[1] === 'FAIL').length;
console.log(`\n${results.length - failed}/${results.length} passed`);
process.exit(failed ? 1 : 0);
