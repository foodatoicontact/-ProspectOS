// Migration 087 — the demo link « Aujourd'hui » (owner decisions of 13 Dec. 2026), on real PostgreSQL (PGlite) with the full
// chain of migrations:
//   · read_demo_today is server-only; it answers NULL for an unknown, expired, revoked or 'list' token, and a 'today' token is
//     refused by read_demo_share and by the copy after sign-up (claim);
//   · it returns ONE project's pending recommendations as Today shows them, without writing anything, and nothing of
//     another organization; no phone, no e-mail, no person;
//   · a 'today' link lasts 7 days at most (the database refuses more);
//   · the journal of openings holds the date and time only, append-only;
//   · the three cockpit functions refuse an ordinary account; an administrator creates, lists (with the openings) and revokes;
//     a revoked link reads NULL at once.
// WITHOUT_087=1 runs the checks without the migration: they must fail.
import { strict as assert } from 'node:assert';
import { createHash } from 'node:crypto';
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
  let out; try { await op(); out = null; } catch (e) { out = String(e?.message); }
  if (out === null) throw new Error(`BYPASS: ${what} was accepted`);
  if (!pattern.test(out)) throw new Error(`${what}: refused for the wrong reason (${out})`);
}
const hash = t => createHash('sha256').update(t).digest('hex');
const A = '00000000-0000-4000-8000-0000000000a1', B = '00000000-0000-4000-8000-0000000000b1', K = '00000000-0000-4000-8000-0000000000c1';
const ZONE = { departments: ['77'], communes: [], postal_codes: [], radius_km: 30 };

