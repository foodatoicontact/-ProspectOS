import test from 'node:test';
import assert from 'node:assert/strict';
// @ts-ignore — plain ES module, no types
import { checkPullRequest, readTree } from '../scripts/check-migration-files.mjs';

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
