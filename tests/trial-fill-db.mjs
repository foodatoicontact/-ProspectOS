// Migration 093 — remplissage automatique de l'essai (Owner decision (20 Dec. 2026), option A), on real PostgreSQL
// (PGlite) with the full migration chain. The first fill: only for a member, only on trial, once, at most 20, the three
// events only (transfer, takeover, creation), in the profile's zone and targets, never an opposed / sole trader / closed
// company nor a probable domiciliation, transfers first, never a company already in the project, no quota consumed. The
// nightly top-up: service role only, trial only, at most 10 a week, never a demo nor a test account. The raw opposition
// fields are kept. The day-6 reminder: claimed once, in the window, never for a test account, opt-out respected.
// WITHOUT_093=1 runs the same checks without the migration: they must fail (proof the test exercises 093).
import { strict as assert } from 'node:assert';
import { readFile, readdir } from 'node:fs/promises';
import { PGlite } from '@electric-sql/pglite';

const db = new PGlite();
const sql = (text, params = []) => db.query(text, params);
async function as(user, text, params = []) {
  await sql('reset role');
  await sql("select set_config('request.jwt.claim.sub', $1, false)", [user ?? '']);
  await sql(`set role ${user === undefined ? 'anon' : 'authenticated'}`);
  try { return await sql(text, params); } finally { await sql('reset role'); }
}
async function asService(text, params = []) {
  await sql('reset role');
  await sql("select set_config('request.jwt.claim.sub', '', false)");
  await sql('set role service_role');
  try { return await sql(text, params); } finally { await sql('reset role'); }
}
const results = [];
async function check(name, fn) {
  try { await fn(); results.push([name, 'PASS', '']); }
  catch (error) { results.push([name, "FAIL", String(error?.message ?? error).replace(/\n/g," ").slice(0,600)]); }
}
async function refused(operation, pattern, what) {
  let outcome;
  try { await operation(); outcome = null; } catch (error) { outcome = String(error?.message); }
  if (outcome === null) throw new Error(`BYPASS: ${what} was accepted by the database`);
  if (!pattern.test(outcome)) throw new Error(`refused for the wrong reason (${outcome})`);
}

