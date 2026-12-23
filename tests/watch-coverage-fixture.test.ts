import test from 'node:test';
import assert from 'node:assert/strict';
import {readFileSync} from 'node:fs';
// Owner decision (14 Dec. 2026): the staging fixture used to test the self-service watch on the Preview holds no real
// company and can never run on production. These checks fail if a later edit breaks any of those promises.
const seed=readFileSync(new URL('../scripts/staging-fixtures/watch-coverage-seed-phase1.sql',import.meta.url),'utf8');
const cleanup=readFileSync(new URL('../scripts/staging-fixtures/watch-coverage-cleanup.sql',import.meta.url),'utf8');
const list=readFileSync(new URL('../scripts/staging-fixtures/watch-list-to-validate.sql',import.meta.url),'utf8');
const luhnValid=(s:string)=>[...s].reverse().reduce((t,c,i)=>{let d=Number(c);if(i%2===1){d*=2;if(d>9)d-=9}return t+d},0)%10===0;

test('every fictitious SIREN starts with 000000 and fails the Luhn check (no real company can match)',()=>{
 const sirens=[...seed.matchAll(/'(\d{9})'/g)].map(m=>m[1]);
 assert.ok(sirens.length>=72);
 for(const s of sirens){assert.ok(s.startsWith('000000'),s);assert.equal(luhnValid(s),false,s)}
});

test('every row carries the common marker; URLs use the reserved .invalid domain; no e-mail or phone',()=>{
 const events=[...seed.matchAll(/\('(FICTIF-TEST-\d{3})','[A-Z_]+','(\d{9})','(FICTIF TEST \d{3})'/g)];
 assert.equal(events.length,84);
 for(const e of events)assert.equal(e[1].slice(-3),e[3].slice(-3));
 const urls=[...seed.matchAll(/'(https:\/\/[^']+)'/g)].map(m=>m[1]);
 assert.equal(urls.length,84);
 for(const u of urls)assert.match(u,/^https:\/\/prospectos\.invalid\/fictif-test\/\d{3}$/);
 assert.doesNotMatch(seed,/@|\b0[1-9](\s?\d{2}){4}\b/);
});

test('seed and cleanup both refuse a database with real recent events (production) before writing',()=>{
 for(const sql of [seed,cleanup]){
  const guard=sql.indexOf('STAGING_FIXTURE_REFUSED');const write=sql.search(/\b(insert into|delete from)\b/);
  assert.ok(guard>0&&write>guard);
  assert.match(sql,/published_on >= current_date - 14 and source_id not like 'FICTIF-TEST-%'/);
 }
});

test('cleanup deletes only by the marker',()=>{
 assert.match(cleanup,/delete from public\.public_events where source_id like 'FICTIF-TEST-%' and siren like '000000%'/);
 assert.match(cleanup,/delete from public\.company_cache where name like 'FICTIF TEST %' and siren like '000000%'/);
 assert.equal((cleanup.match(/delete from public\./g)??[]).length,2);
});

// Owner request (23 Dec. 2026): a waiting list, so that « Valider l'envoi » can be tried on a canceled or unpaid watch.
test('the waiting list: refused on production before writing, fictitious companies only, written by the application function',()=>{
 const guard=list.indexOf('STAGING_FIXTURE_REFUSED');const write=list.indexOf('public.prepare_watch_delivery(');
 assert.ok(guard>0&&write>guard);
 assert.match(list,/published_on >= current_date - 14 and source_id not like 'FICTIF-TEST-%'/);
 assert.match(list,/where source_id like 'FICTIF-TEST-%' and siren like '000000%'/);
 const code=list.replace(/--.*$/gm,'');
 assert.doesNotMatch(code,/\b(insert|update|delete|drop|alter|grant|create)\b/i,'never writes a table by itself');
 assert.match(code,/items\.j,false\)/,'never sent: only to validate');
});
