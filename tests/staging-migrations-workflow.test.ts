// The generic staging migration tool (.github/workflows/staging-migrations.yml + scripts/staging-migrate.sh): manual
// trigger only, the prospectos-staging Environment, the secret read only by the guarded step, inputs passed through env
// (never interpolated into a shell), the migrations taken from the selected ref pinned to its SHA while the runner comes
// from the workflow's own commit, and the script's guards — exercised here in guard-only mode, which never connects.
// The database behaviour (discovery, lock, history, rollback) is proved on a real PostgreSQL: tests/staging-migrate-realpg.sh.
import test from 'node:test';
import assert from 'node:assert/strict';
import {readFile,readdir,mkdtemp} from 'node:fs/promises';
import {spawnSync,execSync} from 'node:child_process';
import {tmpdir} from 'node:os';
import {join} from 'node:path';

const root=new URL('..',import.meta.url);
const wf=await readFile(new URL('.github/workflows/staging-migrations.yml',root),'utf8');
const script=await readFile(new URL('scripts/staging-migrate.sh',root),'utf8');
const STAGING='ggilyurgopsjrpnvxovl',PROD='vptqxhlxwiljfbkybqej';

test('workflow: manual only, staging Environment, read-only token, one guarded step holding the secret',()=>{
 assert.match(wf,/^on:\n  workflow_dispatch:\n/m);
 assert.doesNotMatch(wf,/^\s*(push|pull_request|pull_request_target|schedule|workflow_run|repository_dispatch):/m,'no automatic trigger');
 assert.match(wf,/environment: prospectos-staging/);
 assert.match(wf,/permissions:\n  contents: read\n/);
 assert.match(wf,/concurrency:\n  group: staging-migrations\n  cancel-in-progress: false/);
 assert.equal([...wf.matchAll(/secrets\.[A-Z_]+/g)].map(m=>m[0]).join(','),'secrets.SUPABASE_STAGING_DB_URL','one secret, once');
 assert.equal([...wf.matchAll(/persist-credentials: false/g)].length,2);
 assert.doesNotMatch(wf,new RegExp(PROD),'the production ref never appears in the workflow');
 for(const run of wf.matchAll(/run: \|?\n?([\s\S]*?)(?=\n      - |\n?$)/g))assert.doesNotMatch(run[1],/\$\{\{/,'no ${{ }} inside run');
 assert.doesNotMatch(wf,/STAGING_MIGRATE_ALLOW_LOCALHOST|STAGING_MIGRATE_GUARD_ONLY/,'test switches are never set by the workflow');
 assert.match(wf,/echo "::add-mask::\$SUPABASE_STAGING_DB_URL"/);
});

test('workflow: the migrations come from the selected ref, pinned to its SHA; the runner from the workflow’s own commit',()=>{
 for(const k of ['ref','expected_sha','confirm_project_ref'])assert.match(wf,new RegExp(`\\n      ${k}:\\n        description: [^\\n]+\\n        required: true\\n        type: string`),k);
 const validate=wf.slice(wf.indexOf('Validate inputs'),wf.indexOf('Checkout the runner'));
 assert.match(validate,/INPUT_REF: \$\{\{ inputs\.ref \}\}/);assert.match(validate,/\^\[0-9a-f\]\{40\}\$/);assert.match(validate,/\*\.\.\*/);
 assert.ok(wf.indexOf('Validate inputs')<wf.indexOf('actions/checkout'),'inputs validated before any checkout');
 const tool=wf.slice(wf.indexOf('Checkout the runner'),wf.indexOf('Checkout the migrations'));
 assert.match(tool,/path: tool/);assert.doesNotMatch(tool,/ref:/,'the runner is the workflow’s own commit');
 const target=wf.slice(wf.indexOf('Checkout the migrations'),wf.indexOf('PostgreSQL client'));
 assert.match(target,/ref: \$\{\{ inputs\.ref \}\}/);assert.match(target,/path: target/);
 assert.match(wf,/EXPECTED_SHA: \$\{\{ inputs\.expected_sha \}\}/);assert.match(wf,/STAGING_MIGRATE_TARGET: target/);assert.match(wf,/bash tool\/scripts\/staging-migrate\.sh/);
});

test('script: generic (no migration name or MD5 hard-coded), strict shell, one session holding an advisory lock, atomic apply + record',async()=>{
 assert.match(script,/^set -euo pipefail$/m);assert.match(script,/ON_ERROR_STOP=1/);
 // Owner decision (13 Dec. 2026): migration names appear ONLY in the two frozen legacy lists (checked name by name in the
 // legacy test below); nowhere else in the runner.
 const outsideLegacy=script.replace(/^LEGACY_APPLIED_UNRECORDED=\([^)]*\)$/m,'').replace(/^LEGACY_NEVER_APPLIED=\([^)]*\)$/m,'');
 assert.equal([...script.matchAll(/^LEGACY_(APPLIED_UNRECORDED|NEVER_APPLIED)=\(/gm)].length,2,'exactly the two frozen lists');
 assert.doesNotMatch(outsideLegacy,/[0-9]{3}_[a-z]+_[a-z]/,'no migration name in the runner outside the frozen legacy lists');assert.doesNotMatch(script,/[0-9a-f]{32}/,'no pinned checksum');
 assert.match(script,/pg_try_advisory_lock\(hashtextextended\('\$LOCK_KEY',0\)\)/);assert.match(script,/LOCK_KEY="prospectos:staging-migrations"/);
 assert.equal([...script.matchAll(/"\$\{PSQL\[@\]\}" "\$\{VARS\[@\]\}" -f "\$DRIVER"/g)].length,1,'all migrations run through ONE psql session');
 const driver=script.slice(script.indexOf('echo "begin;"'),script.indexOf('echo "commit;"'));
 assert.match(driver,/\\\\ir body_\$i\.sql/);assert.match(driver,/check_\$i\.sql/);assert.match(driver,/insert into supabase_migrations\.schema_migrations/,'recorded inside the same transaction');
 assert.doesNotMatch(script,/echo[^\n]*\$(URL|SUPABASE_STAGING_DB_URL)/,'the connection string is never echoed');
 assert.doesNotMatch(script,/\| *(head|tail)\b/,'no SIGPIPE-prone pipe under pipefail');
 assert.match(script,/"\$ON_GITHUB" = 0 \]/,'the localhost switch is ignored on GitHub runners');
 // Optional per-migration checks are read from the TARGET ref (db/migrations/checks/<name>.sql), never from the runner.
 assert.match(script,/MIGRATIONS_DIR="\$TARGET\/db\/migrations"/);assert.match(script,/if \[ -f "\$MIGRATIONS_DIR\/checks\/\$n\.sql" \]; then cp "\$MIGRATIONS_DIR\/checks\/\$n\.sql"/);
});

