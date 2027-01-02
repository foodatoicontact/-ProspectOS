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

// Owner decision (20 Dec. 2026, minimal version): GitHub refuses pull_request_target on a public repository. The
// workflow now only checks the files of pull requests (no environment, no secret); the staging comparison no longer runs
// from it (the runners compare fingerprints before applying). The comparison rules above stay tested for later.
test('the workflow never reads a database and holds no secret',()=>{
 const wf=readFileSync('.github/workflows/migration-history.yml','utf8');
 assert.doesNotMatch(wf,/secrets\.|environment:|psql|SUPABASE|schedule:|\n  push:|workflow_dispatch/);
 assert.match(wf,/\non:\n  pull_request:\n/);
 assert.match(wf,/permissions:\n  contents: read/);
});

test('the pull request job has no environment, no secret and read-only permissions',()=>{
 const wf=readFileSync('.github/workflows/migration-history.yml','utf8');
 assert.match(wf,/\n  pull_request:\n    types: \[opened, synchronize, reopened\]/);
 const job=wf.slice(wf.indexOf('\n  pull-request-files:'));
 assert.ok(job.length>100,'the pull request job exists');
 assert.match(job,/if: github\.event_name == 'pull_request'\n/);
 // Owner request (28 Dec. 2026): the open pull requests of this repository are listed too (read only), to refuse a number used twice.
 assert.match(job,/permissions:\n      contents: read\n      pull-requests: read\n    steps:/);
 assert.match(job,/select\(\.number!=\(env\.PULL\|tonumber\) and \.head\.repo\.full_name==env\.REPO\)/,'never a fork: a stranger must not be able to block a number');
 assert.doesNotMatch(job,/run: [^\n]*\$\{\{|\n {10,}[^\n]*(?:gh|node|echo) [^\n]*\$\{\{/,'values reach the shell through env only');
 assert.doesNotMatch(job,/environment:|secrets\.|psql|SUPABASE|write/);
 // Owner decision (21 Dec. 2026): current main (base.ref), and the pull request as it would be merged into it.
 assert.match(job,/ref: \$\{\{ github\.event\.pull_request\.base\.ref \}\}\n          path: base\n/);
 assert.match(job,/ref: refs\/pull\/\$\{\{ github\.event\.pull_request\.number \}\}\/merge\n          path: target\n/);
 assert.doesNotMatch(job,/base\.sha|head\.sha/,'never the branch start point nor the branch alone');
 assert.match(job,/node base\/scripts\/check-migration-files\.mjs base target "\$RUNNER_TEMP\/open\.txt"/,'the script of current main always exists');
});

test('no workflow of the repository uses pull_request_target',()=>{
 for(const f of readdirSync('.github/workflows').filter(f=>/\.ya?ml$/.test(f))){
  const code=readFileSync(`.github/workflows/${f}`,'utf8').split('\n').filter(l=>!l.trim().startsWith('#')).join('\n');
  assert.doesNotMatch(code,/pull_request_target/,`${f} uses pull_request_target`);
 }
});
