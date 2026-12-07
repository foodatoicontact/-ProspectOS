// Migration 080 — table v2 and the correction of automatic proofs (owner decisions, 7 Dec. 2026), on real PostgreSQL
// (PGlite) with the full chain of migrations. One guard per limit set by the owner:
//  - revoke_auto_notice is run by the server only (service_role), on ONE given project;
//  - it revokes ONLY a notice verified automatically — never one a person confirmed or revoked;
//  - its reason comes from a closed list ('reclassement_regle_v2'), never free text — the journal itself refuses another;
//  - append-only: the original proofs stay identical byte for byte; one audit event per revocation and per new verification;
//  - the new verification follows table v2 (bakeries → shops, distance selling → secondary) with the rule V2.
// WITHOUT_080=1 runs the checks without the migration: they must fail.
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
    .filter(f => !(process.env.WITHOUT_080 && f.startsWith('080_')));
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

  const cache = (siren, { active = true, individual = false, opposition = false, age = '1 minute', naf = '56.10A' } = {}) =>
    sql(`insert into public.company_cache(siren,name,naf,active,individual,opposition,department,commune,fetched_at,expires_at)
      values($1,$2,$7,$3,$4,$5,'77','Meaux',now()-$6::interval,now()+interval '30 days')
      on conflict(siren) do update set name=excluded.name,naf=excluded.naf,active=excluded.active,individual=excluded.individual,opposition=excluded.opposition,fetched_at=excluded.fetched_at`,
      [siren, individual ? null : `Société ${siren}`, active, individual, opposition, age, naf]);
  let k = 0;
  // A public event of the BODACC (as the ingest stored it) and a record with one notice of that SIREN.
  const pubEvent = (id, kind, siren, place, seller = null) => sql(`insert into public.public_events(source,source_id,kind,siren,name,published_on,department,commune,postal_code,source_url,seller_kind,seller_siren)
    values('bodacc',$1,$2,$3,'X',current_date-3,$4,$5,$6,'https://www.bodacc.fr/x',$7,$8)`, [id, kind, siren, place.department, place.commune, place.postal_code, seller ? 'PM' : null, seller]);
  const record = async (siren, { kind = 'TRANSFERT_SIEGE', place = { department: '77', commune: 'Meaux', postal_code: '77100' }, project = proj, meta = {}, seller = null, eventSiren = siren, naf } = {}) => {
    await cache(siren, naf ? { naf } : {});
    const nid = `B2026${String(++k).padStart(6, '0')}`;
    await pubEvent(nid, kind, eventSiren, place, seller);
    const p = (await as(A, `insert into public.prospects(organization_id,project_id,name,website,siren) values($1,$2,$3,'https://x.example',$4) returning id`, [orgA, project, `Société ${k}`, siren])).rows[0].id;
    await as(A, `select public.save_signals($1,null,$2::jsonb)`, [p, JSON.stringify([{ provider: 'bodacc', signal_type: kind === 'TRANSFERT_SIEGE' ? 'new_site' : 'acquisition', title: 'Annonce publiée au BODACC',
      excerpt: `Modifications diverses — annonce ${k}.`, source_url: `https://www.bodacc.fr/pages/annonces-commerciales-detail/?q.id=id:${nid}`,
      source_type: 'legal_announcement', published_at: new Date(Date.now() - 3 * 86400000).toISOString(), observed_at: new Date(Date.now() - 60000).toISOString(), event_key: `bodacc:${nid}`, content_hash: String(k).padStart(64, 'a'),
      raw_metadata: { siren, notice_id: nid, ...meta } }])]);
    const s = (await sql(`select id from public.signals where prospect_id=$1`, [p])).rows[0].id;
    return { p, s, siren };
  };
  const auto = (s, crit = { event: ['event'], zone: ['zone'], activity: [] }, activity = null, who = 'service') =>
    as(who, `select public.auto_verify_official_notice($1,$2::text[],$3::text[],$4::text[],$5::jsonb) r`, [s, crit.event, crit.zone, crit.activity, activity ? JSON.stringify(activity) : null]).then(x => x.rows[0].r);
  const nothingWritten = async (r, what) => {
    assert.equal((await sql(`select count(*)::int n from public.evidence where prospect_id=$1`, [r.p])).rows[0].n, 0, `${what}: no evidence`);
    assert.equal((await sql(`select count(*)::int n from public.notice_reviews where signal_id=$1`, [r.s])).rows[0].n, 0, `${what}: no journal row`);
    assert.equal((await sql(`select status from public.signals where id=$1`, [r.s])).rows[0].status, 'PENDING_REVIEW', `${what}: still to verify`);
  };

  const md5 = async ids => (await sql(`select md5(string_agg(to_jsonb(e)::text, '|' order by id)) h from public.evidence e where id = any($1::uuid[])`, [ids])).rows[0].h;
  const revoke = (project, s, reason = 'reclassement_regle_v2', who = 'service') =>
    as(who, `select public.revoke_auto_notice($1,$2,$3) r`, [project, s, reason]).then(x => x.rows[0].r);
  const FULL = { event: ['event'], zone: ['zone'], activity: ['activity'] };
  const events = async (p, kind) => (await sql(`select actor_id,payload from public.events where prospect_id=$1 and kind=$2 order by created_at`, [p, kind])).rows;

  // A notice verified by the system (auto_verify_official_notice, as the server).
  const autoVerified = async (siren, naf, activity) => { const r = await record(siren, { naf }); const out = await auto(r.s, FULL, activity); assert.equal(out.ok, true, JSON.stringify(out)); return { ...r, out }; };

  await check('SERVER ONLY: a member, another organization and an anonymous caller cannot revoke', async () => {
    const r = await autoVerified('380000001', '56.10A', { target: 'restaurants', label: 'restaurants et bars', category: 'ACTIVITY' });
    for (const who of [A, B, 'anon']) await refused(() => revoke(proj, r.s, 'reclassement_regle_v2', who), /permission denied/, `revoked by ${who}`);
    assert.equal((await sql(`select count(*)::int n from public.notice_reviews where signal_id=$1`, [r.s])).rows[0].n, 1);
  });

  await check('ONE PROJECT: a notice of another project is not found, nothing written', async () => {
    const r = await autoVerified('380000002', '56.10A', { target: 'restaurants', label: 'restaurants et bars', category: 'ACTIVITY' });
    assert.equal((await revoke(bare, r.s)).reason, 'NOT_FOUND');
    assert.equal((await sql(`select count(*)::int n from public.notice_reviews where signal_id=$1`, [r.s])).rows[0].n, 1);
  });

  await check('CLOSED LIST: free text or another reason refused; the journal itself refuses a system revocation with another reason', async () => {
    const r = await autoVerified('380000003', '56.10A', { target: 'restaurants', label: 'restaurants et bars', category: 'ACTIVITY' });
    for (const why of ['erreur de classement', '', null, 'RECLASSEMENT_REGLE_V2']) assert.equal((await revoke(proj, r.s, why)).reason, 'REASON_INVALID', String(why));
    const last = (await sql(`select * from public.notice_reviews where signal_id=$1`, [r.s])).rows[0];
    await refused(() => sql(`insert into public.notice_reviews(organization_id,project_id,prospect_id,signal_id,action,evidence_ids,revokes,reason,actor_id,actor_kind,rule)
      values($1,$2,$3,$4,'REVOKED',$5,$6,'texte libre',null,'SYSTEM','OFFICIAL_NOTICE_V1')`, [last.organization_id, last.project_id, last.prospect_id, last.signal_id, last.evidence_ids, last.id]), /notice_reviews_actor_check/, 'a system revocation with free text');
    assert.equal((await sql(`select count(*)::int n from public.notice_reviews where signal_id=$1`, [r.s])).rows[0].n, 1);
  });

  await check('ONLY AUTOMATIC: a notice a person confirmed, or a system confirmation a person revoked, is never touched', async () => {
    const byPerson = await record('380000004');
    const c = (await as(A, `select public.confirm_official_notice($1,$2::text[],$3::text[]) r`, [byPerson.s, ['event'], ['activity']])).rows[0].r;
    assert.equal(c.ok, true, JSON.stringify(c));
    assert.equal((await revoke(proj, byPerson.s)).reason, 'REVIEWED_BY_A_PERSON');
    const revokedByPerson = await autoVerified('380000005', '56.10A', { target: 'restaurants', label: 'restaurants et bars', category: 'ACTIVITY' });
    await as(A, `select public.revoke_official_notice($1,'Pas pertinent')`, [revokedByPerson.s]);
    assert.equal((await revoke(proj, revokedByPerson.s)).reason, 'REVIEWED_BY_A_PERSON');
    assert.equal((await auto(revokedByPerson.s, FULL, { target: 'restaurants', label: 'restaurants et bars', category: 'ACTIVITY' })).reason, 'ALREADY_REVIEWED', 'a person\'s « Pas pertinent » is final');
    const never = await record('380000006');
    assert.equal((await revoke(proj, never.s)).reason, 'NOT_AUTO_CONFIRMED');
    assert.equal((await sql(`select count(*)::int n from public.notice_reviews where actor_kind='SYSTEM' and action='REVOKED'`)).rows[0].n, 0);
  });

  await check('APPEND-ONLY, BYTE FOR BYTE: the revocation adds one journal row and one audit event; the original proofs are identical', async () => {
    const r = await autoVerified('380000007', '47.91B', { target: 'tertiaire', label: 'bureaux / entrepôt (vente à distance)', category: 'DISTANCE_SELLING' });
    const before = await md5(r.out.evidence_ids);
    const out = await revoke(proj, r.s);
    assert.equal(out.ok, true, JSON.stringify(out));
    assert.equal(await md5(r.out.evidence_ids), before, 'the proofs, byte for byte');
    const j = (await sql(`select action,actor_id,actor_kind,rule,reason,revokes,evidence_ids from public.notice_reviews where signal_id=$1 order by seq`, [r.s])).rows;
    assert.deepEqual(j.map(x => [x.action, x.actor_id, x.actor_kind, x.reason]), [['CONFIRMED', null, 'SYSTEM', null], ['REVOKED', null, 'SYSTEM', 'reclassement_regle_v2']]);
    assert.deepEqual(j[1].evidence_ids, j[0].evidence_ids);
    const ev = await events(r.p, 'notice.auto_revoked');
    assert.equal(ev.length, 1); assert.equal(ev[0].actor_id, null); assert.equal(ev[0].payload.reason, 'reclassement_regle_v2');
    assert.equal((await as(A, `select id from public.evidence where id = any($1::uuid[])`, [r.out.evidence_ids])).rows.length, 0, 'revoked proofs stop counting');
    assert.equal((await revoke(proj, r.s)).reason, 'ALREADY_REVOKED', 'once per notice and reason');
    await refused(() => sql(`update public.notice_reviews set reason='x' where signal_id=$1`, [r.s]), /notice_reviews_append_only/, 'editing the journal');
    await refused(() => sql(`delete from public.evidence where id=$1`, [r.out.evidence_ids[0]]), /confirmed_evidence_immutable/, 'deleting a proof');
  });

  await check('NEW VERIFICATION: after a system revocation, verified again with NEW proofs (rule V2) and one audit event naming the revocation', async () => {
    const r = await autoVerified('380000008', '10.71C', { target: 'commerces', label: 'commerces', category: 'ACTIVITY' });
    const before = await md5(r.out.evidence_ids);
    const rev = await revoke(proj, r.s);
    const again = await auto(r.s, FULL, { target: 'commerces', label: 'commerces', category: 'ACTIVITY' });
    assert.equal(again.ok, true, JSON.stringify(again));
    assert.equal(again.evidence_ids.filter(id => r.out.evidence_ids.includes(id)).length, 0, 'new proofs, the old ones never reactivated');
    assert.equal(await md5(r.out.evidence_ids), before);
    const ev = await events(r.p, 'notice.auto_verified');
    assert.equal(ev.length, 2); assert.equal(ev[1].payload.after_revocation, rev.review_id); assert.equal(ev[1].payload.revocation_reason, 'reclassement_regle_v2');
    assert.ok((await sql(`select verification_rule r from public.evidence where id = any($1::uuid[])`, [again.evidence_ids])).rows.every(x => x.r === 'OFFICIAL_NOTICE_V2'));
    assert.equal((await auto(r.s, FULL, { target: 'commerces', label: 'commerces', category: 'ACTIVITY' })).reason, 'ALREADY_REVIEWED', 'never twice');
  });

  await check('TABLE V2 IN THE DATABASE: a bakery is a shop, never « industrie »; distance selling only as secondary', async () => {
    const bakery = await record('380000009', { naf: '10.71D' });
    assert.equal((await auto(bakery.s, FULL, { target: 'industrie', label: 'industrie', category: 'ACTIVITY' })).reason, 'ACTIVITY_INVALID');
    const vad = await record('380000010', { naf: '47.91A' });
    assert.equal((await auto(vad.s, FULL, { target: 'commerces', label: 'commerces', category: 'ACTIVITY' })).reason, 'ACTIVITY_INVALID');
    assert.equal((await auto(vad.s, FULL, { target: 'restaurants', label: 'x', category: 'DISTANCE_SELLING' })).reason, 'ACTIVITY_INVALID');
    const shop = await record('380000011', { naf: '47.30Z' });
    assert.equal((await auto(shop.s, FULL, { target: 'tertiaire', label: 'x', category: 'DISTANCE_SELLING' })).reason, 'ACTIVITY_INVALID', 'only a distance seller is secondary');
    const ok = await auto(vad.s, FULL, { target: 'tertiaire', label: 'bureaux / entrepôt (vente à distance)', category: 'DISTANCE_SELLING' });
    assert.equal(ok.ok, true, JSON.stringify(ok));
    const x = (await sql(`select excerpt from public.evidence where id = any($1::uuid[]) and criterion='activity'`, [ok.evidence_ids])).rows[0].excerpt;
    assert.match(x, /vente à distance — classée en cible secondaire : bureaux \/ entrepôt\./);
  });
} catch (e) { results.push(['SETUP', 'FAIL', String(e?.message ?? e).split('\n')[0].slice(0, 300)]); }
for (const [n, s, m] of results) console.log(`${s}  ${n}${m ? ` — ${m}` : ''}`);
const failed = results.filter(r => r[1] === 'FAIL').length;
console.log(`\n${results.length - failed}/${results.length} passed`);
if (failed) process.exit(1);