const sh=new URL('scripts/staging-migrate.sh',root).pathname;
const run=(env:Record<string,string>)=>spawnSync('bash',[sh],{env:{PATH:process.env.PATH!,STAGING_MIGRATE_GUARD_ONLY:'1',...env},encoding:'utf8'});
const ok=(url:string,extra:Record<string,string>={})=>run({CONFIRM_PROJECT_REF:STAGING,SUPABASE_STAGING_DB_URL:url,...extra});
const DIRECT=`postgresql://postgres:pw@db.${STAGING}.supabase.co:5432/postgres?sslmode=require`;
test('guards: the staging project only (direct host or its pooler user); production refused in every form; sslmode on GitHub',()=>{
 for(const url of [DIRECT,`postgresql://postgres.${STAGING}:pw@aws-0-eu-west-1.pooler.supabase.com:6543/postgres?sslmode=require`,`postgresql://postgres:pw@db.${STAGING}.supabase.co:5432/postgres`]){
  const r=ok(url);assert.equal(r.status,0,r.stderr);assert.match(r.stdout,/Guard-only mode: no connection made/);assert.doesNotMatch(r.stdout+r.stderr,/pw@/,'never printed');
 }
 const refused:[string,RegExp,Record<string,string>?][]=[
  [`postgresql://postgres:pw@db.${PROD}.supabase.co:5432/postgres`,/PRODUCTION/],
  [`postgresql://postgres.${PROD}:pw@aws-0-eu-west-1.pooler.supabase.com:6543/postgres`,/PRODUCTION/],
  [`postgresql://postgres.${STAGING}:pw@aws-0-eu-west-1.pooler.supabase.com:6543/postgres?options=${PROD}`,/PRODUCTION/],
  [`postgresql://postgres:pw@aws-0-eu-west-1.pooler.supabase.com:6543/postgres`,/pooler user/],
  [`postgresql://postgres:pw@db.otherproject.supabase.co:5432/postgres`,/not the staging project/],
  [`postgresql://postgres:pw@db.${STAGING}.supabase.co:5432/postgres?host=evil.example`,/only sslmode/],
  [`postgresql://postgres:pw@db.${STAGING}.supabase.co:5432/postgres?sslmode=disable`,/only sslmode/],
  [`postgresql://postgres.${STAGING}@127.0.0.1:5432/postgres`,/not the staging project/],
  [`postgresql://postgres.${STAGING}@127.0.0.1:5432/postgres?sslmode=require`,/not the staging project/,{STAGING_MIGRATE_ALLOW_LOCALHOST:'1',GITHUB_ACTIONS:'true',EXPECTED_SHA:'x'}],
  [`postgresql://postgres:pw@db.${STAGING}.supabase.co:5432/postgres`,/sslmode=require/,{GITHUB_ACTIONS:'true'}],
  [DIRECT,/EXPECTED_SHA is required/,{GITHUB_ACTIONS:'true'}],
  [`host=db.${STAGING}.supabase.co user=postgres`,/plain postgresql/],
  ['',/empty/],
 ];
 for(const [url,re,extra] of refused){const r=ok(url,extra);assert.notEqual(r.status,0,url);assert.match(r.stderr,re,url);assert.doesNotMatch(r.stdout+r.stderr,/pw@/)}
 const wrongConfirm=run({CONFIRM_PROJECT_REF:PROD,SUPABASE_STAGING_DB_URL:DIRECT});
 assert.notEqual(wrongConfirm.status,0);assert.match(wrongConfirm.stderr,/confirm_project_ref/);
});

