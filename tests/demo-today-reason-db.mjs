// Migration 098 — the reason to call on the demo link « Aujourd'hui » (owner decision of 22 Dec. 2026, option 1), on real
// PostgreSQL (PGlite) with the full chain of migrations:
//   · read_demo_today answers, in addition to 087, only the CONFIRMED event and its notice's address, for the shown companies;
//   · an expired, revoked or unknown link: NULL; a revoked confirmation: the event disappears; confirmed again: it is back;
//   · nothing of another project (same organization) nor of another organization, no company left out by the page;
//   · no person's name, no reason, no actor, no register record — even when the review holds them;
//   · a revoked confirmation takes the event off the page at once: the company is left out, its revoked proof is never quoted,
//     two signals of the same notice follow its latest review (second review, 26 Dec. 2026);
//   · still server-only; nothing is written; the rest of the function is 087's;
//   · the rollback (db/rollbacks/098_…) gives back 087's function, exactly.
// WITHOUT_098=1 runs the checks without the migration: they must fail.
import { strict as assert } from 'node:assert';
import { createHash } from 'node:crypto';
import { readFile, readdir } from 'node:fs/promises';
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
  let out; try { await op(); out = null; } catch (e) { out = String(e?.message); }
  if (out === null) throw new Error(`BYPASS: ${what} was accepted`);
  if (!pattern.test(out)) throw new Error(`${what}: refused for the wrong reason (${out})`);
}
const hash = t => createHash('sha256').update(t).digest('hex');
const A = '00000000-0000-4000-8000-0000000000a1', B = '00000000-0000-4000-8000-0000000000b1';
const DEF = `select pg_get_functiondef('public.read_demo_today(text,boolean)'::regprocedure) d`;
const read1 = f => readFile(new URL(`../${f}`, import.meta.url), 'utf8');

