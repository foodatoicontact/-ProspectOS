// Migration 099 — the role data_runner and the mark is_demo (owner decisions of 22-23 Dec. 2026), on real PostgreSQL
// (PGlite) with the full migration chain. A member never sets is_demo; a project called « Démo, … » is not a demo; the role
// writes demo projects of one organization only, deletes nothing, changes no structure, reads no account nor payment.
// WITHOUT_099=1 runs the same checks without the migration: they must fail (proof the test exercises 099).
import { strict as assert } from 'node:assert';
import { readFile, readdir } from 'node:fs/promises';
import { PGlite } from '@electric-sql/pglite';

const read = path => readFile(new URL(path, import.meta.url), 'utf8');
const ORG = '4ea4f313-557b-4bfb-84ac-ea106a06e97b', OWNER = '00000000-0000-4000-8000-00000000000a';
const OTHER_ORG = '00000000-0000-4000-8000-0000000000b0', OTHER = '00000000-0000-4000-8000-00000000000b';
const DEMOS = ['07f01451-6a76-4429-8b8e-7dbc01a06bc2', 'a90037e5-bfac-481f-9c02-717ad6ca8853', '61ea6a2f-82ba-4b39-bda8-54841b39508f', '96ef25c2-859a-4b8f-aa1a-eddcec40f865'];
const DEMO = DEMOS[0], PLAIN = '00000000-0000-4000-8000-0000000000c1', FOREIGN = '00000000-0000-4000-8000-0000000000c2';
const db = new PGlite();
const sql = (text, params = []) => db.query(text, params);

// One transaction as the role, always rolled back: what a script could do, never what it leaves behind.
async function runner(fn) {
  await sql('reset role'); await sql('begin');
  // The session itself, not only the role: « set role » is then judged as it would be on a real connection.
  try { await sql('set local session authorization data_runner'); return await fn(); } finally { await sql('rollback'); await sql('set session authorization postgres'); }
}
async function member(user, fn) {
  await sql('reset role'); await sql('begin');
  try {
    await sql("select set_config('request.jwt.claim.sub',$1,true)", [user]);
    await sql('set local role authenticated'); return await fn();
  } finally { await sql('rollback'); await sql('reset role'); }
}
const results = [];
async function check(name, fn) {
  try { await fn(); results.push([name, 'PASS', '']); }
  catch (error) { results.push([name, 'FAIL', String(error?.message ?? error).replace(/\n/g, ' ').slice(0, 400)]); }
}
async function refused(operation, pattern, what) {
  let outcome = null;
  try { await operation(); } catch (error) { outcome = String(error?.message); }
  if (outcome === null) throw new Error(`BYPASS: ${what} was accepted by the database`);
  if (!pattern.test(outcome)) throw new Error(`${what}: refused for the wrong reason (${outcome})`);
}
const DENIED = /permission denied|must be owner|row-level security/;
const catalogue = async () => (await sql(`
  select 'col '||table_schema||'.'||table_name||'.'||column_name||' '||data_type||' '||coalesce(column_default,'')||' '||is_nullable x from information_schema.columns where table_schema in ('public','prospectos_private','data_runner')
  union all select 'fn '||p.oid::regprocedure||' '||md5(pg_get_functiondef(p.oid))||' '||coalesce(p.proacl::text,'') from pg_proc p join pg_namespace n on n.oid=p.pronamespace where n.nspname in ('public','prospectos_private','data_runner') and p.prokind='f'
  union all select 'pol '||polrelid::regclass||' '||polname||' '||coalesce(pg_get_expr(polqual,polrelid),'')||' '||coalesce(pg_get_expr(polwithcheck,polrelid),'') from pg_policy
  union all select 'trg '||tgrelid::regclass||' '||pg_get_triggerdef(oid) from pg_trigger where not tgisinternal
  union all select 'acl '||c.oid::regclass||' '||a.grantee::regrole||' '||a.privilege_type from pg_class c join pg_namespace n on n.oid=c.relnamespace, lateral aclexplode(c.relacl) a where n.nspname='public' and a.grantee<>0
  union all select 'colacl '||attrelid::regclass||'.'||attname||' '||g.grantee::regrole||' '||g.privilege_type from pg_attribute, lateral aclexplode(attacl) g where g.grantee<>0
  union all select 'nsp '||nspname from pg_namespace where nspname !~ '^pg_' union all select 'role '||rolname from pg_roles order by 1`)).rows.map(r => r.x);