test('ref pinning: the target checkout must be exactly EXPECTED_SHA; its migrations are discovered (no runner change)',async()=>{
 const files=(await readdir(new URL('db/migrations/',root))).filter(f=>/^\d{3}_.*\.sql$/.test(f)).sort();
 const next=String(Number(files.at(-1)!.slice(0,3))+1).padStart(3,'0');
 const dir=await mkdtemp(join(tmpdir(),'staging-ref-'));
 execSync(`cp -r ${new URL('db',root).pathname} ${dir}/ && printf 'begin;\\nselect 1;\\ncommit;\\n' > ${dir}/db/migrations/${next}_fixture_future.sql && git -C ${dir} init -q && git -C ${dir} add -A && git -C ${dir} -c user.email=t@t -c user.name=t commit -qm ref`);
 const sha=execSync(`git -C ${dir} rev-parse HEAD`,{encoding:'utf8'}).trim();
 const good=ok(DIRECT,{STAGING_MIGRATE_TARGET:dir,EXPECTED_SHA:sha});assert.equal(good.status,0,good.stderr);
 assert.match(good.stdout,new RegExp(`commit ${sha}, ${files.length+1} migration files`),'every migration of the ref, the new fixture included, is found');
 const bad=ok(DIRECT,{STAGING_MIGRATE_TARGET:dir,EXPECTED_SHA:'0'.repeat(40)});assert.notEqual(bad.status,0);assert.match(bad.stderr,/is not the expected commit/);
 execSync(`printf 'select 1;\\n' > ${dir}/db/migrations/${next}_fixture_dup.sql`);
 const dup=ok(DIRECT,{STAGING_MIGRATE_TARGET:dir});assert.notEqual(dup.status,0);assert.match(dup.stderr,new RegExp(`two migration files use number ${next}`));
});