try {
  await db.exec(`create role anon nologin;create role authenticated nologin;create role service_role nologin bypassrls;create schema auth;
    create table auth.users(id uuid primary key,email text,email_confirmed_at timestamptz,raw_user_meta_data jsonb not null default '{}'::jsonb);
    create function auth.uid() returns uuid language sql stable as $$ select nullif(current_setting('request.jwt.claim.sub',true),'')::uuid $$;
    grant usage on schema auth,public to anon,authenticated,service_role;grant execute on function auth.uid() to anon,authenticated,service_role;`);
  await db.exec(await read1('db/schema.sql'));
  const files = (await readdir(new URL('../db/migrations/', import.meta.url))).filter(f => f.endsWith('.sql')).sort()
    .filter(f => !(process.env.WITHOUT_098 && f.startsWith('098_')));
  assert.ok(process.env.WITHOUT_098 || files.includes('098_demo_today_reason.sql'), 'migration 098 present');
  let before098 = null;
  for (const f of files) {
    if (f.startsWith('098_')) before098 = (await sql(DEF)).rows[0].d;
    await db.exec(await read1(`db/migrations/${f}`));
  }

  for (const u of [A, B]) {
    await sql(`insert into auth.users(id,email,email_confirmed_at) values($1,$2,now())`, [u, `${u.slice(-2)}@exemple.test`]);
    await sql(`insert into public.account_entitlements(user_id,plan,status,starts_at,expires_at,updated_at) values($1,'BETA','ACTIVE',now()-interval '1 day',now()+interval '30 days',now())`, [u]);
  }
  const orgA = (await as(A, `select public.create_organization('Org A') id`)).rows[0].id;
  const orgB = (await as(B, `select public.create_organization('Org B') id`)).rows[0].id;
  const project = async (u, o, name) => (await as(u, `insert into public.projects(organization_id,name) values($1,$2) returning id`, [o, name])).rows[0].id;
  const demo = await project(A, orgA, 'Démo boissons'), other = await project(A, orgA, 'Autre projet de A'), foreign = await project(B, orgB, 'Projet de B');
  await sql(`set session_replication_role=replica`);// seeding only
  let k = 0;
  const lead = async (o, p, name, type, { action = 'CONTACT', state = 'PENDING', excluded = false } = {}) => {
    const n = ++k, nid = `B2026${String(n).padStart(6, '0')}`, url = `https://www.bodacc.fr/pages/annonces-commerciales-detail/?q.id=id:${nid}`, who = o === orgA ? A : B;
    const pid = (await sql(`insert into public.prospects(organization_id,project_id,name,website,siren,registry_excluded_at,registry_exclusion) values($1,$2,$3,'https://x.example',$4,${excluded ? "now(),'OPPOSED'" : 'null,null'}) returning id`, [o, p, name, String(380000000 + n)])).rows[0].id;
    const sid = (await sql(`insert into public.signals(organization_id,project_id,prospect_id,provider,signal_type,title,excerpt,source_url,source_type,event_date,observed_at,confidence,content_hash,event_key,status,reviewed_by,reviewed_at)
      values($1,$2,$3,'bodacc','new_site','Annonce','Annonce ${n}',$4,'legal_announcement',current_date-3,now(),1,$5,$6,'VERIFIED',$7,now()) returning id`, [o, p, pid, url, String(n).padStart(64, '0'), `bodacc:${nid}`, who])).rows[0].id;
    await sql(`insert into public.nba_actions(organization_id,project_id,prospect_id,recommended_action,rule,state,opportunity_score,fit_score,fit_basis,intent_score,timing_score,freshness_score,
      evidence_quality_score,scores,target,explanation,fingerprint,config_version,computed_at,expires_at,primary_kind,primary_signal_type,signal_age_days)
      values($1,$2,$3,$4,'CONTACT_RULE',$5,80,70,'verified',60,60,60,60,'{}'::jsonb,'{}'::jsonb,$6::jsonb,$7,'v1.6',now()-interval '2 days',now()+interval '20 days','signal',$8,3)`,
      [o, p, pid, action, state, JSON.stringify({ why_this_account: [], why_now: [{ text: 'Annonce', refs: [{ kind: 'signal', source_url: url }] }], why_this_action: [], inferred: [], unknown: [] }), `fp-${n}`, type]);
    return { pid, sid, nid, url, o, p, who };
  };
  // What a real review holds: more than the page may say (a director, the reader's reason, the register's record).
  const review = async (l, action, event, revokes = null) => (await sql(`insert into public.notice_reviews(organization_id,project_id,prospect_id,signal_id,action,revokes,notice,registry,reason,actor_id) values($1,$2,$3,$4,$5,$6,$7::jsonb,$8::jsonb,$9,$10) returning id`,
    [l.o, l.p, l.pid, l.sid, action, revokes, action === 'CONFIRMED' ? JSON.stringify({ source_url: l.url, dirigeant: 'Jeanne DUPONT-SECRET' }) : null,
      action === 'CONFIRMED' ? JSON.stringify({ event, name: 'NOM-DU-REGISTRE', dirigeants: ['Jeanne DUPONT-SECRET'] }) : null, action === 'REVOKED' ? 'raison interne' : null, l.who])).rows[0].id;
  const created = await lead(orgA, demo, 'CREEE SAS', 'NEW_LOCATION'), bought = await lead(orgA, demo, 'REPRENEUR SARL', 'REPRISE_FONDS', { action: 'WATCH' });
  const bare = await lead(orgA, demo, 'SANS REVUE', 'NEW_LOCATION'), merged = await lead(orgA, demo, 'ABSORBANTE SA', 'FUSION');
  const moved = await lead(orgA, demo, 'PARTIE SA', 'TRANSFERT_SIEGE');
  const done = await lead(orgA, demo, 'DEJA FAITE', 'NEW_LOCATION', { state: 'DONE' }), opposed = await lead(orgA, demo, 'OPPOSEE', 'NEW_LOCATION', { excluded: true });
  const elsewhere = await lead(orgA, other, 'AUTRE PROJET', 'NEW_LOCATION'), secret = await lead(orgB, foreign, 'SECRET DE B', 'NEW_LOCATION');
  const c1 = await review(created, 'CONFIRMED', 'CREATION');await review(bought, 'CONFIRMED', 'REPRISE');await review(merged, 'CONFIRMED', 'FUSION');
  // The proof of a verification, as 076 writes it: listed by the review that made it.
  const proof = async (l, reviewId) => { const id = (await sql(`insert into public.evidence(organization_id,prospect_id,criterion,value,status,source_url,excerpt,observed_at,verification_method,verification_rule) values($1,$2,'intent',true,'VERIFIED',$3,'PREUVE DE '||$4,now(),'AUTO_OFFICIAL','OFFICIAL_NOTICE_V2') returning id`, [l.o, l.pid, l.url, l.nid])).rows[0].id; await sql(`update public.notice_reviews set evidence_ids=array[$2::uuid] where id=$1`, [reviewId, id]); return id; };
  const m1 = await review(moved, 'CONFIRMED', 'TRANSFERT');const mProof = await proof(moved, m1);
  for (const l of [done, opposed, elsewhere, secret]) await review(l, 'CONFIRMED', 'CREATION');
  await sql(`set session_replication_role=origin`);

  const share = (kind, token, days = 7, p = demo, o = orgA) => sql(`insert into public.demo_shares(organization_id,project_id,created_by,token_hash,expires_at,kind) values($1,$2,$3,$4,now()+make_interval(days=>$5::int),$6)`, [o, p, A, hash(token), days, kind]);
  const read = token => as('service', `select public.read_demo_today($1,false) r`, [hash(token)]).then(r => r.rows[0].r);
  await share('today', 'tok-1');

  const COUNT = `select (select count(*) from public.notice_reviews)::int a,(select max(updated_at) from public.nba_actions) b,(select sum(view_count) from public.demo_shares)::int c`;
  await check('a confirmed event and its notice, for the shown companies only — nothing else, nothing written', async () => {
    const before = (await sql(COUNT)).rows[0], r = await read('tok-1');
    assert.deepEqual(r.confirmations, [{ prospect_id: created.pid, event: 'CREATION', source_url: created.url }, { prospect_id: bought.pid, event: 'REPRISE', source_url: bought.url }]
      .sort((a, b) => a.prospect_id < b.prospect_id ? -1 : 1), 'not the one without a review, already done, opposed, absorbed, of another project or organization');
    assert.ok(r.rows.some(x => x.prospect_id === bare.pid), 'a company without a review keeps its card');
    assert.doesNotMatch(JSON.stringify(r), /DUPONT|NOM-DU-REGISTRE|raison interne|dirigeant|actor|SECRET DE B|AUTRE PROJET|OPPOSEE/);
    assert.deepEqual((await sql(COUNT)).rows[0], before, 'read-only');
  });
  await check('every other key is the one 087 returned; the function is 087’s but for the four additions of 098', async () => {
    assert.deepEqual(Object.keys(await read('tok-1')).sort(), ['confirmations', 'evidence', 'expires_at', 'project', 'rows', 'tenders', 'trade_key', 'transfers']);
    let now = (await sql(DEF)).rows[0].d;
    const cut = (from, to, put = '') => { const a = now.indexOf(from), b = now.indexOf(to, a); assert.ok(a > 0 && b > a, from); now = now.slice(0, a) + put + now.slice(b); };
    cut(',\n  -- 098: the latest', 'end $function$', ');\n'); cut(' -- 098: the companies', " -- The recommendations"); cut('\n withdrawn uuid[]', '\nbegin');
    now = now.replace(' and not (q.id=any(withdrawn))', '').replace(' and not (e.id=any(revoked_evidence))', '');
    assert.equal(now, before098);
  });
  await check('a revoked confirmation: the event disappears; confirmed again: it is back', async () => {
    await sql(`set session_replication_role=replica`);
    await review(created, 'REVOKED', null, c1);
    await sql(`set session_replication_role=origin`);
    const gone = await read('tok-1');
    assert.deepEqual(gone.confirmations.map(c => c.prospect_id), [bought.pid]);
    assert.ok(!JSON.stringify(gone).includes(created.pid), 'the company leaves the page: nothing is recomputed, nothing may say its event');
    await sql(`set session_replication_role=replica`);
    await review(created, 'CONFIRMED', 'CREATION');
    await sql(`set session_replication_role=origin`);
    const c = (await read('tok-1')).confirmations;
    assert.equal(c.filter(x => x.prospect_id === created.pid).length, 1, 'said once');
  });
  await check('a revoked move: neither its event nor its proof; verified again: only the new proof', async () => {
    const of = r => r.evidence.filter(e => e.prospect_id === moved.pid).map(e => e.excerpt);
    assert.equal(of(await read('tok-1')).length, 1);
    await sql(`set session_replication_role=replica`);
    const back = await review(moved, 'REVOKED', null, m1); await sql(`update public.notice_reviews set evidence_ids=array[$2::uuid] where id=$1`, [back, mProof]);
    await sql(`set session_replication_role=origin`);
    const gone = await read('tok-1'); assert.ok(!JSON.stringify(gone).includes(moved.pid)); assert.ok(gone.rows.some(x => x.prospect_id === bare.pid), 'the others stay');
    await sql(`set session_replication_role=replica`);
    const m2 = await review(moved, 'CONFIRMED', 'TRANSFERT'), p2 = await proof(moved, m2); await sql(`update public.evidence set excerpt='NOUVELLE PREUVE' where id=$1`, [p2]);
    await sql(`set session_replication_role=origin`);
    const again = await read('tok-1'); assert.ok(again.rows.some(x => x.prospect_id === moved.pid)); assert.deepEqual(of(again), ['NOUVELLE PREUVE'], 'the revoked proof is never quoted again');
    assert.ok(!again.confirmations.some(c => c.prospect_id === moved.pid), 'a move already says its event');
  });
  await check('one notice carried by two signals: its latest review decides', async () => {
    await sql(`set session_replication_role=replica`);
    const twin = (await sql(`insert into public.signals(organization_id,project_id,prospect_id,provider,signal_type,title,excerpt,source_url,source_type,event_date,observed_at,confidence,content_hash,event_key,status,reviewed_by,reviewed_at)
      select organization_id,project_id,prospect_id,provider,signal_type,title,excerpt,source_url,source_type,event_date,observed_at,confidence,$2,'bodacc:twin',status,reviewed_by,reviewed_at from public.signals where id=$1 returning id`, [bought.sid, 'f'.repeat(64)])).rows[0].id;
    const t1 = await review({ ...bought, sid: twin }, 'CONFIRMED', 'REPRISE'), t2 = await review({ ...bought, sid: twin }, 'REVOKED', null, t1);
    await sql(`set session_replication_role=origin`);
    assert.ok(!JSON.stringify(await read('tok-1')).includes(bought.pid));
    await sql(`set session_replication_role=replica`); await sql(`delete from public.notice_reviews where id=any($1)`, [[t2, t1]]); await sql(`delete from public.signals where id=$1`, [twin]); await sql(`set session_replication_role=origin`);
    assert.equal((await read('tok-1')).confirmations.filter(c => c.prospect_id === bought.pid).length, 1);
  });
  await check('an expired, revoked, unknown or « list » link: NULL', async () => {
    assert.ok((await read('tok-1')).confirmations.length, 'the live link does answer them');
    await share('today', 'tok-expired');
    await sql(`update public.demo_shares set created_at=now()-interval '5 days',expires_at=now()-interval '1 day' where token_hash=$1`, [hash('tok-expired')]);
    await share('today', 'tok-revoked');
    await sql(`update public.demo_shares set revoked_at=now() where token_hash=$1`, [hash('tok-revoked')]);
    await share('list', 'tok-list', 14);
    for (const t of ['tok-expired', 'tok-revoked', 'tok-list', 'nope']) assert.equal(await read(t), null, t);
  });
  await check('server only: neither a visitor nor the owner calls it from a browser', async () => {
    assert.ok('confirmations' in await read('tok-1'));
    await refused(() => as(undefined, `select public.read_demo_today($1,false)`, [hash('tok-1')]), /permission denied/, 'anon');
    await refused(() => as(A, `select public.read_demo_today($1,false)`, [hash('tok-1')]), /permission denied/, 'the owner');
    const acl = (await sql(`select proacl::text a,prosecdef d,proconfig::text c from pg_proc where oid='public.read_demo_today(text,boolean)'::regprocedure`)).rows[0];
    assert.ok(acl.d && /search_path=/.test(acl.c)); assert.doesNotMatch(acl.a, /anon|authenticated|[{,]=X/);
  });
  await check('the rollback gives back 087’s function exactly, twice in a row, and 098 applies again after it', async () => {
    const down = await read1('db/rollbacks/098_demo_today_reason.down.sql'), up = await read1('db/migrations/098_demo_today_reason.sql');
    await db.exec(down); await db.exec(down);
    assert.equal((await sql(DEF)).rows[0].d, before098);
    assert.ok(!('confirmations' in await read('tok-1')));
    await refused(() => as(undefined, `select public.read_demo_today($1,false)`, [hash('tok-1')]), /permission denied/, 'anon after the rollback');
    await db.exec(up); await db.exec(up);
    assert.equal((await read('tok-1')).confirmations.length, 2);
  });
} catch (e) {
  results.push(['SETUP', 'FAIL', String(e?.message ?? e).split('\n')[0]]);
}
for (const [n, s, m] of results) console.log(`${s} ${n}${m ? ` — ${m}` : ''}`);
const failed = results.filter(r => r[1] === 'FAIL').length;
console.log(`\n${results.length - failed}/${results.length} passed`);
process.exit(failed ? 1 : 0);
