// Migration 075 — « Confirmer l'entreprise » and « Annuler la confirmation », append-only (owner decisions, 6 Dec. 2026),
// on real PostgreSQL (PGlite) with the full chain of migrations. Guards, one per condition of the owner:
//  - only an official BODACC notice of the record's own SIREN can be confirmed;
//  - rule 068 checked again on the register read live: opposed, sole trader, ceased, unknown → refused with the reason,
//    and the refusal is audited; nothing is written;
//  - a confirmation: the signal VERIFIED by the person, each evidence VERIFIED by the person with source, excerpt and date,
//    one journal row, one audit event;
//  - « Annuler »: a NEW journal row and event; every verified evidence stays byte-identical; it is no longer readable by
//    members (scores, engine, messages stop counting it); a message citing the notice can no longer be approved;
//  - a new confirmation after a revocation: a NEW row and NEW evidence, the old evidence stays withdrawn;
//  - the journal is append-only, the confirmed evidence and signal are locked, for everyone;
//  - another organization's member and anonymous callers can do nothing.
// WITHOUT_075=1 runs the checks without the migration: they must fail.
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
const ICP = [{ key: 'zone', label: 'Dans la zone', weight: 40 }, { key: 'evenement', label: 'Vient de déménager', weight: 30 }, { key: 'activite', label: 'Activité ciblée', weight: 30 }];