const newProject = (name = 'Démo, Essai', demo = true, org = ORG) => sql(`insert into public.projects(organization_id,name,offer,is_demo) values($1,$2,'',$3) returning id`, [org, name, demo]);
const newProspect = (project, siren = '000000001') => sql(`insert into public.prospects(organization_id,project_id,name,siren,city) values($1,$2,'ALPHA',$3,'Paris') returning id`, [ORG, project, siren]);
const notice = (over = {}) => JSON.stringify([{ provider: 'bodacc', source_type: 'legal_announcement', signal_type: 'new_site', title: 'Transfert de siège publié au BODACC', excerpt: 'Commerce de gros',
  source_url: 'https://www.bodacc.fr/pages/annonces-commerciales-detail/?q.id=id:B202600010001', event_date: '2026-12-20', published_at: '2026-12-20', observed_at: '2026-12-21T00:00:00Z',
  event_key: 'bodacc:B202600010001:transfert', content_hash: 'a'.repeat(64), raw_metadata: { notice_id: 'B202600010001' }, ...over }]);
const save = (prospect, signals) => sql('select data_runner.save_signals($1,$2::jsonb) r', [prospect, signals]);

try {
  await db.exec(`create role anon nologin;create role authenticated nologin;create role service_role nologin bypassrls;create schema auth;
    create table auth.users(id uuid primary key,email text,email_confirmed_at timestamptz,raw_user_meta_data jsonb not null default '{}'::jsonb);
    create function auth.uid() returns uuid language sql stable as $$ select nullif(current_setting('request.jwt.claim.sub',true),'')::uuid $$;
    grant usage on schema auth,public to anon,authenticated,service_role;grant execute on function auth.uid() to anon,authenticated,service_role;`);
  await db.exec(await read('../db/schema.sql'));
  const files = (await readdir(new URL('../db/migrations/', import.meta.url))).filter(f => f.endsWith('.sql')).sort();
  const last = files.indexOf('099_data_runner.sql');
  assert.ok(last > 0, '099 present');
  for (const f of files.slice(0, last)) await db.exec(await read(`../db/migrations/${f}`));
  // The four demos exist before 099, as in production, next to a project that only looks like one.
  await db.exec(`insert into auth.users(id,email,email_confirmed_at) values('${OWNER}','owner@example.test',now()),('${OTHER}','other@example.test',now());
    insert into public.organizations(id,name,owner_id) values('${ORG}','Org A','${OWNER}'),('${OTHER_ORG}','Org B','${OTHER}');
    insert into public.memberships(organization_id,user_id,role) values('${ORG}','${OWNER}','owner'),('${OTHER_ORG}','${OTHER}','owner') on conflict do nothing;
    insert into public.projects(id,organization_id,name) values ${DEMOS.map((id, i) => `('${id}','${ORG}','Démo ${i}')`).join(',')},('${PLAIN}','${ORG}','Démo, Client réel'),('${FOREIGN}','${OTHER_ORG}','Démo, Ailleurs');
    insert into public.public_events(source,source_id,kind,siren,name,published_on,department,commune,activity,source_url,status) values
     ('bodacc','B202600010001','TRANSFERT_SIEGE','000000001','ALPHA','2026-12-20','75','Paris','Commerce de gros','https://www.bodacc.fr/pages/annonces-commerciales-detail/?q.id=id:B202600010001','ACTIVE'),
     ('bodacc','B202600010002','TRANSFERT_SIEGE','000000002','BETA','2026-12-20','75','Paris','Commerce de gros','https://www.bodacc.fr/pages/annonces-commerciales-detail/?q.id=id:B202600010002','ACTIVE');`);
  const before = await catalogue();
  if (!process.env.WITHOUT_099) {
    const text = await read('../db/migrations/099_data_runner.sql'), verify = await read('../db/migrations/checks/099_data_runner.sql');
    await db.exec(text); await db.exec(text); // applied twice: the same result
    await db.exec(verify);
  }

  await check('the four demos are marked, nothing else', async () => {
    assert.deepEqual((await sql('select id from public.projects where is_demo order by id')).rows.map(r => r.id), [...DEMOS].sort());
  });
  await check('a member never sets is_demo, at creation nor later, and keeps every other right', async () => {
    await refused(() => member(OWNER, () => newProject('Projet', true)), /permission denied/, 'is_demo at creation by a member');
    await refused(() => member(OWNER, () => sql('update public.projects set is_demo=true where id=$1', [PLAIN])), /permission denied/, 'is_demo by a member');
    await refused(() => member(OWNER, () => sql('update public.projects set is_demo=false where id=$1', [DEMO])), /permission denied/, 'is_demo removed by a member');
    await member(OWNER, async () => {
      assert.equal((await sql(`insert into public.projects(organization_id,name,offer) values($1,'Projet','x') returning is_demo`, [ORG])).rows[0].is_demo, false);
      assert.equal((await sql(`update public.projects set offer='y',name='Z' where id=$1 returning is_demo`, [PLAIN])).rows.length, 1);
    });
  });
  await check('the second lock: even with the column granted by mistake, the trigger refuses a member and the server role', async () => {
    await sql('begin');
    try {
      await sql('grant update(is_demo) on public.projects to authenticated'); await sql('grant select,insert,update on public.projects to service_role');
      await sql("select set_config('request.jwt.claim.sub',$1,true)", [OWNER]);
      for (const [role, text, params] of [['authenticated', 'update public.projects set is_demo=true where id=$1', [PLAIN]], ['service_role', 'update public.projects set is_demo=true where id=$1', [PLAIN]],
        ['service_role', `insert into public.projects(organization_id,name,is_demo) values($1,'x',true)`, [ORG]]]) {
        await sql('savepoint s'); await sql(`set local role ${role}`);
        await refused(() => sql(text, params), /is_demo_locked/, `is_demo by ${role}`);
        await sql('rollback to savepoint s');
      }
    } finally { await sql('rollback'); }
  });
  await check('renaming a project « Démo, X » gives nothing', async () => {
    await runner(async () => {
      assert.deepEqual((await sql('select id from public.projects order by id')).rows.map(r => r.id), [...DEMOS].sort(), 'only the marked ones are seen');
      assert.equal((await sql(`update public.projects set offer='x' where id=$1`, [PLAIN])).affectedRows, 0);
      await refused(() => newProspect(PLAIN), DENIED, 'a prospect in a project only called Démo');
    });
  });
  await check('a new demo from end to end: project, profile, prospect, notice, no recap, journal', async () => {
    await runner(async () => {
      await sql('select data_runner.start_run()');
      const id = (await newProject()).rows[0].id;
      await sql(`insert into public.watch_profiles(project_id,organization_id,trade_key,table_version,source,targets,events,zone,updated_by)
        values($1,$2,'integrateur-reseau','v7-2026-12-22','PHRASE','[{"key":"toutes","naf":[]}]','{TRANSFERT}','{"communes":[],"radius_km":0,"departments":["75"],"centre_label":null,"postal_codes":[]}',data_runner.actor())`, [id, ORG]);
      const p = (await newProspect(id)).rows[0].id;
      assert.deepEqual((await save(p, notice())).rows[0].r, { inserted: 1, duplicates: 0 });
      await sql('select data_runner.exclude_from_digest($1)', [id]);
      const counts = Object.fromEntries((await sql('select what,n from data_runner.counts() where project_id=$1', [id])).rows.map(r => [r.what, Number(r.n)]));
      assert.deepEqual(counts, { recap_off: 1, watch_profiles: 1, prospects: 1, set_apart: 0, notices_creation: 0, notices_vente: 0, notices_transfert: 1 });
      await sql('select data_runner.log_run($1,$2,$3,$4::jsonb)', ['scripts/demo/essai.sql', 'a'.repeat(40), 'apply', JSON.stringify([{ project_id: id, what: 'prospects', n: 1 }])]);
      await sql('set session authorization postgres');
      const journal = (await sql(`select actor_id,payload from public.events where kind='data_script.run' and organization_id=$1`, [ORG])).rows;
      assert.equal(journal.length, 1); assert.equal(journal[0].actor_id, OWNER);
      assert.deepEqual([journal[0].payload.script, journal[0].payload.sha, journal[0].payload.mode, journal[0].payload.role], ['scripts/demo/essai.sql', 'a'.repeat(40), 'apply', 'data_runner']);
      assert.ok(!JSON.stringify(journal).includes('ALPHA'), 'no company in the journal');
      assert.ok((await sql(`select 1 from public.events where kind='prospects.insert' and prospect_id=$1`, [p])).rows.length, 'the audit trail as in the app');
    });
  });
  await check('never outside: another organization, a project not marked, a record moved', async () => {
    await refused(() => runner(() => newProject('Démo, X', false)), DENIED, 'a project not marked');
    await refused(() => runner(() => newProject('Démo, X', true, OTHER_ORG)), DENIED, 'a demo of another organization');
    await refused(() => runner(() => sql('update public.projects set is_demo=true where id=$1', [PLAIN])), DENIED, 'marking an existing project');
    await refused(() => runner(() => sql('update public.projects set organization_id=$1 where id=$2', [OTHER_ORG, DEMO])), DENIED, 'moving a demo');
    await refused(() => runner(() => sql(`insert into public.watch_profiles(project_id,organization_id,trade_key,table_version,source,targets,events,zone,updated_by) values($1,$2,'btp','v7','PHRASE','[]','{TRANSFERT}','{}',null)`, [PLAIN, ORG])), DENIED, 'a profile elsewhere');
  });
  await check('the reserved functions refuse a record that is not a demo, and a notice that is not official', async () => {
    await sql("select set_config('request.jwt.claim.sub',$1,false)", [OWNER]);
    const plain = (await sql(`insert into public.prospects(organization_id,project_id,name,siren) values($1,$2,'ALPHA','000000001') returning id`, [ORG, PLAIN])).rows[0].id;
    const demo = (await sql(`insert into public.prospects(organization_id,project_id,name,siren) values($1,$2,'ALPHA','000000001') returning id`, [ORG, DEMO])).rows[0].id;
    await sql("select set_config('request.jwt.claim.sub','',false)");
    const go = (fn, start = true) => runner(async () => { if (start) await sql('select data_runner.start_run()'); return fn(); });
    await refused(() => go(() => save(plain, notice())), /not_a_demo_project/, 'a notice on a client record');
    await refused(() => go(() => sql('select data_runner.exclude_from_digest($1)', [PLAIN])), /not_a_demo_project/, 'the recap of a client project');
    await refused(() => go(() => sql('select data_runner.exclude_from_digest($1)', [FOREIGN])), /not_a_demo_project/, 'the recap of another organization');
    await refused(() => go(() => save(demo, notice()), false), /Authenticated tenant member required/, 'a run not started');
    for (const [what, over] of [['another provider', { provider: 'web' }], ['another text', { excerpt: 'Restauration' }], ['another address', { source_url: 'https://example.test/x' }],
      ['another company', { raw_metadata: { notice_id: 'B202600010002' }, source_url: 'https://www.bodacc.fr/pages/annonces-commerciales-detail/?q.id=id:B202600010002' }]])
      await refused(() => go(() => save(demo, notice(over))), /not_an_official_notice/, what);
    await refused(() => go(() => sql(`select data_runner.log_run('autre.sql',$1,'apply','[]')`, ['a'.repeat(40)])), /invalid_run/, 'a journal line without its script');
    await refused(() => go(() => sql(`select data_runner.log_run('scripts/demo/x.sql',$1,null,'[]')`, ['a'.repeat(40)])), /invalid_run/, 'a journal line without its mode');
  });
  await check('a company the register sets apart stays apart', async () => {
    await sql(`insert into public.company_cache(siren,name,active,individual,opposition,expires_at) values('000000003','GAMMA',true,false,true,now()+interval '1 day'),('000000004',null,true,true,false,now()+interval '1 day') on conflict do nothing`);
    await runner(async () => {
      await sql('select data_runner.start_run()');
      const p = (await newProspect(DEMO, '000000003')).rows[0].id;
      assert.equal((await sql('select registry_exclusion r from public.prospects where id=$1', [p])).rows[0].r, 'OPPOSED');
      await refused(() => sql('update public.prospects set registry_exclusion=null where id=$1', [p]), DENIED, 'lifting an opposition');
    });
    await refused(() => runner(async () => { await sql('select data_runner.start_run()'); await newProspect(DEMO, '000000004'); }), /registry_excluded/, 'a sole trader');
  });
  await check('no deletion, no structure, no account, no payment, no change of role', async () => {
    const forbidden = [
      ...['projects', 'watch_profiles', 'prospects', 'public_events', 'company_cache', 'events', 'signals', 'evidence'].map(t => `delete from public.${t}`),
      'truncate public.prospects cascade', 'create table public.x(a int)', 'create table data_runner.x(a int)', 'create schema x', 'alter table public.projects add column x int', 'drop table public.prospects',
      'drop policy data_runner_read on public.projects', 'alter table public.projects disable trigger project_demo_guard', 'create or replace function data_runner.org() returns uuid language sql as $$ select null::uuid $$',
      'select * from auth.users', 'select auth.uid()', 'select * from public.memberships', 'select * from public.organizations', 'select * from public.account_entitlements', 'select * from public.events',
      'select * from public.signals', 'select * from public.evidence', `insert into public.events(organization_id,kind,payload) values('${ORG}','x','{}')`, 'select name from public.public_events',
      'set role postgres', 'set role authenticated', 'set role service_role', 'grant data_runner to authenticated', 'alter role data_runner superuser', 'select prospectos_private.system_actor()',
      `update public.company_cache set opposition=false`, `update public.public_events set status='ACTIVE'`,
    ];
    for (const text of forbidden) await refused(() => runner(() => sql(text)), DENIED, text);
    const tables = (await sql(`select c.oid::regclass::text t from pg_class c join pg_namespace n on n.oid=c.relnamespace where n.nspname in ('public','prospectos_private') and c.relkind in ('r','v','m','p')`)).rows.map(r => r.t);
    const open = ['projects', 'watch_profiles', 'prospects', 'public_events', 'company_cache'];
    for (const t of tables) assert.equal((await sql(`select has_any_column_privilege('data_runner',$1,'select,insert,update') ok`, [t])).rows[0].ok, open.includes(t.replace('public.', '')), t);
  });
  await check('the functions of the role are its own', async () => {
    for (const role of ['anon', 'authenticated', 'service_role']) {
      await refused(async () => { await sql('begin'); try { await sql(`set local role ${role}`); await sql('select data_runner.start_run()'); } finally { await sql('rollback'); } }, /permission denied/, `start_run by ${role}`);
    }
  });
  await check('the rollback gives back the exact catalogue of before', async () => {
    assert.ok(!before.includes('role data_runner'));
    assert.notDeepEqual(await catalogue(), before, '099 is there');
    await db.exec(await read('../db/rollbacks/099_data_runner.down.sql'));
    assert.deepEqual(await catalogue(), before);
  });
} catch (error) { results.push(['setup', 'FAIL', String(error?.stack ?? error).slice(0, 900)]); }

const failed = results.filter(r => r[1] === 'FAIL');
for (const [name, state, note] of results) console.log(`${state} ${name}${note ? ` — ${note}` : ''}`);
console.log(`${results.length - failed.length}/${results.length}`);
process.exit(failed.length ? 1 : 0);
