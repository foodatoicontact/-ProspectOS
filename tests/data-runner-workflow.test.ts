// The runner of production data scripts (owner decisions of 22-23 Dec. 2026): .github/workflows/production-data.yml,
// scripts/data-runner.sh, scripts/data-script-filter.mjs, scripts/data-dry-run-check.mjs. The rights of the role are proved
// in tests/data-runner-db.mjs, a whole run on a real PostgreSQL in tests/data-runner-realpg.sh.
import test from 'node:test';
import assert from 'node:assert/strict';
import {readFile,readdir,mkdtemp,mkdir,writeFile,rm} from 'node:fs/promises';
import {spawnSync,execFileSync} from 'node:child_process';
import {tmpdir} from 'node:os';
import {join} from 'node:path';
// @ts-expect-error — plain JavaScript module, run as is by the workflow.
import {reasons} from '../scripts/data-script-filter.mjs';
// @ts-expect-error — plain JavaScript module, run as is by the workflow.
import {dryRunOf,titleOf} from '../scripts/data-dry-run-check.mjs';

const root=new URL('..',import.meta.url);
const wf=await readFile(new URL('.github/workflows/production-data.yml',root),'utf8');
const script=await readFile(new URL('scripts/data-runner.sh',root),'utf8');
const STAGING='ggilyurgopsjrpnvxovl',PROD='vptqxhlxwiljfbkybqej';
const job=(name:string)=>{const i=wf.indexOf(`\n  ${name}:\n`,wf.indexOf('\njobs:'));assert.ok(i>0,name);const rest=wf.slice(i+1);const j=rest.slice(1).search(/\n  [a-z-]+:\n/);return j<0?rest:rest.slice(0,j+1)};