try {
  await db.exec(`create role anon nologin;create role authenticated nologin;create role service_role nologin bypassrls;create schema auth;
    create table auth.users(id uuid primary key,email text,email_confirmed_at timestamptz,raw_user_meta_data jsonb not null default '{}'::jsonb);
    create function auth.uid() returns uuid language sql stable as $$ select nullif(current_setting('request.jwt.claim.sub',true),'')::uuid $$;
    grant usage on schema auth,public to anon,authenticated,service_role;grant execute on function auth.uid() to anon,authenticated,service_role;`);
  await db.exec(await readFile(new URL('../db/schema.sql', import.meta.url), 'utf8'));
  const files = (await readdir(new URL('../db/migrations/', import.meta.url))).filter(f => f.endsWith('.sql')).sort()
    .filter(f => !(process.env.WITHOUT_075 && f.startsWith('075_')));
  for (const f of files) await db.exec(await readFile(new URL(`../db/migrations/${f}`, import.meta.url), 'utf8'));

  for (const u of [A, B]) {
    await sql(`insert into auth.users(id,email,email_confirmed_at) values($1,$2,now())`, [u, `${u.slice(-2)}@exemple.test`]);
    await sql(`insert into public.account_entitlements(user_id,plan,status,starts_at,expires_at,updated_at) values($1,'BETA','ACTIVE',now()-interval '1 day',now()+interval '30 days',now())`, [u]);
  }
  const orgA = (await as(A, `select public.create_organization('A') id`)).rows[0].id;
  await as(B, `select public.create_organization('B') id`);
  const proj = (await as(A, `insert into public.projects(organization_id,name) values($1,'Démo') returning id`, [orgA])).rows[0].id;
  await sql(`insert into public.icps(project_id,organization_id,criteria) values($1,$2,$3::jsonb)`, [proj, orgA, JSON.stringify(ICP)]);

  // The register, as the server wrote it after a live reading (fresh) — or long ago (stale).
  const cache = (siren, { active = true, individual = false, opposition = false, age = '1 minute' } = {}) =>
    sql(`insert into public.company_cache(siren,name,naf,active,individual,opposition,department,commune,fetched_at,expires_at)
      values($1,$2,'56.10A',$3,$4,$5,'77','Meaux',now()-$6::interval,now()+interval '30 days')
      on conflict(siren) do update set name=excluded.name,active=excluded.active,individual=excluded.individual,opposition=excluded.opposition,fetched_at=excluded.fetched_at`,
      [siren, individual ? null : `Société ${siren}`, active, individual, opposition, age]);
  let k = 0;
  // A record with its SIREN (the register says prospectable when it is created), and one BODACC notice of that SIREN.
  const record = async (siren, meta = {}, sig = {}) => {
    await cache(siren);
    const p = (await as(A, `insert into public.prospects(organization_id,project_id,name,website,siren) values($1,$2,$3,'https://x.example',$4) returning id`, [orgA, proj, `Société ${++k}`, siren])).rows[0].id;
    await as(A, `select public.save_signals($1,null,$2::jsonb)`, [p, JSON.stringify([{ provider: 'bodacc', signal_type: 'new_site', title: 'Transfert de siège publié au BODACC',
      excerpt: `Modifications diverses — Transfert du siège social (${k}).`, source_url: `https://www.bodacc.fr/pages/annonces-commerciales-detail/?q.id=id:B${k}`,
      source_type: 'legal_announcement', published_at: new Date(Date.now() - 3 * 86400000).toISOString(), observed_at: new Date(Date.now() - 60000).toISOString(), event_key: `bodacc:B${k}:transfert`, content_hash: String(k).padStart(64, '0').replace(/[^0-9a-f]/g, 'a'),
      raw_metadata: { siren, notice_id: `B${k}`, ...meta }, ...sig }])]);
    const s = (await sql(`select id from public.signals where prospect_id=$1`, [p])).rows[0].id;
    return { p, s, siren };
  };
  const confirm = (s, u = A, n = ['zone', 'evenement'], r = ['activite']) => as(u, `select public.confirm_official_notice($1,$2::text[],$3::text[]) r`, [s, n, r]).then(x => x.rows[0].r);
  const revoke = (s, why = null, u = A) => as(u, `select public.revoke_official_notice($1,$2) r`, [s, why]).then(x => x.rows[0].r);
  const evRows = async ids => (await sql(`select to_jsonb(e) j from public.evidence e where id = any($1::uuid[]) order by id`, [ids])).rows.map(r => r.j);
  const visible = async ids => (await as(A, `select id from public.evidence where id = any($1::uuid[])`, [ids])).rows.length;
  const events = async (p, kind) => (await sql(`select actor_id,payload from public.events where prospect_id=$1 and kind=$2 order by created_at`, [p, kind])).rows;

  await check('ONLY AN OFFICIAL NOTICE OF THE SAME SIREN: other SIREN, other source, missing SIREN → refused, nothing written', async () => {
    const other = await record('300000001', { siren: '999999999' });
    await refused(() => confirm(other.s), /notice_not_official/, 'a notice of another SIREN');
    const missing = await record('300000002', { siren: null });
    await refused(() => confirm(missing.s), /notice_not_official/, 'a notice without SIREN');
    const web = await record('300000003', {}, { provider: 'web_search', source_type: 'news', source_url: 'https://journal.example/a' });
    await refused(() => confirm(web.s), /notice_not_official/, 'a press article');
    assert.equal((await sql(`select count(*)::int n from public.evidence where prospect_id = any($1::uuid[])`, [[other.p, missing.p, web.p]])).rows[0].n, 0);
  });

  await check('RULE 068 LIVE: opposed, sole trader, ceased, unknown → refused with the reason, audited, nothing written', async () => {
    let i = 0;
    for (const [reason, set] of [['OPPOSED', { opposition: true }], ['SOLE_TRADER', { individual: true }], ['CEASED', { active: false }], ['UNKNOWN_STATUS', { age: '2 hours' }]]) {
      const r = await record(`40000000${++i}`);
      await cache(r.siren, set);
      const out = await confirm(r.s);
      assert.deepEqual(out, { ok: false, reason }, reason);
      assert.equal((await sql(`select status from public.signals where id=$1`, [r.s])).rows[0].status, 'PENDING_REVIEW', `${reason}: still to verify`);
      assert.equal((await sql(`select count(*)::int n from public.evidence where prospect_id=$1`, [r.p])).rows[0].n, 0, `${reason}: no evidence`);
      assert.equal((await sql(`select count(*)::int n from public.notice_reviews where signal_id=$1`, [r.s])).rows[0].n, 0, `${reason}: no journal row`);
      const ev = await events(r.p, 'notice.confirm_refused');
      assert.equal(ev.length, 1); assert.equal(ev[0].actor_id, A); assert.equal(ev[0].payload.reason, reason);
    }
  });

  let main;
  await check('CONFIRMED: signal verified by the person; each evidence VERIFIED by the person, with source, excerpt and date; journal and audit', async () => {
    main = await record('500000001');
    const out = await confirm(main.s);
    assert.equal(out.ok, true);
    const s = (await sql(`select status,reviewed_by,purge_after from public.signals where id=$1`, [main.s])).rows[0];
    assert.deepEqual([s.status, s.reviewed_by, s.purge_after], ['VERIFIED', A, null]);
    const ev = (await sql(`select criterion,value,status,verified_by,source_url,excerpt,observed_at from public.evidence where id = any($1::uuid[]) order by criterion`, [out.evidence_ids])).rows;
    assert.deepEqual(ev.map(e => e.criterion), ['activite', 'evenement', 'zone']);
    for (const e of ev) { assert.equal(e.status, 'VERIFIED'); assert.equal(e.value, true); assert.equal(e.verified_by, A); assert.ok(e.observed_at); }
    const notice = ev.filter(e => e.criterion !== 'activite');
    for (const e of notice) { assert.match(e.source_url, /^https:\/\/www\.bodacc\.fr\//); assert.match(e.excerpt, /^Modifications diverses — Transfert du siège social/); }
    const reg = ev.find(e => e.criterion === 'activite');
    assert.equal(reg.source_url, 'https://annuaire-entreprises.data.gouv.fr/entreprise/500000001');
    assert.match(reg.excerpt, /SIREN 500000001 — activité principale \(code NAF\) : 56\.10A/);
    const j = (await sql(`select action,actor_id,evidence_ids,notice,registry from public.notice_reviews where signal_id=$1`, [main.s])).rows;
    assert.equal(j.length, 1); assert.equal(j[0].action, 'CONFIRMED'); assert.equal(j[0].actor_id, A);
    assert.equal(j[0].notice.source_url, (await sql(`select source_url from public.signals where id=$1`, [main.s])).rows[0].source_url);
    assert.equal(j[0].registry.opposition, false);
    const audit = await events(main.p, 'notice.confirmed');
    assert.equal(audit.length, 1); assert.equal(audit[0].actor_id, A);
    await refused(() => confirm(main.s), /notice_already_confirmed/, 'confirming twice');
  });

  let first;
  await check('REVOKED: evidence byte-identical, no longer readable by members; journal and audit; nothing deleted', async () => {
    first = (await sql(`select evidence_ids from public.notice_reviews where signal_id=$1`, [main.s])).rows[0].evidence_ids;
    const before = await evRows(first);
    assert.equal(await visible(first), 3, 'readable before');
    const out = await revoke(main.s, 'Annonce mal lue');
    assert.equal(out.ok, true);
    assert.deepEqual(await evRows(first), before, 'every verified evidence is identical, byte for byte');
    assert.equal(await visible(first), 0, 'no longer counted for the member');
    const j = (await sql(`select action,reason,revokes,evidence_ids,actor_id from public.notice_reviews where signal_id=$1 order by seq`, [main.s])).rows;
    assert.deepEqual(j.map(r => r.action), ['CONFIRMED', 'REVOKED']);
    assert.equal(j[1].reason, 'Annonce mal lue'); assert.equal(j[1].actor_id, A); assert.deepEqual(j[1].evidence_ids, first);
    assert.equal((await events(main.p, 'notice.revoked')).length, 1);
    assert.equal((await sql(`select prospectos_private.notice_revoked($1) r`, [main.s])).rows[0].r, true);
    await refused(() => revoke(main.s), /notice_not_confirmed/, 'revoking twice');
  });

  await check('MESSAGE: a message citing a revoked notice or revoked evidence can no longer be approved', async () => {
    const m = (await as(A, `insert into public.outreach(organization_id,prospect_id,content,evidence_ids,signal_ids,provider) values($1,$2,'Bonjour.','[]'::jsonb,$3::jsonb,'rule_based_v1') returning id`,
      [orgA, main.p, JSON.stringify([main.s])])).rows[0].id;
    await refused(() => as(A, `update public.outreach set status='APPROVED' where id=$1`, [m]), /outreach_source_not_verified/, 'approving a message citing a revoked notice');
  });

  await check('RECONFIRMED: a NEW row with NEW evidence; the old evidence stays withdrawn; the latest row decides', async () => {
    const out = await confirm(main.s);
    assert.equal(out.ok, true);
    const fresh = out.evidence_ids;
    assert.equal(fresh.filter(id => first.includes(id)).length, 0, 'new evidence, the old is not reactivated');
    assert.equal(await visible(fresh), 3); assert.equal(await visible(first), 0);
    assert.deepEqual((await sql(`select action from public.notice_reviews where signal_id=$1 order by seq`, [main.s])).rows.map(r => r.action), ['CONFIRMED', 'REVOKED', 'CONFIRMED']);
    assert.equal((await sql(`select prospectos_private.notice_revoked($1) r`, [main.s])).rows[0].r, false);
  });

  await check('APPEND-ONLY AND LOCKED: journal, confirmed evidence and confirmed signal cannot be changed or deleted — by anyone', async () => {
    const ev = (await sql(`select evidence_ids from public.notice_reviews where signal_id=$1 order by seq desc limit 1`, [main.s])).rows[0].evidence_ids[0];
    for (const run of [(t, p) => as(A, t, p), (t, p) => sql(t, p)]) {
      await refused(() => run(`update public.notice_reviews set reason='x' where signal_id=$1`, [main.s]), /notice_reviews_append_only|permission denied/, 'journal update');
      await refused(() => run(`delete from public.notice_reviews where signal_id=$1`, [main.s]), /notice_reviews_append_only|permission denied/, 'journal delete');
      await refused(() => run(`update public.evidence set excerpt='autre' where id=$1`, [ev]), /confirmed_evidence_immutable/, 'evidence update');
      await refused(() => run(`delete from public.evidence where id=$1`, [ev]), /confirmed_evidence_immutable/, 'evidence delete');
    }
    // A member does not even see the withdrawn evidence (nothing to delete); the database owner is refused.
    await as(A, `delete from public.evidence where id=$1`, [first[0]]);
    await refused(() => sql(`delete from public.evidence where id=$1`, [first[0]]), /confirmed_evidence_immutable/, 'revoked evidence delete');
    assert.equal((await sql(`select count(*)::int n from public.evidence where id = any($1::uuid[])`, [first])).rows[0].n, 3, 'the withdrawn evidence is still there');
    await refused(() => as(A, `select public.review_signal($1,'reset')`, [main.s]), /confirmed_notice_immutable/, 'resetting the confirmed signal');
    await refused(() => as(A, `select public.review_signal($1,'reject')`, [main.s]), /confirmed_notice_immutable/, 'rejecting the confirmed signal');
    await refused(() => sql(`delete from public.signals where id=$1`, [main.s]), /confirmed_notice_immutable|foreign key/, 'deleting the confirmed signal');
  });

  await check('RIGHTS: another organization and anonymous callers can do nothing; nobody inserts the journal directly', async () => {
    const r = await record('600000001');
    await refused(() => confirm(r.s, B), /tenant member required/i, 'another organization confirming');
    await refused(() => as(undefined, `select public.confirm_official_notice($1,'{}','{}')`, [r.s]), /permission denied/, 'anonymous');
    await refused(() => as(A, `insert into public.notice_reviews(organization_id,project_id,prospect_id,signal_id,action,notice,registry,actor_id) values($1,$2,$3,$4,'CONFIRMED','{}','{}',$5)`,
      [orgA, proj, r.p, r.s, A]), /permission denied/, 'a direct journal row');
    assert.equal((await as(B, `select count(*)::int n from public.notice_reviews`)).rows[0].n, 0, 'another organization reads nothing');
    await refused(() => confirm(r.s, A, ['zone', 'inconnu'], []), /notice_criteria_invalid/, 'a criterion outside the ICP');
  });
} catch (e) {
  results.push(['SETUP', 'FAIL', String(e?.message ?? e).split('\n')[0].slice(0, 300)]);
}
for (const [n, s, m] of results) console.log(`${s} ${n}${m ? ` — ${m}` : ''}`);
const failed = results.filter(r => r[1] !== 'PASS').length;
console.log(`\n${results.length - failed}/${results.length} passed`);
if (failed) process.exit(1);