try {
  await db.exec(`create role anon nologin;create role authenticated nologin;create role service_role nologin bypassrls;create schema auth;
    create table auth.users(id uuid primary key,email text,email_confirmed_at timestamptz,raw_user_meta_data jsonb not null default '{}'::jsonb);
    create function auth.uid() returns uuid language sql stable as $$ select nullif(current_setting('request.jwt.claim.sub',true),'')::uuid $$;
    grant usage on schema auth,public to anon,authenticated,service_role;grant execute on function auth.uid() to anon,authenticated,service_role;`);
  await db.exec(await readFile(new URL('../db/schema.sql', import.meta.url), 'utf8'));
  const files = (await readdir(new URL('../db/migrations/', import.meta.url))).filter(f => f.endsWith('.sql')).sort()
    .filter(f => !(process.env.WITHOUT_087 && f.startsWith('087_')));
  assert.ok(process.env.WITHOUT_087 || files.includes('087_demo_today_link.sql'), 'migration 087 present');
  for (const f of files) await db.exec(await readFile(new URL(`../db/migrations/${f}`, import.meta.url), 'utf8'));

  for (const u of [A, B, K]) {
    await sql(`insert into auth.users(id,email,email_confirmed_at) values($1,$2,now())`, [u, `${u.slice(-2)}@exemple.test`]);
    await sql(`insert into public.account_entitlements(user_id,plan,status,starts_at,expires_at,updated_at) values($1,$2,'ACTIVE',now()-interval '1 day',now()+interval '30 days',now())`, [u, u === K ? 'INTERNAL' : 'BETA']);
  }
  const orgA = (await as(A, `select public.create_organization('Org A') id`)).rows[0].id;
  const orgB = (await as(B, `select public.create_organization('Org B') id`)).rows[0].id;
  const project = async (u, o, name) => (await as(u, `insert into public.projects(organization_id,name) values($1,$2) returning id`, [o, name])).rows[0].id;
  const demo = await project(A, orgA, 'Démo incendie 77'), foreign = await project(B, orgB, 'Projet de B');
  await as(A, `insert into public.watch_profiles(project_id,organization_id,source,table_version,trade_key,targets,zone,events) values($1,$2,'QUESTIONS','v2','securite-incendie',$4::jsonb,$3::jsonb,array['TRANSFERT'])`,
    [demo, orgA, JSON.stringify(ZONE), JSON.stringify([{ key: 'restaurants', naf: ['56.10'] }])]);
  // Seeding only: the guards on automatic proofs and recommendations are left aside while the fixtures are written.
  await sql(`set session_replication_role=replica`);
  let k = 0;
  const lead = async (o, p, name, { action = 'CONTACT', state = 'PENDING', expires = "now()+interval '20 days'", snoozed = null } = {}) => {
    const n = ++k, nid = `B2026${String(n).padStart(6, '0')}`, url = `https://www.bodacc.fr/pages/annonces-commerciales-detail/?q.id=id:${nid}`;
    const pid = (await sql(`insert into public.prospects(organization_id,project_id,name,website,siren) values($1,$2,$3,'https://x.example',$4) returning id`, [o, p, name, String(380000000 + n)])).rows[0].id;
    await sql(`insert into public.signals(organization_id,project_id,prospect_id,provider,signal_type,title,excerpt,source_url,source_type,event_date,observed_at,confidence,content_hash,event_key,status,reviewed_by,reviewed_at)
      values($1,$2,$3,'bodacc','new_site','Transfert','Transfert du siège ${n}',$4,'legal_announcement',current_date-3,now(),1,$5,$6,'VERIFIED',$7,now())`, [o, p, pid, url, String(n).padStart(64, '0'), `bodacc:${nid}`, o === orgA ? A : B]);
    const e = (await sql(`insert into public.public_events(source,source_id,kind,siren,name,published_on,department,commune,postal_code,source_url) values('bodacc',$1,'TRANSFERT_SIEGE',$2,$3,current_date-3,'77','Serris','77700',$4) returning id`,
      [nid, String(380000000 + n), name, url])).rows[0].id;
    await sql(`insert into public.transfer_origins(public_event_id,siren,status,source,commune,postal_code,department,source_url,source_notice_id,source_published_on) values($1,$2,'FOUND','BODACC_HISTORY','Drancy','93700','93','https://www.bodacc.fr/y','A2025000001',current_date-400)`, [e, String(380000000 + n)]);
    await sql(`insert into public.evidence(organization_id,prospect_id,criterion,value,status,source_url,excerpt,observed_at,verification_method,verification_rule)
      values($1,$2,'activity',true,'VERIFIED',$3,'activité principale (code NAF) : 56.10A — Restauration',now(),'AUTO_OFFICIAL','OFFICIAL_NOTICE_V1')`, [o, pid, url]);
    const explanation = { why_this_account: [], why_now: [{ text: 'Transfert', refs: [{ kind: 'signal', source_url: url }] }], why_this_action: [], inferred: [], unknown: [] };
    await sql(`insert into public.nba_actions(organization_id,project_id,prospect_id,recommended_action,rule,state,opportunity_score,fit_score,fit_basis,intent_score,timing_score,freshness_score,
      evidence_quality_score,scores,target,explanation,fingerprint,config_version,computed_at,expires_at,primary_kind,primary_signal_type,signal_age_days,snoozed_until)
      values($1,$2,$3,$4,'CONTACT_RULE',$5,80,70,'verified',60,60,60,60,'{}'::jsonb,'{}'::jsonb,$6::jsonb,$7,'v1.6',now()-interval '2 days',${expires},'signal','TRANSFERT_SIEGE',3,${snoozed ?? 'null'})`,
      [o, p, pid, action, state, JSON.stringify(explanation), `fp-${n}`]);
    return { pid, nid };
  };
  const l1 = await lead(orgA, demo, 'PREMIERE SAS');
  await lead(orgA, demo, 'SECONDE SAS', { action: 'WATCH' });
  await lead(orgA, demo, 'DEJA FAITE', { state: 'DONE' });
  await lead(orgA, demo, 'PERIMEE', { expires: "now()-interval '1 day'" });
  await lead(orgA, demo, 'REVEILLEE', { state: 'SNOOZED', snoozed: "now()-interval '1 hour'" });
  await lead(orgB, foreign, 'SECRET DE B');
  await sql(`set session_replication_role=origin`);

  const shareRow = async (kind, token, { project = demo, org = orgA, days = 7 } = {}) =>
    sql(`insert into public.demo_shares(organization_id,project_id,created_by,token_hash,expires_at,kind) values($1,$2,$3,$4,now()+make_interval(days=>$5::int),$6) returning id`,
      [org, project, A, hash(token), days, kind]);
  const read = token => as('service', `select public.read_demo_today($1,false) r`, [hash(token)]).then(r => r.rows[0].r);

  await check('a « today » link reads ONE project\'s pending rows as Today shows them — nothing of B, nothing written', async () => {
    await shareRow('today', 'tok-today-1');
    const before = (await sql(`select count(*)::int n, max(updated_at) u from public.nba_actions`)).rows[0];
    const r = await read('tok-today-1');
    assert.equal(r.project.name, 'Démo incendie 77');
    assert.equal(r.trade_key, 'securite-incendie');
    const names = r.rows.map(x => x.prospects.name).sort();
    assert.deepEqual(names, ['PREMIERE SAS', 'REVEILLEE', 'SECONDE SAS']);
    assert.ok(r.rows.every(x => x.state === 'PENDING' && x.prospects.siren === 'known'));
    const text = JSON.stringify(r);
    assert.ok(!text.includes('SECRET DE B') && !text.includes(orgB), 'nothing of another organization');
    assert.ok(!/@|phone|telephone|email/i.test(text), 'no phone, no e-mail');
    assert.equal(r.transfers[l1.nid].former.commune, 'Drancy');
    assert.ok(r.evidence.some(e => /code NAF/.test(e.excerpt)));
    assert.equal(r.tenders, null, 'no tenders unless asked (BOAMP_WATCH_ENABLED off)');
    const after = (await sql(`select count(*)::int n, max(updated_at) u from public.nba_actions`)).rows[0];
    assert.deepEqual(after, before, 'read-only');
  });
  await check('with the BOAMP switch on, the zone\'s feed comes with it', async () => {
    const r = await as('service', `select public.read_demo_today($1,true) r`, [hash('tok-today-1')]).then(x => x.rows[0].r);
    assert.equal(r.tenders.supported, true);
  });
  await check('unknown, malformed, expired, revoked: NULL — and a « list » token is not a « today » one', async () => {
    assert.equal(await read('nope'), null);
    assert.equal((await as('service', `select public.read_demo_today('xyz',false) r`)).rows[0].r, null);
    await shareRow('today', 'tok-expired');
    await sql(`update public.demo_shares set created_at=now()-interval '5 days', expires_at=now()-interval '1 day' where token_hash=$1`, [hash('tok-expired')]);
    assert.equal(await read('tok-expired'), null);
    await shareRow('list', 'tok-list', { days: 14 });
    assert.equal(await read('tok-list'), null);
    assert.ok((await as('service', `select public.read_demo_share($1) r`, [hash('tok-list')])).rows[0].r, 'the list link still reads as a list');
    assert.equal((await as('service', `select public.read_demo_share($1) r`, [hash('tok-today-1')])).rows[0].r, null, 'a today link is never read as a list');
  });
  await check('a « today » link is never copied into an account (claim refused)', async () => {
    await refused(() => as(B, `select public.claim_demo_share($1)`, [hash('tok-today-1')]), /demo_share_invalid/, 'claiming a today link');
  });
  await check('server only: a browser (anon or signed in) cannot call read_demo_today', async () => {
    await refused(() => as(undefined, `select public.read_demo_today($1,false)`, [hash('tok-today-1')]), /permission denied/, 'anon');
    await refused(() => as(A, `select public.read_demo_today($1,false)`, [hash('tok-today-1')]), /permission denied/, 'the owner');
  });
  await check('7 days at most: the database refuses a longer « today » link', async () => {
    await refused(() => shareRow('today', 'tok-long', { days: 8 }), /demo_shares_today_7_days/, 'an 8-day today link');
  });
  await check('the journal of openings: date and time only, append-only, unreadable by a browser', async () => {
    await as('service', `select public.record_demo_share_view($1)`, [hash('tok-today-1')]);
    await as('service', `select public.record_demo_share_view($1)`, [hash('tok-today-1')]);
    const cols = (await sql(`select column_name from information_schema.columns where table_schema='public' and table_name='demo_share_opens' order by 1`)).rows.map(r => r.column_name);
    assert.deepEqual(cols, ['id', 'opened_at', 'share_id']);
    assert.equal((await sql(`select count(*)::int n from public.demo_share_opens`)).rows[0].n, 2);
    await refused(() => sql(`update public.demo_share_opens set opened_at=now()`), /append-only/, 'changing an opening');
    await refused(() => as(A, `select * from public.demo_share_opens`), /permission denied/, 'a browser reading the journal');
  });
  await check('cockpit: an ordinary account and a visitor are refused by the three functions', async () => {
    for (const u of [A, B]) {
      await refused(() => as(u, `select public.admin_demo_shares(100)`), /Admin access required/, 'list');
      await refused(() => as(u, `select public.admin_demo_today_create($1,$2)`, [demo, hash('x')]), /Admin access required/, 'create');
      await refused(() => as(u, `select public.admin_demo_share_revoke($1)`, [demo]), /Admin access required/, 'revoke');
    }
    await refused(() => as(undefined, `select public.admin_demo_shares(100)`), /permission denied|Admin access required/, 'anon');
  });
  await check('cockpit: the administrator creates (7 days), lists with the openings, revokes — NULL at the next opening', async () => {
    const s = (await as(K, `select public.admin_demo_today_create($1,$2) r`, [demo, hash('tok-admin')])).rows[0].r;
    assert.equal(s.kind, 'today');
    const days = (await sql(`select extract(epoch from expires_at-created_at)/86400 d from public.demo_shares where token_hash=$1`, [hash('tok-admin')])).rows[0].d;
    assert.ok(days > 6.99 && days <= 7, String(days));
    assert.ok(await read('tok-admin'));
    const list = (await as(K, `select public.admin_demo_shares(100) r`)).rows[0].r;
    const one = list.links.find(l => l.id === s.id);
    assert.ok(one && one.active && Array.isArray(one.opens));
    const opened = list.links.find(l => l.opens.length === 2);
    assert.ok(opened, 'the openings recorded above are listed');
    assert.deepEqual(Object.keys(opened.opens).length, 2);
    assert.ok(list.projects.some(p => p.id === demo) && !list.projects.some(p => p.id === foreign), 'only projects with a watch profile');
    assert.ok(!JSON.stringify(list).includes(hash('tok-admin')), 'no hash in the listing');
    await as(K, `select public.admin_demo_share_revoke($1)`, [s.id]);
    assert.equal(await read('tok-admin'), null, 'revoked: « Lien expiré ou invalide » at once');
    await refused(() => as(K, `select public.admin_demo_today_create($1,$2)`, [demo, 'not-a-hash']), /Invalid demo share/, 'a malformed hash');
  });
} catch (e) {
  results.push(['SETUP', 'FAIL', String(e?.message ?? e).split('\n')[0]]);
}
for (const [n, s, m] of results) console.log(`${s} ${n}${m ? ` — ${m}` : ''}`);
const failed = results.filter(r => r[1] === 'FAIL').length;
console.log(`\n${results.length - failed}/${results.length} passed`);
process.exit(failed ? 1 : 0);