test('workflow: by hand only, one run at a time, inputs never written into a shell',()=>{
 assert.match(wf,/^on:\n  workflow_dispatch:\n/m);assert.doesNotMatch(wf,/^\s*(push|pull_request|pull_request_target|schedule|workflow_run|repository_dispatch):/m);
 assert.match(wf,/concurrency:\n  group: production-data\n  cancel-in-progress: false/);assert.match(wf,/options: \[dry-run, apply\]/);
 for(const run of wf.matchAll(/run: \|?\n?([\s\S]*?)(?=\n      - |\n  [a-z-]+:\n|\n?$)/g))assert.doesNotMatch(run[1]!,/\$\{\{/,'no ${{ }} inside run');
 assert.doesNotMatch(wf,/DATA_RUNNER_ALLOW_LOCALHOST|DATA_RUNNER_GUARD_ONLY/,'test switches are never set by the workflow');
 // The title the 24-hour rule reads is the one the workflow writes.
 assert.ok(wf.includes('run-name: "${{ inputs.mode }} · ${{ inputs.script }} · ${{ inputs.expected_sha }}"'));assert.equal(titleOf('dry-run','S','H'),'dry-run · S · H');
});
test('workflow: the check holds no secret; the run waits for it behind prospectos-data and reads one secret, its own',async()=>{
 const c=job('check'),r=job('run');
 assert.doesNotMatch(c,/environment:|secrets\./);assert.match(r,/needs: check/);assert.match(r,/environment: prospectos-data/);
 assert.deepEqual([...wf.matchAll(/secrets\.[A-Z_]+/g)].map(m=>m[0]),['secrets.SUPABASE_DATA_RUNNER_DB_URL']);assert.match(r,/echo "::add-mask::\$SUPABASE_DATA_RUNNER_DB_URL"/);
 assert.match(wf,/^permissions:\n  contents: read\n/m);assert.match(c,/permissions:\n      contents: read\n      actions: read/);assert.doesNotMatch(wf,/: write/);
 // Checked before the approval, and again after it, before the only step that receives the connection string.
 for(const j of [c,r])assert.match(j,/if: inputs\.mode == 'apply'[\s\S]*data-dry-run-check\.mjs/);assert.ok(r.indexOf('data-dry-run-check.mjs')<r.indexOf('secrets.SUPABASE_DATA_RUNNER_DB_URL'));assert.match(r,/permissions:\n      contents: read\n      actions: read/);assert.match(c,/data-script-filter\.mjs/);
 for(const j of [c,r]){
  assert.equal([...j.matchAll(/persist-credentials: false/g)].length,2);assert.ok(j.indexOf('Validate inputs')<j.indexOf('actions/checkout'),'inputs validated before any checkout');
  const tool=j.slice(j.indexOf('Checkout the runner'),j.indexOf('Checkout the script'));assert.match(tool,/path: tool/);assert.doesNotMatch(tool,/ref:/);assert.doesNotMatch(j,/(node|bash) target\//,'nothing of the branch is executed');
 }
 const dir=new URL('.github/workflows/',root);
 for(const f of await readdir(dir))if(f!=='production-data.yml')assert.doesNotMatch(await readFile(new URL(f,dir),'utf8'),/SUPABASE_DATA_RUNNER_DB_URL|prospectos-data/,f);
});
test('apply: the same script at the same commit passed a dry run in the last 24 hours, from main',()=>{
 const S='scripts/demo/x.sql',H='a'.repeat(40),now=Date.parse('2026-12-28T12:00:00Z');
 const ok={display_title:titleOf('dry-run',S,H),event:'workflow_dispatch',head_branch:'main',path:'.github/workflows/production-data.yml',status:'completed',conclusion:'success',updated_at:'2026-12-27T12:00:01Z',run_number:3};
 const MAIN='c'.repeat(40);const found=(over:object,main:string|undefined=MAIN)=>dryRunOf({workflow_runs:[{...ok,head_sha:MAIN,...over}]},S,H,main,now);
 assert.equal(found({}).run_number,3);
 assert.equal(found({},'d'.repeat(40)),null,'another version of the runner');assert.equal(dryRunOf({workflow_runs:[{...ok}]},S,H,undefined,now),null);
 for(const over of [{head_sha:'d'.repeat(40)},{head_sha:undefined},{updated_at:'2026-12-27T11:59:59Z'},{updated_at:'2026-12-29T00:00:00Z'},{updated_at:'?'},{conclusion:'failure'},{conclusion:'cancelled'},{status:'in_progress'},{head_branch:'demo/x'},{event:'push'},
  {path:'.github/workflows/ci.yml'},{display_title:titleOf('apply',S,H)},{display_title:titleOf('dry-run',S,'b'.repeat(40))},{display_title:titleOf('dry-run','scripts/demo/y.sql',H)}])assert.equal(found(over),null,JSON.stringify(over));
 for(const x of [null,{},{workflow_runs:null},{message:'Not Found'}])assert.equal(dryRunOf(x,S,H,MAIN,now),null);
});
const wrap=(body:string,head='')=>`${head}do $script$\ndeclare n int;\nbegin\n ${body}\nend $script$;\n`;
test('the text of a script: one block that can neither end the transaction nor hide anything',()=>{
 assert.deepEqual(reasons(wrap("update public.projects x set name='Démo, Drop Table' where x.id=n; -- delete, create: only a comment")),[],'words of a text or of a comment are not code');
 assert.deepEqual(reasons(wrap('null;','-- a comment\n\n  -- another, with $script$ in it\n')),[]);
 assert.deepEqual(reasons(wrap("insert into public.watch_profiles(project_id) values(n) on conflict (project_id) do update set source='PHRASE'; if n<>1 then raise exception 'demo_rows'; end if;")),[]);
 const bad:[string,RegExp][]=[
  ['begin; select 1; commit;',/un seul bloc/],[wrap('null;')+'commit;',/un seul bloc/],['select 1;\n'+wrap('null;'),/un seul bloc/],[wrap('null;')+wrap('null;'),/un seul bloc/],
  // The mark in a comment or in a text would close the block early, and what follows would run on its own.
  [wrap('null; -- $script$; commit; update x set y=1; do $script$ begin'),/un seul bloc/],[wrap("n:=length('$script$; commit; do $script$ begin');"),/un seul bloc/],
  // Second review (26 Dec. 2026): another writing of the mark is another mark for PostgreSQL, whose block then ends at the
  // second one — even after « -- », which is only text inside a block. Refused whatever stands before, between or after.
  ["do $SCRIPT$ begin null; end; -- $SCRIPT$; commit; update public.projects set offer='x'; do $script$ begin null;\nend $script$;\n",/un seul bloc/],
  ['do $SCRIPT$ begin null; end $SCRIPT$;',/un seul bloc/],['DO $script$ begin null; end $script$;',/un seul bloc/],['do  $script$ begin null; end $script$;',/un seul bloc/],['do $script$ begin null; end $Script$; $script$;',/un seul bloc/],
  ['/* x */ '+wrap('null;'),/un seul bloc/],['-- x\n/* y */\n'+wrap('null;'),/un seul bloc/],["-- x\nselect 1; -- y\n"+wrap('null;'),/un seul bloc/],[wrap('null; -- $x$ commit; $x$'),/un seul bloc/],[wrap('null;').trimEnd()+' -- fin',/un seul bloc/],
  [wrap('create table public.x(id int);'),/structure/],[wrap('create temp table x(id int);'),/structure/],[wrap('ALTER TABLE public.projects ADD x int;'),/structure/],[wrap('drop table public.projects;'),/structure/],[wrap('grant select on x to y;'),/structure/],
  [wrap('delete from public.prospects;'),/suppression/],[wrap('truncate public.prospects;'),/structure/],
  [wrap("execute 'dro'||'p table x';"),/SQL construit/],[wrap("perform query_to_xml('select 1',true,true,'');"),/fonction interdite/],[wrap("do 'begin null; end';"),/bloc imbriqué/],[wrap("n:=length($a$x$a$);"),/un seul bloc/],
  [wrap('select count(*) into n from auth.users;'),/schéma interdit/],[wrap('select count(*) into n from storage . objects;'),/schéma interdit/],[wrap('select count(*) into n from "auth"."users";'),/guillemets/],[wrap('perform prospectos_private.save_signals_core(n);'),/schéma interdit/],
  // Third review (26 Dec. 2026): SQL hidden in a text, any SET, a company turned into the name of a table, a counter.
  [wrap("perform 1 from ts_stat('select 1');"),/fonction interdite/],[wrap("set request.jwt.claim.sub='x';"),/réglages/],[wrap("if n=1 then set statement_timeout=0; end if;"),/réglages/],[wrap("null; set search_path=x;"),/réglages/],
  [wrap("select count(('s'||x.siren)::regclass) into n from public.company_cache x;"),/conversion/],[wrap("n:=nextval('s');"),/conversion/],[wrap('null; \u2028'),/invisible/],[wrap('null; \u00ad'),/invisible/],
  [wrap('set local role postgres;'),/réglages/],[wrap("perform set_config('role','postgres',true);"),/réglages/],[wrap('reset role;'),/réglages/],[wrap('commit;'),/transaction/],
  [wrap("perform data_runner.log_run('a','b','apply','[]');"),/journal/],[wrap("raise notice '%',n;"),/un nom/],[wrap("raise exception 'refus %',n;"),/un nom/],[wrap("raise exception 'Société ALPHA';"),/un nom/],[wrap("raise exception 'x' using detail=n;"),/un nom/],[wrap("assert false,'x';"),/message libre/],
  [wrap('null;')+'\\! id\n',/barre oblique/],[wrap("n:=length('a\\'b');"),/barre oblique/],[wrap('null; /* ouvert'),/non fermé/],[wrap('null; \u202e'),/invisible/],[wrap('null; -- a\r commit;'),/invisible/],[wrap('null;'+' '.repeat(100_001)),/trop long/],
 ];
 for(const [sql,re] of bad){const no=reasons(sql);assert.ok(no.some((x:string)=>re.test(x)),`${sql.slice(0,90)} → ${no.join(' ; ')||'ACCEPTED'}`);assert.ok(no.every((x:string)=>!/ALPHA|users/.test(x)),'a reason never quotes the script')}
});
test('every script of the repository passes the filter and reads no more than its role may',async()=>{
 const dir=new URL('scripts/demo/',root);const files=(await readdir(dir)).filter(f=>f.endsWith('.sql'));assert.ok(files.length>=4);
 for(const f of files){const sql=await readFile(new URL(f,dir),'utf8');assert.deepEqual(reasons(sql),[],f);assert.match(`scripts/demo/${f}`,/^scripts\/(demo|data)\/[a-z0-9-]{1,80}\.sql$/);
  // Register and official facts only; no company is written in a script; never a merger.
  assert.doesNotMatch(sql,/dirigeant|director|\b\d{9}\b/i,f);assert.doesNotMatch(sql,/'FUSION'/,f);
  if(/insert into public\.prospects/.test(sql))for(const rule of ['c.active','not c.individual','not c.opposition','domiciliation_probable'])assert.ok(sql.includes(rule),`${f}: ${rule}`)}
});

const dir=await mkdtemp(join(tmpdir(),'data-runner-'));test.after(()=>rm(dir,{recursive:true,force:true}));
await mkdir(join(dir,'scripts/demo'),{recursive:true});await writeFile(join(dir,'scripts/demo/ok.sql'),wrap('null;'));await writeFile(join(dir,'scripts/demo/bad.sql'),wrap('delete from public.prospects;'));
const git=(...a:string[])=>execFileSync('git',['-C',dir,'-c','user.name=t','-c','user.email=t@t',...a],{encoding:'utf8'}).trim();git('init','-q');git('add','-A');git('commit','-qm','x');const SHA=git('rev-parse','HEAD');
const run=(env:Record<string,string>)=>spawnSync('bash',[new URL('scripts/data-runner.sh',root).pathname],{env:{PATH:process.env.PATH!,DATA_RUNNER_GUARD_ONLY:'1',DATA_RUNNER_TARGET:dir,DATA_RUNNER_MODE:'dry-run',CONFIRM_PROJECT_REF:PROD,EXPECTED_SHA:SHA,DATA_SCRIPT:'scripts/demo/ok.sql',
 SUPABASE_DATA_RUNNER_DB_URL:POOL,...env},encoding:'utf8'});
const POOL=`postgresql://data_runner.${PROD}:pw@aws-0-eu-west-1.pooler.supabase.com:5432/postgres?sslmode=require`;
test('guards (no connection): this project, this role, this commit, this folder — nothing else, and nothing secret printed',()=>{
 for(const env of [{},{DATA_RUNNER_MODE:'apply'},{SUPABASE_DATA_RUNNER_DB_URL:`postgresql://data_runner:pw@db.${PROD}.supabase.co:5432/postgres?sslmode=require`},{GITHUB_ACTIONS:'true'}]){
  const ok=run(env as Record<string,string>);assert.equal(ok.status,0,ok.stderr);assert.match(ok.stdout,/Guard-only mode: no connection made/);assert.doesNotMatch(ok.stdout+ok.stderr,/pw@/)}
 const bad:[Record<string,string>,RegExp][]=[
  [{DATA_RUNNER_MODE:'push'},/dry-run or apply/],[{CONFIRM_PROJECT_REF:STAGING},/confirm_project_ref/],[{SUPABASE_DATA_RUNNER_DB_URL:''},/is empty/],
  [{SUPABASE_DATA_RUNNER_DB_URL:POOL.replaceAll(PROD,STAGING)},/staging project/],[{SUPABASE_DATA_RUNNER_DB_URL:POOL.replace('data_runner.','postgres.')},/pooler user/],
  [{SUPABASE_DATA_RUNNER_DB_URL:`postgresql://postgres:pw@db.${PROD}.supabase.co:5432/postgres?sslmode=require`},/must be data_runner/],[{SUPABASE_DATA_RUNNER_DB_URL:POOL.replace(':5432',':6543')},/port must be 5432/],
  [{SUPABASE_DATA_RUNNER_DB_URL:POOL.replace('aws-0-eu-west-1.pooler.supabase.com','evil.example')},/not the production project/],[{SUPABASE_DATA_RUNNER_DB_URL:`${POOL}&options=-crole=postgres`},/only sslmode/],
  [{SUPABASE_DATA_RUNNER_DB_URL:POOL.replace('?sslmode=require',''),GITHUB_ACTIONS:'true'},/sslmode/],[{EXPECTED_SHA:''},/full 40-character/],[{EXPECTED_SHA:'0'.repeat(40)},/not the expected commit/],
  [{DATA_SCRIPT:'scripts/demo/../../db/migrations/001_schema.sql'},/scripts\/demo or scripts\/data/],[{DATA_SCRIPT:'scripts/demo/absent.sql'},/not a file of this commit/],[{DATA_SCRIPT:'scripts/demo/bad.sql'},/suppression : delete/],
  [{SUPABASE_ACCESS_TOKEN:'x'},/no other secret/],[{SUPABASE_PRODUCTION_DB_URL:'x'},/no other secret/],
 ];
 for(const [env,re] of bad){const r=run(env);assert.notEqual(r.status,0,JSON.stringify(Object.keys(env)));assert.match(r.stderr,re);assert.doesNotMatch(r.stdout+r.stderr,/pw@/)}
 assert.doesNotMatch(script,/echo[^\n]*\$(\{)?(URL|SUPABASE_DATA_RUNNER_DB_URL)/,'the connection string is never echoed');assert.match(script,/"\$ON_GITHUB" = 0 \]/,'the localhost switch is ignored on GitHub runners');
 // The script is a value executed inside a function call: PostgreSQL refuses « commit » there (proved by the realpg test).
 assert.match(script,/begin execute current_setting\('data_runner\.script'\); end/);assert.doesNotMatch(script,/^\s*cat "\$FILE"/m,'never pasted among the commands of the runner');
 assert.match(script,/END="commit;"; \[ "\$MODE" = "dry-run" \] && END="rollback;"/);
});
test('a file changed after the commit is refused',async()=>{
 await writeFile(join(dir,'scripts/demo/ok.sql'),wrap('n:=1;'));const r=run({});assert.notEqual(r.status,0);assert.match(r.stderr,/differs from the commit/);
});