// Owner decision (13 Dec. 2026): the staging runner skips exactly these legacy files when unrecorded — 043–052 applied
// but never recorded (objects checked present on staging and production), 041 never applied with its feature switched
// off. The list is frozen: adding or removing a name fails here. 041 may stay in the "never applied" list only while
// « Importer mon entreprise » is OFF by default; turning the switch on by default must fail this test first.
test('staging runner: the frozen legacy list (041 never applied, 043–052 applied unrecorded), and the ICP switch off by default', async () => {
 const script = await readFile(new URL('../scripts/staging-migrate.sh', import.meta.url), 'utf8');
 const list = (name: string) => {
  const m = new RegExp(`^${name}=\\(([^)]*)\\)`, 'm').exec(script);
  assert.ok(m, `${name} declared`); return m![1].trim().split(/\s+/);
 };
 assert.deepEqual(list('LEGACY_APPLIED_UNRECORDED'), ['043_dedicated_tracking', '044_notification_state', '045_public_events',
  '046_prospect_lists', '047_rate_limits', '048_retention', '049_lead_base', '050_prospect_siren', '051_bodacc_sale_signal', '052_partner_program']);
 assert.deepEqual(list('LEGACY_NEVER_APPLIED'), ['041_icp_import']);
 const files = new Set((await readdir(new URL('../db/migrations/', import.meta.url))).filter(f => f.endsWith('.sql')).map(f => f.slice(0, -4)));
 for (const n of [...list('LEGACY_APPLIED_UNRECORDED'), ...list('LEGACY_NEVER_APPLIED')]) assert.ok(files.has(n), `${n}.sql exists`);
 assert.match(script, /if \[ -n "\$\{LEGACY\[\$n\]:-\}" \]; then echo "  \$n  skipped \(legacy: \$\{LEGACY\[\$n\]\}\)"; continue; fi\n  \[ \$\(\(10#\$\{n:0:3\}\)\) -gt "\$max_recorded" \] \|\| fail "\$n is older than the newest recorded migration \(out of order\)"/,
  'only a listed name is skipped; every other older unrecorded file is still refused');
 const {icpImportEnabled} = await import('../src/icp-import/flag.ts');
 assert.equal(icpImportEnabled({}), false, 'ICP import OFF when the variable is absent');
 for (const v of ['', 'false', '0', 'no', 'on']) assert.equal(icpImportEnabled({ICP_IMPORT_ENABLED: v}), false, `OFF for ${JSON.stringify(v)}`);
});

// Owner decision (13 Dec. 2026): no GitHub action left on the deprecated Node.js 20 runtime.
test('workflows: checkout and setup-node on v5 (Node.js 24), none on v4', async () => {
 const dir = new URL('../.github/workflows/', import.meta.url);
 for (const f of (await readdir(dir)).filter(f => f.endsWith('.yml'))) {
  const y = await readFile(new URL(f, dir), 'utf8');
  assert.doesNotMatch(y, /actions\/(checkout|setup-node)@v4\b/, `${f}: no v4 action`);
  for (const m of y.matchAll(/uses:\s*actions\/(checkout|setup-node)@(\S+)/g)) assert.equal(m[2], 'v5', `${f}: ${m[1]}@v5`);
 }
});

// Owner decision (20 Dec. 2026): staging is realigned only by a versioned repair script run through this same runner
// (input `repair`), never by a query typed by hand. Same guards, same lock, one transaction, the repair alone.
test('workflow: optional `repair` input, validated before any checkout, passed through env only', () => {
 assert.match(wf, /\n      repair:\n        description: [^\n]+\n        required: false\n        type: string\n        default: ''/);
 const validate = wf.slice(wf.indexOf('Validate inputs'), wf.indexOf('Checkout the runner'));
 assert.match(validate, /INPUT_REPAIR: \$\{\{ inputs\.repair \}\}/);
 assert.match(validate, /\[\[ -z "\$INPUT_REPAIR" \|\| "\$INPUT_REPAIR" =~ \^\[0-9\]\{3\}_\[a-z0-9_\]\+\$ \]\]/);
 const apply = wf.slice(wf.indexOf('Apply pending migrations'));
 assert.match(apply, /STAGING_REPAIR: \$\{\{ inputs\.repair \}\}/);
});

test('repair mode: guards on the name, the file of the pinned commit, meta-commands and the single transaction', async () => {
 const dir = await mkdtemp(join(tmpdir(), 'staging-repair-'));
 const put = (name: string, body: string) => execSync(`mkdir -p ${dir}/db/staging-repairs && printf '%s' "$B" > ${dir}/db/staging-repairs/${name}.sql`, {env: {...process.env, B: body}});
 put('001_fixture_ok', '-- fixture\nbegin;\nselect 1;\ncommit;\n');
 put('002_fixture_meta', 'begin;\n\\! touch /tmp/x\ncommit;\n');
 put('003_fixture_notx', 'select 1;\n');
 put('004_fixture_twotx', 'begin;\nselect 1;\ncommit;\nbegin;\nselect 2;\ncommit;\n');
 execSync(`cp -r ${new URL('db/migrations', root).pathname} ${dir}/db/ && git -C ${dir} init -q && git -C ${dir} add -A && git -C ${dir} -c user.email=t@t -c user.name=t commit -qm f`);
 const sha = execSync(`git -C ${dir} rev-parse HEAD`, {encoding: 'utf8'}).trim();
 const r = (repair: string, extra: Record<string, string> = {}) => ok(DIRECT, {STAGING_MIGRATE_TARGET: dir, EXPECTED_SHA: sha, STAGING_REPAIR: repair, ...extra});
 const good = r('001_fixture_ok'); assert.equal(good.status, 0, good.stderr);
 assert.match(good.stdout, new RegExp(`commit ${sha}, repair 001_fixture_ok md5 [0-9a-f]{32}`)); assert.match(good.stdout, /Guard-only mode: no connection made/);
 for (const [name, re] of [['../001_fixture_ok', /repair name must be NNN_name/], ['1_x', /repair name must be NNN_name/],
  ['009_missing', /does not exist in commit/], ['002_fixture_meta', /psql meta-commands/], ['003_fixture_notx', /exactly one transaction/],
  ['004_fixture_twotx', /exactly one transaction/]] as [string, RegExp][]) {
  const x = r(name); assert.notEqual(x.status, 0, name); assert.match(x.stderr, re, name); assert.doesNotMatch(x.stdout, /Guard-only mode/, name);
 }
 // the repair is pinned like the migrations, and the project guards still come first
 const wrongSha = r('001_fixture_ok', {EXPECTED_SHA: '0'.repeat(40)}); assert.notEqual(wrongSha.status, 0); assert.match(wrongSha.stderr, /is not the expected commit/);
 const prod = run({CONFIRM_PROJECT_REF: STAGING, SUPABASE_STAGING_DB_URL: `postgresql://postgres:pw@db.${PROD}.supabase.co:5432/postgres`, STAGING_MIGRATE_TARGET: dir, STAGING_REPAIR: '001_fixture_ok'});
 assert.notEqual(prod.status, 0); assert.match(prod.stderr, /PRODUCTION/);
});

test('repair scripts: each one passes the guards, says it is staging only, never names production; only the staging runner reads them', async () => {
 const dir = new URL('db/staging-repairs/', root);
 const files = (await readdir(dir)).filter(f => f.endsWith('.sql'));
 assert.ok(files.includes('093_renumber_watch.sql'));
 for (const f of files) {
  const body = await readFile(new URL(f, dir), 'utf8');
  assert.match(body, /^-- STAGING ONLY/, f); assert.doesNotMatch(body, new RegExp(PROD), f);
  const g = ok(DIRECT, {STAGING_REPAIR: f.slice(0, -4)}); assert.equal(g.status, 0, `${f}: ${g.stderr}`);
 }
 const prodRunner = await readFile(new URL('scripts/production-migrate.sh', root), 'utf8');
 assert.doesNotMatch(prodRunner, /staging-repairs|STAGING_REPAIR/, 'the production runner never reads a repair');
});
