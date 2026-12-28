// Migration 094 — vérification des fiches d'essai dès le remplissage (Owner decision (20 Dec. 2026)), on real PostgreSQL
// (PGlite) with the full migration chain. ONE run per project (a second claim is refused until the first finishes or is
// 3 minutes old); ONE register limit shared by every caller (5 a second, never more than 10); both service role only;
// trial_fill_status says whether there is a target and how many trial companies are verified / still to verify.
// WITHOUT_094=1 runs the same checks without the migration: they must fail (proof the test exercises 094).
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
  catch (error) { results.push([name, 'FAIL', String(error?.message ?? error).replace(/\n/g, ' ').slice(0, 600)]); }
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
    .filter(f => !(process.env.WITHOUT_094 && f.startsWith('094_')));
  assert.ok(process.env.WITHOUT_094 || migrations.includes('094_trial_verify.sql'), 'migration 094 present');
  for (const f of migrations) await db.exec(await readFile(new URL(`../db/migrations/${f}`, import.meta.url), 'utf8'));

  const T = '00000000-0000-4000-8000-0000000000a1', X = '00000000-0000-4000-8000-0000000000c1';
  await sql(`insert into auth.users(id,email) values ($1,'trial@test'),($2,'other@test')`, [T, X]);
  const org = async user => (await as(user, `select public.create_organization('Org') id`)).rows[0].id;
  const project = async (user, o) => (await as(user, `insert into public.projects(organization_id,name) values($1,'P') returning id`, [o])).rows[0].id;
  const oT = await org(T), pT = await project(T, oT), oX = await org(X), pX = await project(X, oX);
  await sql(`insert into public.account_entitlements(user_id,plan,status,starts_at,expires_at) values ($1,'BETA','ACTIVE',now()-interval '1 day',now()+interval '6 days')
    on conflict(user_id) do update set plan='BETA',status='ACTIVE',starts_at=excluded.starts_at,expires_at=excluded.expires_at`, [T]);

  await check('one run per project — a second claim is refused while the first runs', async () => {
    assert.equal((await asService(`select public.claim_trial_verify($1) ok`, [pT])).rows[0].ok, true);
    assert.equal((await asService(`select public.claim_trial_verify($1) ok`, [pT])).rows[0].ok, false, 'double click');
    assert.equal((await asService(`select public.claim_trial_verify($1) ok`, [pX])).rows[0].ok, true, 'another project is free');
    await asService(`select public.finish_trial_verify($1,20,18,2)`, [pT]);
    assert.equal((await asService(`select public.claim_trial_verify($1) ok`, [pT])).rows[0].ok, true, 'free again once finished');
    await sql(`update prospectos_private.trial_verify_runs set started_at=now()-interval '4 minutes' where project_id=$1`, [pX]);
    assert.equal((await asService(`select public.claim_trial_verify($1) ok`, [pX])).rows[0].ok, true, 'a dead run (3 minutes) is taken over');
  });

  await check('one register limit for everybody — 5 a second, then a wait; never more than 6', async () => {
    // Counted per second of the database's own clock: the calls may well cross from one second to the next (27 Dec. 2026: a slow
    // CI machine did, and the total over two seconds was read as a limit exceeded).
    const perSecond = async (max, calls) => {
      await sql(`delete from prospectos_private.register_pace`);
      await sql(`begin`);
      try {
        await sql('set local role service_role');
        const waits = [];
        for (let i = 0; i < calls; i++) waits.push((await sql(`select public.take_register_read($1) w`, [max])).rows[0].w);
        await sql('reset role');
        const seconds = (await sql(`select reads from prospectos_private.register_pace`)).rows.map(r => r.reads);
        return { waits, seconds, granted: waits.filter(w => w === 0).length };
      } finally { await sql('rollback'); }
    };
    for (const [asked, limit] of [[5, 5], [500, 6]]) {
      const { waits, seconds, granted } = await perSecond(asked, 60);
      const why = JSON.stringify({ asked, seconds, waits });
      assert.ok(Math.max(...seconds) === limit, `${limit} in a full second, whatever the caller asks: ${why}`);
      assert.ok(granted <= limit * seconds.length, `never more than ${limit} for each second: ${why}`);
      assert.ok(waits.every(w => w >= 0 && w <= 1000) && waits.some(w => w > 0), `then a wait in milliseconds: ${why}`);
    }
  });

  await check('register_pace stays small — the rows older than one minute are deleted at each new second', async () => {
    await sql(`delete from prospectos_private.register_pace`);
    await sql(`insert into prospectos_private.register_pace(window_start,reads) select date_trunc('second',now())-make_interval(secs=>g),1 from generate_series(61,3600) g`);
    assert.equal((await sql(`select count(*)::int n from prospectos_private.register_pace`)).rows[0].n, 3540);
    await asService(`select public.take_register_read(6)`);
    const left = (await sql(`select count(*)::int n, min(window_start) m from prospectos_private.register_pace`)).rows[0];
    assert.ok(left.n <= 61, `${left.n} rows left`);
  });

  await check('service role only — a member or a visitor can neither claim, finish nor take a read', async () => {
    await refused(() => as(T, `select public.claim_trial_verify($1)`, [pT]), /permission denied/, 'member claim');
    await refused(() => as(T, `select public.finish_trial_verify($1,1,1,0)`, [pT]), /permission denied/, 'member finish');
    await refused(() => as(T, `select public.take_register_read(5)`), /permission denied/, 'member read');
    await refused(() => as(undefined, `select public.take_register_read(5)`), /permission denied/, 'visitor read');
    await refused(() => as(T, `select * from prospectos_private.trial_verify_runs`), /permission denied/, 'member table');
  });

  await check('trial_fill_status — target, to verify / verified, the run; a member of another organisation is refused', async () => {
    const before = (await as(T, `select public.trial_fill_status($1) s`, [pT])).rows[0].s;
    assert.equal(before.has_profile, false, 'no target yet');
    await sql(`insert into public.watch_profiles(project_id,organization_id,source,table_version,trade_key,targets,zone,events)
      values($1,$2,'SITE','v5','securite-incendie','[{"key":"t","naf":["43"]}]','{"departments":["77"],"communes":[],"postal_codes":[]}',array['TRANSFERT','REPRISE','CREATION'])`, [pT, oT]);
    const pr = (await as(T, `insert into public.prospects(organization_id,project_id,name) values($1,$2,'A') returning id`, [oT, pT])).rows[0].id;
    for (const k of ['a', 'b']) await asService(`select public.save_signals($1,null,jsonb_build_array(jsonb_build_object('provider','bodacc','source_type','legal_announcement',
      'signal_type','new_site','title','Création d’entreprise publiée au BODACC','excerpt','x','source_url','https://www.bodacc.fr/a/'||$2,
      'event_key','bodacc:'||$2||':creation','content_hash',md5($2),'raw_metadata',jsonb_build_object('origin','trial_fill')))))`, [pr, k]).catch(() => null);
    const s = (await as(T, `select public.trial_fill_status($1) s`, [pT])).rows[0].s;
    assert.equal(s.has_profile, true);
    assert.equal(typeof s.to_verify, 'number'); assert.equal(typeof s.verified, 'number');
    assert.equal(s.verify.running, true, 'the claim above is still running');
    await refused(() => as(X, `select public.trial_fill_status($1)`, [pT]), /Project access required/, 'another organisation');
  });
} catch (error) {
  results.push(['SETUP', 'FAIL', String(error?.message ?? error).slice(0, 600)]);
}
for (const [n, r, d] of results) console.log(`${r} ${n}${d ? ` — ${d}` : ''}`);
const failed = results.filter(r => r[1] !== 'PASS').length;
console.log(`${results.length - failed}/${results.length} checks passed`);
process.exit(failed ? 1 : 0);