try {
  await db.exec(`
    create role anon nologin;
    create role authenticated nologin;
    create role service_role nologin bypassrls;
    create schema auth;
    create table auth.users (id uuid primary key, email text);
    create function auth.uid() returns uuid language sql stable as $$
      select nullif(current_setting('request.jwt.claim.sub', true), '')::uuid
    $$;
    grant usage on schema auth, public to anon, authenticated, service_role;
    grant execute on function auth.uid() to anon, authenticated, service_role;
  `);
  await db.exec(await readFile(new URL('../db/schema.sql', import.meta.url), 'utf8'));
  const migrations = (await readdir(new URL('../db/migrations/', import.meta.url))).filter(f => f.endsWith('.sql')).sort()
    .filter(f => !(process.env.WITHOUT_093 && f.startsWith('093_')) && !(process.env.WITHOUT_101 && f.startsWith('101_')));
  assert.ok(process.env.WITHOUT_093 || migrations.includes('093_trial_fill.sql'), 'migration 093 present');
  for (const f of migrations) await db.exec(await readFile(new URL(`../db/migrations/${f}`, import.meta.url), 'utf8'));

  const T = '00000000-0000-4000-8000-0000000000a1', P = '00000000-0000-4000-8000-0000000000b1', X = '00000000-0000-4000-8000-0000000000c1';
  await sql(`insert into auth.users(id,email) values ($1,'trial@test'),($2,'paid@test'),($3,'other@test')`, [T, P, X]);
  const org = async user => (await as(user, `select public.create_organization('Org') id`)).rows[0].id;
  const project = async (user, o, name = 'P') => (await as(user, `insert into public.projects(organization_id,name) values($1,$2) returning id`, [o, name])).rows[0].id;
  const ctx = {};
  for (const [k, u] of Object.entries({ T, P, X })) { const o = await org(u); ctx[k] = { user: u, org: o, project: await project(u, o) }; }
  await sql(`insert into public.account_entitlements(user_id,plan,status,starts_at,expires_at) values ($1,'BETA','ACTIVE',now()-interval '5 days',now()+interval '2 days')
    on conflict(user_id) do update set plan='BETA',status='ACTIVE',starts_at=excluded.starts_at,expires_at=excluded.expires_at`, [T]);
  await sql(`insert into public.account_entitlements(user_id,plan,status,starts_at,expires_at) values ($1,'PRO','ACTIVE',now()-interval '5 days',now()+interval '30 days')
    on conflict(user_id) do update set plan='PRO',status='ACTIVE',starts_at=excluded.starts_at,expires_at=excluded.expires_at`, [P]);
  await sql(`insert into public.account_entitlements(user_id,plan,status,starts_at,expires_at) values ($1,'BETA','ACTIVE',now()-interval '5 days',now()+interval '2 days')
    on conflict(user_id) do update set plan='BETA',status='ACTIVE',starts_at=excluded.starts_at,expires_at=excluded.expires_at`, [X]);
  const profile = (c, deps = ['77']) => sql(`insert into public.watch_profiles(project_id,organization_id,source,table_version,trade_key,targets,zone,events)
    values($1,$2,'SITE','v5','securite-incendie','[{"key":"t","naf":["43"]}]',jsonb_build_object('departments',$3::jsonb,'communes','[]'::jsonb,'postal_codes','[]'::jsonb),
    array['TRANSFERT','REPRISE','CREATION','FUSION'])`, [c.project, c.org, JSON.stringify(deps)]);
  for (const c of [ctx.T, ctx.P]) await profile(c);

  // The zone's notices: 30 eligible creations + 3 transfers + 2 takeovers in 77 (activity 43), and the excluded ones.
  let n = 0;
  const company = (siren, o = {}) => sql(`insert into public.company_cache(siren,name,naf,legal_form,employee_band,active,individual,opposition,department,commune,fetched_at,expires_at)
    values($1,$2,$3,'5710','01',$4,$5,$6,$7,'Melun',now(),now()+interval '30 days')`, [siren, o.individual ? null : (o.name ?? `SOCIETE ${siren}`), o.naf ?? '43.22A', o.active ?? true, o.individual ?? false, o.opposition ?? false, o.dep ?? '77']);
  const notice = (kind, siren, o = {}) => { n++; return sql(`insert into public.public_events(source,source_id,kind,siren,published_on,department,commune,activity,source_url,address_key)
    values('bodacc',$1,$2,$3,current_date-$4::int,$5,'Melun','Travaux de plomberie et chauffage',$6,
    case when $2 in ('CREATION','TRANSFERT_SIEGE') then encode(sha256(convert_to($7::text,'UTF8')),'hex') end)`,
    [`A${n}`, kind, siren, o.days ?? 3, o.dep ?? '77', `https://www.bodacc.fr/pages/annonces-commerciales-detail/?q.id=id:A${n}`, o.addr ?? `k${n}`]); };
  const sir = i => String(100000000 + i);
  for (let i = 1; i <= 30; i++) { await company(sir(i)); await notice('CREATION', sir(i), { days: 1 + (i % 20) }); }
  for (let i = 31; i <= 33; i++) { await company(sir(i)); await notice('TRANSFERT_SIEGE', sir(i)); }
  for (let i = 34; i <= 35; i++) { await company(sir(i)); await notice('VENTE_FONDS', sir(i)); }
  await company(sir(40), { opposition: true }); await notice('TRANSFERT_SIEGE', sir(40));
  await company(sir(41), { individual: true }); await notice('TRANSFERT_SIEGE', sir(41));
  await company(sir(42), { active: false }); await notice('TRANSFERT_SIEGE', sir(42));
  await company(sir(43), { naf: '56.10A' }); await notice('TRANSFERT_SIEGE', sir(43));
  await company(sir(44), { dep: '75' }); await notice('TRANSFERT_SIEGE', sir(44), { dep: '75' });
  await company(sir(45)); await notice('TRANSFERT_SIEGE', sir(45), { days: 45 });
  await company(sir(46)); await notice('ETABLISSEMENT', sir(46));
  for (let i = 50; i <= 55; i++) { await company(sir(i)); await notice('TRANSFERT_SIEGE', sir(i), { addr: 'domiciliation-1' }); }
  const EXCLUDED = [40, 41, 42, 43, 44, 45, 46, 50, 51, 52, 53, 54, 55].map(sir);
  const fill = c => as(c.user, `select public.fill_trial_today($1) r`, [c.project]).then(r => r.rows[0].r);
  const sirens = async c => (await sql(`select p.siren,s.title,s.raw_metadata->>'origin' origin from public.prospects p join public.signals s on s.prospect_id=p.id where p.project_id=$1 order by s.created_at,p.siren`, [c.project])).rows;

  await check('A_RAW_FIELDS: the register’s raw opposition fields are stored with the verdict', async () => {
    await asService(`select public.upsert_company_cache($1::jsonb)`, [JSON.stringify([{ siren: '999999991', name: 'RAW', naf: '43.22A', legal_form: '5710', employee_band: '01', active: true, individual: false,
      opposition: true, department: '77', commune: 'Melun', statut_diffusion: 'P', opposition_diffusion_commerciale: null }])]);
    const r = (await sql(`select opposition,statut_diffusion,opposition_diffusion_commerciale from public.company_cache where siren='999999991'`)).rows[0];
    assert.deepEqual(r, { opposition: true, statut_diffusion: 'P', opposition_diffusion_commerciale: null });
  });
  await check('B_FIRST_FILL: 20 companies at most, transfers then takeovers then creations, no excluded one, no quota', async () => {
    const r = await fill(ctx.T);
    assert.equal(r.state, 'done', JSON.stringify(r)); assert.equal(r.added, 20, JSON.stringify(r)); assert.deepEqual(r.by_event, { TRANSFERT: 3, REPRISE: 2, CREATION: 15 });
    const rows = await sirens(ctx.T); assert.equal(rows.length, 20);
    // Transfers and takeovers come first: all five are in, and only 15 creations fill the rest.
    for (const i of [31, 32, 33, 34, 35]) assert.ok(rows.some(x => x.siren === sir(i)), `${sir(i)} first`);
    assert.equal(rows.filter(x => x.title.startsWith('Création')).length, 15);
    for (const x of rows) { assert.ok(!EXCLUDED.includes(x.siren), `${x.siren} must be excluded`); assert.equal(x.origin, 'trial_fill'); }
    assert.equal(Number((await sql(`select count(*) n from prospectos_private.discovery_quota_usage`)).rows[0].n), 0, 'no quota consumed');
    assert.ok(r.zone_notices >= 35 && r.zone_read >= 35);
  });
  await check('C_ONCE: a second call adds nothing', async () => {
    const r = await fill(ctx.T); assert.equal(r.state, 'already_filled'); assert.equal((await sirens(ctx.T)).length, 20);
  });
  await check('D_TRIAL_ONLY: a paying account gets nothing', async () => {
    const r = await fill(ctx.P); assert.equal(r.state, 'not_trial'); assert.equal((await sirens(ctx.P)).length, 0);
  });
  await check('E_MEMBER_ONLY: another organization’s member is refused; anon cannot call', async () => {
    await refused(() => as(X, `select public.fill_trial_today($1)`, [ctx.T.project]), /Project access required/, 'fill another org');
    await refused(() => as(undefined, `select public.fill_trial_today($1)`, [ctx.T.project]), /permission denied/, 'anon fill');
  });
  await check('F_TOPUP: service only, at most 10 a week, only the rest of the zone, under a member’s identity', async () => {
    await refused(() => as(T, `select public.trial_topup($1)`, [ctx.T.project]), /permission denied/, 'member calling the top-up');
    const list = (await asService(`select array_agg(x) ids from public.trial_topup_projects() x`)).rows[0].ids ?? [];
    assert.deepEqual(list, [ctx.T.project]);
    const a = (await asService(`select public.trial_topup($1) r`, [ctx.T.project])).rows[0].r;
    assert.equal(a.added, 10); assert.equal((await sirens(ctx.T)).filter(x => x.origin === 'trial_topup').length, 10);
    const b = (await asService(`select public.trial_topup($1) r`, [ctx.T.project])).rows[0].r;
    assert.equal(b.state, 'week_full'); assert.equal(b.added, 0);
    assert.equal(Number((await sql(`select count(*) n from public.audit_log where entity_type='prospects' and organization_id=$1 and actor_id is null`, [ctx.T.org]).catch(() => ({ rows: [{ n: 0 }] }))).rows[0].n), 0, 'every write names a member');
  });
  await check('G_TOPUP_NEVER_DEMO_OR_TEST: a project out of the recap, or a test account, is never topped up', async () => {
    const demo = await project(T, ctx.T.org, 'Démo'); await profile({ project: demo, org: ctx.T.org });
    await sql(`update public.projects set digest_excluded_at=now() where id=$1`, [demo]);
    assert.equal((await asService(`select public.trial_topup($1) r`, [demo])).rows[0].r.state, 'not_trial');
    await sql(`insert into prospectos_private.test_accounts(organization_id) values($1)`, [ctx.T.org]);
    assert.equal((await asService(`select count(*) n from public.trial_topup_projects()`)).rows[0].n, 0);
    await sql(`delete from prospectos_private.test_accounts where organization_id=$1`, [ctx.T.org]);
  });
  await check('G2_EVERY_COMPANY: « toutes les sociétés » saved with its list of activities brings companies; never a holding nor an SCI', async () => {
    // Owner request (26 Dec. 2026): the profile kept by the application (src/onboarding/preview-naf.ts), read by the same function.
    const { storedTargets } = await import('../src/onboarding/preview-naf.ts');
    const { tradeByKey } = await import('../src/onboarding/target-table.ts');
    await company(sir(60), { naf: '64.20Z' }); await notice('TRANSFERT_SIEGE', sir(60));
    await company(sir(61), { naf: '68.20B' }); await notice('TRANSFERT_SIEGE', sir(61));
    await company(sir(62), { naf: '70.10Z' }); await notice('TRANSFERT_SIEGE', sir(62));
    await company(sir(63), { naf: '86.21Z' }); await notice('TRANSFERT_SIEGE', sir(63));
    const save = async (targets, name) => { const id = await project(T, ctx.T.org, name); await sql(`insert into public.watch_profiles(project_id,organization_id,source,table_version,trade_key,targets,zone,events)
      values($1,$2,'SITE','v10','protection-sociale',$3::jsonb,'{"departments":["77"],"communes":[],"postal_codes":[]}',array['TRANSFERT','REPRISE','CREATION'])`, [id, ctx.T.org, JSON.stringify(targets)]); return { user: T, project: id }; };
    const before = await fill(await save([{ key: 'toutes', naf: [] }], 'Avant')); assert.equal(before.state, 'no_profile', 'the empty trial this repairs');
    const c = await save(storedTargets(tradeByKey('protection-sociale').targets), 'Après'); const r = await fill(c);
    assert.equal(r.state, 'done', JSON.stringify(r)); assert.equal(r.added, 20, JSON.stringify(r));
    const got = (await sirens(c)).map(x => x.siren); for (const i of [43, 63]) assert.ok(got.includes(sir(i)), `${sir(i)}: any activity`);
    for (const i of [60, 61, 62, 40, 41, 42, 44, 45, 46, 50, 51, 52, 53, 54, 55]) assert.ok(!got.includes(sir(i)), `${sir(i)} must be excluded`);
  });
  // Migration 101 (owner decision, 26 Dec. 2026). WITHOUT_101=1 runs the same check without it: it must fail.
  await check('G3_EVERY_NOTICE: a notice without an activity, or with a long one, is taken; its excerpt says only what the notice states', async () => {
    const long = 'Travaux de plomberie, chauffage, climatisation. '.repeat(10).trim().slice(0, 480);
    const bare = (k, i, o = {}) => sql(`insert into public.public_events(source,source_id,kind,siren,published_on,department,commune,postal_code,activity,source_url,address_key)
      values('bodacc',$1,$2,$3,current_date-2,'48',$4,$5,$6,$7,case when $2 in ('CREATION','TRANSFERT_SIEGE') then encode(sha256(convert_to($8::text,'UTF8')),'hex') end)`,
      [`B${i}`, k, sir(i), o.town === undefined ? 'Mende' : o.town, o.cp === undefined ? '48000' : o.cp, o.activity ?? null, `https://www.bodacc.fr/pages/annonces-commerciales-detail/?q.id=id:B${i}`, o.addr ?? `b${i}`]);
    for (let i = 300; i <= 315; i++) await company(sir(i), { dep: '48', opposition: i === 305 });
    await bare('TRANSFERT_SIEGE', 300); await bare('VENTE_FONDS', 301); await bare('CREATION', 302, { activity: long }); await bare('CREATION', 303, { activity: ' ' });
    await bare('TRANSFERT_SIEGE', 304, { town: null, cp: null }); await bare('TRANSFERT_SIEGE', 305);
    // Still refused: an opposed company (305) and six companies at one same address (a probable domiciliation, 310 to 315).
    for (let i = 310; i <= 315; i++) await bare('TRANSFERT_SIEGE', i, { addr: 'domiciliation-48' });
    const c = { user: T, org: ctx.T.org, project: await project(T, ctx.T.org, 'Toutes les annonces') }; await profile(c, ['48']);
    const got = await fill(c); assert.equal(got.added, 5, JSON.stringify(got)); assert.deepEqual(got.by_event, { TRANSFERT: 2, REPRISE: 1, CREATION: 2 });
    const ex = Object.fromEntries((await sql(`select p.siren,s.excerpt from public.prospects p join public.signals s on s.prospect_id=p.id where p.project_id=$1`, [c.project])).rows.map(x => [x.siren, x.excerpt]));
    const day = (await sql(`select to_char(current_date-2,'DD/MM/YYYY') d`)).rows[0].d;
    assert.deepEqual(ex, { [sir(300)]: `Annonce officielle BODACC du ${day} : transfert de siège, 48000 Mende.`, [sir(301)]: `Annonce officielle BODACC du ${day} : reprise d’un fonds de commerce, 48000 Mende.`,
      [sir(302)]: long, [sir(303)]: `Annonce officielle BODACC du ${day} : création d’entreprise, 48000 Mende.`, [sir(304)]: `Annonce officielle BODACC du ${day} : transfert de siège.` });
    assert.equal((await sql(`select has_function_privilege('authenticated','prospectos_private.trial_fill(uuid,int,text)','execute') a`)).rows[0].a, false, 'called by its two callers only');
    await sql(`update public.projects set digest_excluded_at=now() where id=$1`, [c.project]); // out of the day-6 reminder below
  });
  await check('H_DAY6: claimed once in the window, with its notification kind; never for a test account; opt-out respected', async () => {
    await sql(`insert into public.user_app_settings(user_id,push_trial) values($1,true) on conflict(user_id) do update set push_trial=true`, [T]);
    await sql(`insert into public.push_subscriptions(user_id,endpoint,p256dh,auth) values($1,'https://push.example/1',$2,$3)`, [T, 'B'.repeat(87), 'a'.repeat(22)]);
    await sql(`insert into prospectos_private.test_accounts(organization_id) values($1)`, [ctx.X.org]);
    const first = (await asService(`select public.claim_trial_day6(50) r`)).rows[0].r;
    assert.deepEqual(first.map(x => x.user_id), [T], 'only the measured trial owner');
    assert.deepEqual(first[0].departments, ['77']);
    assert.equal((await sql(`select kind from prospectos_private.user_push_queue where user_id=$1`, [T])).rows.map(x => x.kind).join(), 'TRIAL_DAY6');
    assert.equal((await asService(`select public.claim_trial_day6(50) r`)).rows[0].r.length, 0, 'never twice');
    await asService(`select public.finish_trial_day6($1,false)`, [ctx.T.org]);
    await asService(`select public.trial_reminder_opt_out($1)`, [T]);
    assert.equal((await asService(`select public.claim_trial_day6(50) r`)).rows[0].r.length, 0, 'opted out');
    await refused(() => as(T, `select public.claim_trial_day6(5)`), /permission denied/, 'member claiming reminders');
  });
  await check('I_STATUS: the banner’s reading, member only', async () => {
    const r = (await as(T, `select public.trial_fill_status($1) r`, [ctx.T.project])).rows[0].r;
    assert.equal(r.trial, true); assert.equal(r.filled, 30); assert.deepEqual(r.departments, ['77']); assert.ok(r.zone_notices >= 35 && r.zone_read === r.zone_notices);
    assert.equal((await as(P, `select public.trial_fill_status($1) r`, [ctx.P.project])).rows[0].r.trial, false);
    await refused(() => as(X, `select public.trial_fill_status($1)`, [ctx.T.project]), /Project access required/, 'status of another org');
  });
} catch (error) {
  results.push(['SETUP', 'FAIL', String(error?.message ?? error).split('\n')[0]]);
} finally {
  await db.close();
}
for (const [name, status, detail] of results) console.log(`${status}  ${name}${detail ? ` — ${detail}` : ''}`);
const failed = results.filter(r => r[1] !== 'PASS');
console.log(`\n${results.length - failed.length}/${results.length} PASS`);
if (failed.length) process.exit(1);
