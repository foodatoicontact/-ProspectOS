// Migration 076 — Vérification automatique officielle (owner decisions, 7 Dec. 2026), on real PostgreSQL (PGlite) with
// the full chain of migrations. Verifying a fact ≠ deciding to contact. Guards, one per condition of the owner:
//  - only the server (service_role) runs it; a member, another organization, an anonymous caller cannot;
//  - ALL the conditions: a BODACC notice of the record's own SIREN and its public event; the register read < 24 h ago
//    (active, legal person); rule 068; an event listed by the project's trade; the head office (the NEW address for a
//    move) in the project's zone; nobody reviewed it before — each missing condition → refused, nothing written;
//  - rule 068 refused by the system: the record is excluded (as 068 does), the refusal audited without an actor;
//  - the proof: evidence VERIFIED « AUTO_OFFICIAL » with the rule, no person; a journal row CONFIRMED by SYSTEM with
//    the rule, the notice and the register's reading; audit events without actor; the signal row untouched;
//  - a seller (cédant) or an absorbed company never verified for a trade that does not list it;
//  - nobody can forge, relabel or change an automatic proof — a member, the server, with or without the flag;
//  - « Pas pertinent »: a member revokes the system's confirmation (append-only), the proof stops counting;
//  - a message citing a notice confirmed by the system can be approved, not after its revocation;
//  - « hors récap »: a project left out of the morning recap by a member, audited; the recap skips it.
// WITHOUT_076=1 runs the checks without the migration: they must fail.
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
// Owner decision (7 Dec. 2026, migration 080): new automatic proofs carry the rule V2 (table v2 + 70.10Z).
const RULE = 'OFFICIAL_NOTICE_V2';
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
const TARGETS = [{ key: 'restaurants', naf: ['56.10'] }, { key: 'hotels', naf: ['55.10Z'] }, { key: 'tertiaire', naf: ['70.10Z'] }];
// The zone of the fire-safety demo, by its shape: a department, communes, and Paris by arrondissement (8e in, 16e out).
const ZONE = { departments: ['77'], communes: ['94|vincennes'], postal_codes: ['75008'], radius_km: 30 };

