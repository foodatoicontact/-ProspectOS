import test from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync, readdirSync } from 'node:fs';
// @ts-ignore — plain ES module, no types
import { compareHistory, parseRecorded, readFiles, readLegacy, md5, BASELINE } from '../scripts/check-migration-history.mjs';

// Owner decision (7 Dec. 2026): every migration file's fingerprint must equal the one recorded on staging
// (.github/workflows/migration-history.yml). These tests pin the comparison rules and the frozen legacy list.

const A=md5('a'),B=md5('b'),C=md5('c');
const run=(files:Record<string,string>,recorded:Record<string,string>,legacy:Record<string,{file:string,staging:string}>,mode:'pr'|'main')=>
 compareHistory({files:new Map(Object.entries(files)),recorded:new Map(Object.entries(recorded)),legacy,mode});

test('identical file and record: no error, no notice',()=>{
 assert.deepEqual(run({'070_x':A},{'070_x':A},{},'main'),{errors:[],notices:[]});
});

test('a record that differs from its file fails, in both modes',()=>{
 for(const mode of ['pr','main'] as const){
  const r=run({'070_x':A},{'070_x':B},{},mode);
  assert.equal(r.errors.length,1); assert.match(r.errors[0],/070_x: staging recorded md5/);
 }
});

test('a record without statements fails',()=>{
 assert.match(run({'070_x':A},{'070_x':'NULL'},{},'pr').errors[0],/without statements/);
});

test('a file not yet on staging: notice in a pull request, error on main',()=>{
 const pr=run({'081_new':A},{},{},'pr'); assert.deepEqual(pr.errors,[]); assert.match(pr.notices[0],/081_new: not recorded/);
 assert.match(run({'081_new':A},{},{},'main').errors[0],/081_new: not recorded on staging/);
});

test('a staging record without a file (applied before merge) is only a notice',()=>{
 const r=run({},{'080_y':A},{},'main'); assert.deepEqual(r.errors,[]); assert.match(r.notices[0],/080_y: recorded on staging, no file/);
});

test('legacy entries are frozen on both sides',()=>{
 const legacy={'010_old':{file:A,staging:B},'041_gone':{file:C,staging:'MISSING'}};
 assert.deepEqual(run({'010_old':A,'041_gone':C},{'010_old':B},legacy,'main').errors,[]);
 assert.match(run({'010_old':C,'041_gone':C},{'010_old':B},legacy,'main').errors[0],/010_old: the file changed/);
 assert.match(run({'010_old':A,'041_gone':C},{'010_old':A},legacy,'main').errors[0],/010_old: the staging record changed/);
 assert.match(run({'010_old':A,'041_gone':C},{'010_old':B,'041_gone':C},legacy,'main').errors[0],/041_gone: the staging record changed/);
 assert.match(run({'041_gone':C},{},legacy,'main').errors[0],/010_old: in the legacy list but no such file/);
});

test('the history parser refuses anything but name<TAB>md5|NULL, and duplicates',()=>{
 assert.deepEqual([...parseRecorded(`001_schema\t${A}\n042_x\tNULL\n`)],[['001_schema',A],['042_x','NULL']]);
 assert.throws(()=>parseRecorded(`001_schema ${A}`)); assert.throws(()=>parseRecorded(`x\t${A}`));
 assert.throws(()=>parseRecorded(`001_a\t${A}\n001_a\t${A}`)); assert.throws(()=>parseRecorded(`001_a\tnot-a-hash`));
});

test('the frozen legacy list still matches the files of this commit, and only covers migrations before 070',()=>{
 const legacy=readLegacy(new URL('../scripts/migration-history-legacy.json',import.meta.url));
 const files=readFiles('.');
 assert.equal(Object.keys(legacy).length,52);
 for(const [name,e] of Object.entries(legacy) as [string,{file:string}][]){
  assert.ok(name<'070',`${name} is not a legacy migration`);
  assert.equal(files.get(name),e.file,`${name}: the file changed since it was frozen`);
 }
 assert.ok(files.has(BASELINE),'db/schema.sql is checked as 001_schema');
 for(const n of ['070_purge_test_fixtures','071_measure_test_accounts','072_watch_profiles','073_domiciliation','074_drop_watch_preview_relay','075_notice_confirmations','076_auto_verification','077_target_total_demo_audit'])
  assert.ok(!(n in legacy),`${n} is checked strictly`);
});

// Owner decision (20 Dec. 2026): GitHub refuses pull_request_target on a public repository, so pull requests run a
// files-only job (no environment, no secret); the staging comparison runs only on main, nightly and on demand.
test('the workflow reads staging only, read-only, never on a pull request',()=>{
 const wf=readFileSync('.github/workflows/migration-history.yml','utf8');
 const staging=wf.slice(wf.indexOf('\n  compare-with-staging:'));
 assert.match(staging,/environment: prospectos-staging/);
 assert.match(staging,/if: github\.repository == 'foodatoicontact\/-ProspectOS' && github\.event_name != 'pull_request'\n/);
 assert.equal([...wf.matchAll(/secrets\.[A-Z_]+/g)].map(m=>m[0]).join(','),'secrets.SUPABASE_STAGING_DB_URL');
 assert.match(wf,/default_transaction_read_only=on/);
 assert.match(wf,/\*ggilyurgopsjrpnvxovl\*/); assert.match(wf,/!= \*vptqxhlxwiljfbkybqej\*/);
 assert.match(wf,/echo "::add-mask::\$SUPABASE_STAGING_DB_URL"/);
 assert.match(wf,/node tool\/scripts\/check-migration-history\.mjs target "\$RUNNER_TEMP\/history\.tsv" --mode=main/);
 assert.match(staging,/ref: \$\{\{ github\.sha \}\}/); assert.doesNotMatch(staging,/pull_request\./);
 assert.match(wf,/permissions:\n  contents: read/);
 const sql=wf.match(/-c "([^"]+)"/)![1];
 assert.match(sql,/^select name, /); assert.doesNotMatch(sql,/insert|update|delete|alter|drop|create/i);
 assert.doesNotMatch(wf,/SUPABASE_PRODUCTION/);
});

test('the pull request job has no environment, no secret and read-only permissions',()=>{
 const wf=readFileSync('.github/workflows/migration-history.yml','utf8');
 assert.match(wf,/\n  pull_request:\n    types: \[opened, synchronize, reopened\]/);
 const job=wf.slice(wf.indexOf('\n  pull-request-files:'),wf.indexOf('\n  compare-with-staging:'));
 assert.ok(job.length>100,'the pull request job exists');
 assert.match(job,/if: github\.event_name == 'pull_request'\n/);
 assert.match(job,/permissions:\n      contents: read\n/);
 assert.doesNotMatch(job,/environment:|secrets\.|psql|SUPABASE|write/);
 assert.match(job,/node "\$script" base target/);
});

test('no workflow of the repository uses pull_request_target',()=>{
 for(const f of readdirSync('.github/workflows').filter(f=>/\.ya?ml$/.test(f))){
  const code=readFileSync(`.github/workflows/${f}`,'utf8').split('\n').filter(l=>!l.trim().startsWith('#')).join('\n');
  assert.doesNotMatch(code,/pull_request_target/,`${f} uses pull_request_target`);
 }
});
