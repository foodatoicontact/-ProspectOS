import test from 'node:test';
import assert from 'node:assert/strict';
// @ts-ignore — plain ES module, no types
import { checkPullRequest, parseOpen, readTree } from '../scripts/check-migration-files.mjs';

// Owner decision (20 Dec. 2026): pull requests are checked on their files only (no database, no secret).
// The four failure cases: an applied migration modified or deleted, a duplicate number, a number not above main,
// a new file without a final newline.

const base=new Map([['db/schema.sql','create table a();\n'],['db/migrations/092_x.sql','select 1;\n'],['db/migrations/093_y.sql','select 2;\n']]);
const withChanges=(changes:Record<string,string|null>)=>{
 const head=new Map(base);
 for(const [k,v] of Object.entries(changes)) v===null?head.delete(k):head.set(k,v);
 return checkPullRequest({base,head});
};

test('a correct new migration passes',()=>{
 assert.deepEqual(withChanges({'db/migrations/094_z.sql':'select 3;\n'}),[]);
 assert.deepEqual(withChanges({}),[]);
});

test('case 1: a migration already on main modified or deleted fails, db/schema.sql included',()=>{
 assert.match(withChanges({'db/migrations/092_x.sql':'select 1; -- edited\n'}).join(),/092_x\.sql: modified/);
 assert.match(withChanges({'db/migrations/093_y.sql':null}).join(),/093_y\.sql: deleted/);
 assert.match(withChanges({'db/schema.sql':'create table b();\n'}).join(),/db\/schema\.sql: modified/);
 assert.match(withChanges({'db/migrations/092_x.sql':'select 1;'}).join(),/092_x\.sql: modified/,'removing a final newline is a modification');
});

test('case 2: two migrations with the same number fail',()=>{
 const e=withChanges({'db/migrations/094_a.sql':'select 3;\n','db/migrations/094_b.sql':'select 4;\n'});
 assert.match(e.join(),/094_b\.sql: number 094 already used by db\/migrations\/094_a\.sql/);
});

test('case 3: a new migration numbered at or below the last one on main fails',()=>{
 assert.match(withChanges({'db/migrations/093_other.sql':'select 3;\n'}).join(),/093_other\.sql: number 093 is not above the last migration on main \(093\)/);
 assert.match(withChanges({'db/migrations/050_late.sql':'select 3;\n'}).join(),/050_late\.sql: number 050 is not above/);
});

test('case 4: a new migration without a final newline fails',()=>{
 assert.match(withChanges({'db/migrations/094_z.sql':'select 3;'}).join(),/094_z\.sql: no newline at the end of the file/);
});

test('an unexpected file name is refused',()=>{
 assert.match(withChanges({'db/migrations/94_Bad.sql':'select 3;\n'}).join(),/unexpected migration file name/);
});

test('the repository itself passes against itself',()=>{
 const tree=readTree('.');
 assert.ok([...tree.keys()].some(k=>k.startsWith('db/migrations/')));
 assert.deepEqual(checkPullRequest({base:tree,head:tree}),[]);
});

// Owner decision (21 Dec. 2026): the check compares with main as it is now and with the pull request merged into it, so a
// migration added to main after the branch was created is seen.
test('a migration added to main after the branch was created is seen',()=>{
 // The branch started when main ended at 093 and added 094_branch. Meanwhile main received 094_main.
 const mainNow=new Map([...base,['db/migrations/094_main.sql','select 9;\n']]);
 const merged=new Map([...mainNow,['db/migrations/094_branch.sql','select 3;\n']]);
 const e=checkPullRequest({base:mainNow,head:merged}).join('\n');
 assert.match(e,/094_branch\.sql: number 094 already used by db\/migrations\/094_main\.sql|094_main\.sql: number 094 already used by db\/migrations\/094_branch\.sql/);
 assert.match(e,/094_branch\.sql: number 094 is not above the last migration on main \(094\)/);
 // Against the branch start point, the same branch looked correct: that is the gap this decision closes.
 const branchOnly=new Map([...base,['db/migrations/094_branch.sql','select 3;\n']]);
 assert.deepEqual(checkPullRequest({base,head:branchOnly}),[]);
 // A stale branch that simply lacks a later migration of main is not blamed: the merged tree still contains it.
 assert.deepEqual(checkPullRequest({base:mainNow,head:new Map([...mainNow,['db/migrations/095_ok.sql','select 4;\n']])}),[]);
});

// Owner request (28 Dec. 2026): « ajoute un contrôle qui refuse deux migrations avec le même numéro ». Two open pull requests both held
// a 098 and each one alone was correct against main.
test('case 5: a number already taken by another open pull request fails, on both sides, and names the other one',()=>{
 const head=new Map([...base,['db/migrations/098_watch_mails.sql','select 3;\n']]),run=(open:unknown)=>checkPullRequest({base,head,open}) as string[];
 const e=run([{pull:252,path:'db/migrations/098_demo_today_reason.sql'}]);
 assert.equal(e.length,1);assert.match(e[0]!,/098_watch_mails\.sql: number 098 is also used by db\/migrations\/098_demo_today_reason\.sql in pull request #252; one of the two takes the next free number/);
 assert.equal(checkPullRequest({base,head:new Map([...base,['db/migrations/098_demo_today_reason.sql','select 4;\n']]),open:[{pull:177,path:'db/migrations/098_watch_mails.sql'}]}).length,1);
 assert.deepEqual(run([{pull:252,path:'db/migrations/100_demo_today_reason.sql'},{pull:254,path:'db/migrations/099_data_runner.sql'}]),[],'other numbers');
 assert.deepEqual(run([{pull:243,path:'db/migrations/098_watch_mails.sql'}]),[],'the same file, in a pull request stacked on this one');
 assert.deepEqual(checkPullRequest({base,head:base,open:[{pull:1,path:'db/migrations/093_old.sql'}]}),[],'a pull request without a new migration is never blamed for the others');
});

test('the list of the other pull requests: a number and a path per line, anything else stops the check',()=>{
 assert.deepEqual(parseOpen('252 db/migrations/098_demo.sql\n254 db/migrations/099_data_runner.sql\n'),[{pull:252,path:'db/migrations/098_demo.sql'},{pull:254,path:'db/migrations/099_data_runner.sql'}]);
 assert.deepEqual(parseOpen(''),[]);
 for(const bad of ['x','252','252 src/a.ts','::error::x','252 db/migrations/a b.sql'])assert.throws(()=>parseOpen(bad),/unexpected line/,bad);
});