try {
  await db.exec(`create role anon nologin;create role authenticated nologin;create role service_role nologin bypassrls;create schema auth;
    create table auth.users(id uuid primary key,email text,email_confirmed_at timestamptz,raw_user_meta_data jsonb not null default '{}'::jsonb);
    create function auth.uid() returns uuid language sql stable as $$ select nullif(current_setting('request.jwt.claim.sub',true),'')::uuid $$;
    grant usage on schema auth,public to anon,authenticated,service_role;grant execute on function auth.uid() to anon,authenticated,service_role;`);
  await db.exec(await readFile(new URL('../db/schema.sql', import.meta.url), 'utf8'));
  const files = (await readdir(new URL('../db/migrations/', import.meta.url))).filter(f => f.endsWith('.sql')).sort()
    .filter(f => !(process.env.WITHOUT_076 && f.startsWith('076_')));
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
  const visible = async ids => (await as(A, `select id from public.evidence where id = any($1::uuid[])`, [ids])).rows.length;

  await check('SERVER ONLY: a member, another organization and an anonymous caller cannot run it', async () => {
    const r = await record('310000001');
    for (const who of [A, B, 'anon']) await refused(() => auto(r.s, undefined, null, who), /permission denied/, `called by ${who}`);
    await nothingWritten(r, 'refused callers');
  });

  let main;
  await check('VERIFIED AUTOMATICALLY: proofs AUTO_OFFICIAL with the rule and no person; journal by SYSTEM; audit without actor; signal untouched', async () => {
    main = await record('320000001');
    const out = await auto(main.s, { event: ['event'], zone: ['zone'], activity: ['activity'] }, { target: 'restaurants', label: 'Restaurants', category: 'ACTIVITY' });
    assert.equal(out.ok, true, JSON.stringify(out)); assert.equal(out.event, 'TRANSFERT');
    const ev = (await sql(`select criterion,status,verified_by,declared_by,verification_method,verification_rule,source_url,excerpt,observed_at from public.evidence where id = any($1::uuid[]) order by criterion`, [out.evidence_ids])).rows;
    assert.deepEqual(ev.map(e => e.criterion), ['activity', 'event', 'zone']);
    for (const e of ev) { assert.deepEqual([e.status, e.verified_by, e.declared_by, e.verification_method, e.verification_rule], ['VERIFIED', null, null, 'AUTO_OFFICIAL', RULE]); assert.ok(e.observed_at); }
    assert.match(ev[1].source_url, /^https:\/\/www\.bodacc\.fr\//); assert.match(ev[1].excerpt, /^Modifications diverses/);
    assert.match(ev[2].excerpt, /nouvelle adresse du siège : 77100 Meaux — dans la zone enregistrée du projet/);
    assert.match(ev[0].excerpt, /SIREN 320000001 — activité principale \(code NAF\) : 56\.10A — cible : Restaurants\./);
    assert.equal(ev[0].source_url, 'https://annuaire-entreprises.data.gouv.fr/entreprise/320000001');
    const j = (await sql(`select action,actor_id,actor_kind,rule,registry,notice from public.notice_reviews where signal_id=$1`, [main.s])).rows;
    assert.equal(j.length, 1);
    assert.deepEqual([j[0].action, j[0].actor_id, j[0].actor_kind, j[0].rule], ['CONFIRMED', null, 'SYSTEM', RULE]);
    assert.equal(j[0].registry.event, 'TRANSFERT'); assert.equal(j[0].registry.zone_address.postal_code, '77100'); assert.equal(j[0].registry.opposition, false);
    assert.match(j[0].notice.source_url, /^https:\/\/www\.bodacc\.fr\//);
    const audit = (await sql(`select kind,actor_id,payload from public.events where prospect_id=$1 and (kind like 'notice.%' or kind like 'evidence.%') order by created_at,kind`, [main.p])).rows;
    assert.ok(audit.every(a => a.actor_id === null), 'no person in the audit');
    assert.equal(audit.filter(a => a.kind === 'notice.auto_verified').length, 1);
    assert.equal(audit.filter(a => a.kind === 'evidence.insert' && a.payload.system === RULE).length, 3);
    const s = (await sql(`select status,reviewed_by,reviewed_at from public.signals where id=$1`, [main.s])).rows[0];
    assert.deepEqual([s.status, s.reviewed_by, s.reviewed_at], ['PENDING_REVIEW', null, null], 'the system never reviews the signal row');
    assert.equal(await visible(out.evidence_ids), 3, 'the member reads the proofs');
    assert.deepEqual(await auto(main.s), { ok: false, reason: 'ALREADY_REVIEWED' });
  });

  await check('EACH CONDITION: other SIREN, not BODACC, no public event, no profile, event not listed, out of zone → refused, nothing written', async () => {
    const other = await record('330000001', { meta: { siren: '999999999' } });
    assert.deepEqual(await auto(other.s), { ok: false, reason: 'NOT_OFFICIAL' }); await nothingWritten(other, 'other SIREN');
    const noEvent = await record('330000002', { eventSiren: '330000099', kind: 'CREATION' });
    assert.deepEqual(await auto(noEvent.s), { ok: false, reason: 'EVENT_NOT_MATCHED' }); await nothingWritten(noEvent, 'the event names another company');
    const noProfile = await record('330000003', { project: bare });
    assert.deepEqual(await auto(noProfile.s), { ok: false, reason: 'NO_PROFILE' }); await nothingWritten(noProfile, 'no watch profile');
    // Paris 16e: not in the zone (the 8e is); Vauvenargues (13): not in the zone.
    for (const place of [{ department: '75', commune: 'Paris 16e Arrondissement', postal_code: '75016' }, { department: '13', commune: 'Vauvenargues', postal_code: '13126' }]) {
      const out = await record(`3300001${++k % 90 + 10}`, { place });
      assert.deepEqual(await auto(out.s), { ok: false, reason: 'OUT_OF_ZONE' }); await nothingWritten(out, place.commune);
    }
    const commune = await record('330000004', { place: { department: '94', commune: 'Vincennes', postal_code: '94300' } });
    assert.equal((await auto(commune.s)).ok, true, 'a commune of the zone');
    const unknown = await sql(`select public.auto_verify_official_notice($1) r`, [U(999)]).catch(() => null);
    assert.ok(unknown === null || unknown.rows[0].r.reason === 'NOT_FOUND');
  });

  await check('ELIGIBILITY: a seller (cédant) and an absorbed company are never verified for a trade that does not list them', async () => {
    const seller = await record('340000001', { kind: 'VENTE_FONDS', eventSiren: '340000099', seller: '340000001' });
    assert.deepEqual(await auto(seller.s), { ok: false, reason: 'EVENT_NOT_ELIGIBLE', event: 'CEDANT' }); await nothingWritten(seller, 'a seller');
    await pubEvent('B2026ABS001', 'FUSION', '340000098', { department: '77', commune: 'Meaux', postal_code: '77100' }, '340000002');
    const absorbed = await record('340000002', { kind: 'FUSION', eventSiren: '340000097', seller: '340000096' });
    assert.deepEqual(await auto(absorbed.s), { ok: false, reason: 'EVENT_NOT_MATCHED' }); await nothingWritten(absorbed, 'an absorbed company');
    const buyer = await record('340000003', { kind: 'VENTE_FONDS', seller: '340000095' });
    assert.equal((await auto(buyer.s)).event, 'REPRISE', 'the buyer of a sale, listed by the trade');
  });

  await check('RULE 068 BY THE SYSTEM: opposed, sole trader, ceased, stale register → refused; the record excluded; audited without actor', async () => {
    let i = 0;
    for (const [reason, set] of [['OPPOSED', { opposition: true }], ['SOLE_TRADER', { individual: true }], ['CEASED', { active: false }], ['UNKNOWN_STATUS', { age: '25 hours' }]]) {
      const r = await record(`35000000${++i}`);
      await cache(r.siren, set);
      assert.deepEqual(await auto(r.s), { ok: false, reason }, reason);
      await nothingWritten(r, reason);
      const p = (await sql(`select registry_exclusion,registry_excluded_at from public.prospects where id=$1`, [r.p])).rows[0];
      if (reason === 'UNKNOWN_STATUS') assert.equal(p.registry_exclusion, null, 'unknown: not excluded, only refused');
      else { assert.equal(p.registry_exclusion, reason); assert.ok(p.registry_excluded_at); }
      const ev = (await sql(`select actor_id,payload from public.events where prospect_id=$1 and kind='notice.auto_refused'`, [r.p])).rows;
      assert.equal(ev.length, 1); assert.equal(ev[0].actor_id, null); assert.equal(ev[0].payload.reason, reason); assert.equal(ev[0].payload.rule, RULE);
    }
  });

  await check('ACTIVITY BY EXACT CODE: no target of the code → refused; a head office only → « bureaux » (the hotel case), never the hotels target', async () => {
    const r = await record('360000001', { naf: '47.11F' });
    const crit = { event: ['event'], zone: ['zone'], activity: ['activity'] };
    assert.deepEqual(await auto(r.s, crit, { target: 'restaurants', label: 'Restaurants', category: 'ACTIVITY' }), { ok: false, reason: 'ACTIVITY_INVALID' });
    await nothingWritten(r, 'no target of that code');
    // The hotel: head office moved to Paris 8e (in the zone), its hotel in Vauvenargues (13).
    const hotel = await record('360000002', { naf: '55.10Z', place: { department: '75', commune: 'Paris 8e Arrondissement', postal_code: '75008' } });
    const sentence = 'Siège administratif transféré à Paris 8e (activité principale exercée à Vauvenargues, 13)';
    assert.deepEqual(await auto(hotel.s, crit, { target: 'hotels', label: 'Hôtels', category: 'HEAD_OFFICE', sentence }), { ok: false, reason: 'ACTIVITY_INVALID' }, 'never the hotels target');
    const out = await auto(hotel.s, crit, { target: 'tertiaire', label: 'Bureaux et activités tertiaires', category: 'HEAD_OFFICE', sentence });
    assert.equal(out.ok, true, JSON.stringify(out));
    const ex = (await sql(`select excerpt from public.evidence where id = any($1::uuid[]) and criterion='activity'`, [out.evidence_ids])).rows[0].excerpt;
    assert.match(ex, /55\.10Z — Siège administratif transféré à Paris 8e \(activité principale exercée à Vauvenargues, 13\) — classée : bureaux \/ siège administratif\./);
  });

  await check('« TOUTES » WITH ITS LIST (26 Dec. 2026): any activity is proved; a bakery and distance selling are verified without the activity proof', async () => {
    const { storedTargets } = await import('../src/onboarding/preview-naf.ts');
    const { tradeByKey } = await import('../src/onboarding/target-table.ts');
    const { activityTarget } = await import('../src/autoverify/rules.ts');
    const targets = storedTargets(tradeByKey('protection-sociale').targets);
    const every = await newProject('Toutes', ['TRANSFERT', 'REPRISE', 'CREATION']);
    await sql(`update public.watch_profiles set targets=$2::jsonb where project_id=$1`, [every, JSON.stringify(targets)]);
    const label = 'toutes les sociétés';
    for (const [siren, naf, proved] of [['370000001', '86.21Z', true], ['370000002', '43.22A', true], ['370000003', '10.71C', false], ['370000004', '47.91B', false]]) {
      const r = await record(siren, { naf, project: every });
      const target = activityTarget(naf, targets, { kind: naf === '47.91B' ? 'DISTANCE_SELLING' : 'ACTIVITY', label: 'x' });
      assert.equal(target, proved ? 'toutes' : null, naf);
      // Asking for the activity of the last two would refuse the whole notice (migration 080).
      if (!proved) assert.deepEqual(await auto(r.s, { event: ['event'], zone: ['zone'], activity: ['activity'] }, { target: 'toutes', label, category: naf === '47.91B' ? 'DISTANCE_SELLING' : 'ACTIVITY' }), { ok: false, reason: 'ACTIVITY_INVALID' });
      const out = await auto(r.s, { event: ['event'], zone: ['zone'], activity: target ? ['activity'] : [] }, target ? { target, label, category: 'ACTIVITY' } : null);
      assert.equal(out.ok, true, `${naf} ${JSON.stringify(out)}`); assert.equal(out.evidence_ids.length, proved ? 3 : 2, naf);
    }
  });
  await check('CRITERIA: only the project\'s own keys, each once', async () => {
    const r = await record('370000001');
    assert.deepEqual(await auto(r.s, { event: ['event'], zone: ['inconnu'], activity: [] }), { ok: false, reason: 'CRITERIA_INVALID' });
    assert.deepEqual(await auto(r.s, { event: ['zone'], zone: ['zone'], activity: [] }), { ok: false, reason: 'CRITERIA_INVALID' });
    await nothingWritten(r, 'criteria');
  });

  await check('NO FORGERY: nobody creates, relabels or changes an automatic proof — member, server, with or without the flag', async () => {
    const r = await record('380000001');
    const ins = `insert into public.evidence(organization_id,prospect_id,criterion,value,status,source_url,excerpt,observed_at,verification_method,verification_rule)
      values($1,$2,'zone',true,'VERIFIED','https://www.bodacc.fr/x','x',now(),'AUTO_OFFICIAL','OFFICIAL_NOTICE_V1')`;
    await refused(() => as(A, ins, [orgA, r.p]), /auto_verification_refused|violates check/, 'a member inserting an automatic proof');
    await sql(`select set_config('prospectos.system_actor','OFFICIAL_NOTICE_V1',false)`);
    await refused(() => as(A, ins, [orgA, r.p]), /auto_verification_refused|violates check/, 'a member with the flag set');
    await sql(`select set_config('prospectos.system_actor','',false)`);
    await refused(() => as('service', ins, [orgA, r.p]), /auto_verification_refused|violates check|permission denied/, 'the server inserting directly');
    const mine = (await as(A, `insert into public.evidence(organization_id,prospect_id,criterion,value,status,source_url,excerpt,observed_at) values($1,$2,'zone',true,'VERIFIED','https://www.bodacc.fr/x','x',now()) returning id`, [orgA, r.p])).rows[0].id;
    await refused(() => as(A, `update public.evidence set verification_method='AUTO_OFFICIAL',verification_rule='OFFICIAL_NOTICE_V1' where id=$1`, [mine]), /auto_verification_refused|violates check/, 'relabelling a person\'s proof');
    const sys = (await sql(`select evidence_ids from public.notice_reviews where signal_id=$1`, [main.s])).rows[0].evidence_ids[0];
    for (const run of [(t, p) => as(A, t, p), (t, p) => sql(t, p)]) {
      await refused(() => run(`update public.evidence set excerpt='autre' where id=$1`, [sys]), /confirmed_evidence_immutable/, 'changing an automatic proof');
      await refused(() => run(`delete from public.evidence where id=$1`, [sys]), /confirmed_evidence_immutable/, 'deleting an automatic proof');
      await refused(() => run(`update public.notice_reviews set rule='X' where signal_id=$1`, [main.s]), /notice_reviews_append_only|permission denied/, 'changing the system\'s journal row');
    }
    await refused(() => sql(`insert into public.notice_reviews(organization_id,project_id,prospect_id,signal_id,action,notice,registry,actor_id,actor_kind,rule) values($1,$2,$3,$4,'CONFIRMED','{}','{}',$5,'SYSTEM','R')`,
      [orgA, proj, r.p, r.s, A]), /notice_reviews_actor_check/, 'a SYSTEM row carrying a person');
  });

  await check('« PAS PERTINENT »: a member revokes the system\'s confirmation; the proofs stop counting; a message citing it is refused after, approved before', async () => {
    const r = await record('390000001');
    const out = await auto(r.s);
    const m = (await as(A, `insert into public.outreach(organization_id,prospect_id,content,evidence_ids,signal_ids,provider) values($1,$2,'Bonjour.','[]'::jsonb,$3::jsonb,'rule_based_v1') returning id`,
      [orgA, r.p, JSON.stringify([r.s])])).rows[0].id;
    await as(A, `update public.outreach set status='APPROVED' where id=$1`, [m]);
    // The morning recap (src/transfer-origin/facts.ts, read by the server): « à appeler » while confirmed, never after « Pas
    // pertinent » — the revocation row the database writes has no notice, only its signal.
    const { readDigestLeadFacts } = await import('../src/transfer-origin/facts.ts');
    const reader = { from: t => ({ select: cols => { const w = [], v = []; const q = { in: (c, a) => { v.push(a); w.push(`${c}::text = any($${v.length}::text[])`); return q; }, eq: (c, x) => { v.push(x); w.push(`${c} = $${v.length}`); return q; },
      then: (ok, ko) => sql(`select ${cols} from public.${t} where ${w.join(' and ')}`, v).then(x => ok({ data: x.rows, error: null }), ko) }; return q; } }) };
    const noticeOf = (await sql(`select substring(source_url from 'id:(.+)$') n from public.signals where id=$1`, [r.s])).rows[0].n;
    const eventSaid = async () => (await readDigestLeadFacts(reader, [{ signal_id: r.s, notice_id: noticeOf }]))[r.s]?.event ?? null;
    assert.equal(await eventSaid(), 'TRANSFERT');
    assert.equal((await as(A, `select public.revoke_official_notice($1,'Pas pertinent') r`, [r.s])).rows[0].r.ok, true);
    assert.deepEqual((await sql(`select notice from public.notice_reviews where signal_id=$1 and action='REVOKED'`, [r.s])).rows, [{ notice: null }]);
    assert.equal(await eventSaid(), null, 'the recap no longer says « à appeler »');
    assert.equal(await visible(out.evidence_ids), 0);
    const j = (await sql(`select action,actor_kind,actor_id from public.notice_reviews where signal_id=$1 order by seq`, [r.s])).rows;
    assert.deepEqual(j.map(x => [x.action, x.actor_kind, x.actor_id]), [['CONFIRMED', 'SYSTEM', null], ['REVOKED', 'PERSON', A]]);
    await refused(() => as(A, `update public.outreach set content='Bonjour !' where id=$1`, [m]), /approved outreach message is locked/, 'the approved message stays as it was');
    await refused(() => as(A, `insert into public.outreach(organization_id,prospect_id,content,evidence_ids,signal_ids,provider) values($1,$2,'Bonjour.','[]'::jsonb,$3::jsonb,'rule_based_v1')`,
      [orgA, r.p, JSON.stringify([r.s])]), /Invalid signal reference/, 'a new message citing it after « Pas pertinent »');
    assert.deepEqual(await auto(r.s), { ok: false, reason: 'ALREADY_REVIEWED' }, 'the system never comes back after a person');
    // The person may still confirm it themself: a NEW journal row; the signal row stays as it was (locked once journaled).
    const again = (await as(A, `select public.confirm_official_notice($1,'{event}','{}') r`, [r.s])).rows[0].r;
    assert.equal(again.ok, true);
    assert.equal((await sql(`select status from public.signals where id=$1`, [r.s])).rows[0].status, 'PENDING_REVIEW');
    assert.equal((await sql(`select prospectos_private.notice_confirmed($1) c`, [r.s])).rows[0].c, true);
  });

  await check('« HORS RÉCAP »: a member leaves a project out of the morning recap (audited); the recap skips it; others cannot', async () => {
    await sql(`insert into public.morning_digest_subscriptions(user_id,enabled,consented_at) values($1,true,now()) on conflict(user_id) do update set enabled=true,consented_at=now()`, [A]);
    const count = async () => (await as('service', `select count(*)::int n from public.morning_digest_signals($1,now()-interval '1 day',30) d where d.project_name='Démo incendie'`, [A])).rows[0].n;
    const before = await count();
    assert.ok(before > 0, 'the project is in the recap');
    await refused(() => as(B, `select public.set_project_digest($1,false)`, [proj]), /tenant member required/i, 'another organization');
    await refused(() => as(undefined, `select public.set_project_digest($1,false)`, [proj]), /permission denied/, 'anonymous');
    await as(A, `select public.set_project_digest($1,false)`, [proj]);
    assert.equal(await count(), 0, 'left out');
    assert.equal((await sql(`select count(*)::int n from public.events where kind='project.digest_excluded' and actor_id=$1 and payload->>'project_id'=$2`, [A, proj])).rows[0].n, 1);
    assert.equal((await sql(`select count(*)::int n from public.projects where id=$1`, [proj])).rows[0].n, 1, 'the project is kept');
    await as(A, `select public.set_project_digest($1,true)`, [proj]);
    assert.equal(await count(), before, 'back in');
  });
} catch (e) {
  results.push(['SETUP', 'FAIL', String(e?.message ?? e).split('\n')[0].slice(0, 300)]);
}
for (const [n, s, m] of results) console.log(`${s} ${n}${m ? ` — ${m}` : ''}`);
const failed = results.filter(r => r[1] !== 'PASS').length;
console.log(`\n${results.length - failed}/${results.length} passed`);
if (failed) process.exit(1);
