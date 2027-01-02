import test from 'node:test';
import assert from 'node:assert/strict';
import {readFileSync} from 'node:fs';
import {tradeByKey} from '../src/onboarding/target-table.ts';
import {watchQuery} from '../src/watch/model.ts';
import {regionDepartments} from '../src/domain/billing-catalog.ts';
// Owner decision (14 Dec. 2026): the staging fixture used to test the self-service watch on the Preview holds no real
// company and can never run on production. These checks fail if a later edit breaks any of those promises.
const seed=readFileSync(new URL('../scripts/staging-fixtures/watch-coverage-seed-phase1.sql',import.meta.url),'utf8');
const cleanup=readFileSync(new URL('../scripts/staging-fixtures/watch-coverage-cleanup.sql',import.meta.url),'utf8');
const list=readFileSync(new URL('../scripts/staging-fixtures/watch-list-to-validate.sql',import.meta.url),'utf8');
const renew=readFileSync(new URL('../scripts/staging-fixtures/watch-coverage-renew.sql',import.meta.url),'utf8');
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
 assert.match(list,/p\.source_id like 'FICTIF-TEST-%' and p\.siren like '000000%'/);
 const code=list.replace(/--.*$/gm,'');
 assert.doesNotMatch(code,/\b(insert|update|delete|drop|alter|grant|create)\b/i,'never writes a table by itself');
 assert.match(code,/::date,j,false\)/,'never sent: only to validate');
});

// Owner request (2 Jan. 2027): the notices renewed before 5 January, with companies the trade « sécurité incendie » is looking for.
test('the renewal: fictitious companies only, 10 per open region, each one a company « sécurité incendie » would receive',()=>{
 const rows=[...renew.matchAll(/\('(FICTIF-TEST-\d{3})','([A-Z_]+)','(\d{9})','(FICTIF TEST \d{3})',(\d),'(\w{2})','((?:[^']|'')+)','([\d.]+[A-Z])','([^']+)'\)/g)];
 assert.equal(rows.length,30);assert.equal(new Set(rows.map(r=>r[1])).size,30);assert.equal(new Set(rows.map(r=>r[3])).size,30);
 const old=new Set([...seed.matchAll(/'(\d{9})'/g)].map(m=>m[1]));
 const q=watchQuery({scope:'REGIONS',regions:['11','28','76'],trade_key:'securite-incendie'})!;
 for(const [,id,kind,siren,name,,dep,,naf,activity] of rows){
  assert.equal(id.slice(-3),name.slice(-3));assert.ok(Number(id.slice(-3))>100);
  assert.ok(siren.startsWith('000000')&&!luhnValid(siren)&&!old.has(siren),siren);
  assert.ok(q.departments.includes(dep)&&q.kinds.includes(kind)&&q.nafPrefixes.some(p=>naf.startsWith(p)),`${id} ${dep} ${kind} ${naf}`);assert.match(activity,/\(exemple fictif\)$/);
 }
 for(const r of ['11','28','76'])assert.equal(rows.filter(x=>regionDepartments(r).includes(x[6])).length,10,r);
 assert.match(renew,/'https:\/\/prospectos\.invalid\/fictif-test\/'\|\|right\(sid,3\)/);assert.doesNotMatch(renew,/@|\b0[1-9](\s?\d{2}){4}\b/);
 const guard=renew.indexOf('STAGING_FIXTURE_REFUSED');assert.ok(guard>0&&renew.search(/\b(insert into|update public|delete from)\b/)>guard);
 assert.match(renew,/published_on >= current_date - 14 and source_id not like 'FICTIF-TEST-%'/);
 for(const u of renew.match(/update public\.[\s\S]*?returning 1/g)!)assert.match(u,/like 'FICTIF[- ]TEST[- ]%' and (e\.)?siren like '000000%'/,'only the fictitious rows');
});
test('the waiting list carries the trade’s own sentences',()=>{
 for(const e of tradeByKey('securite-incendie')!.events)assert.ok(list.includes(`then '${e.why}'`)||list.includes(`else '${e.why}'`),e.why);
});

// Owner request (21 Dec. 2026): the code AGENCESIA and its commission are tested on staging with a fictitious partner.
test('the fictitious partner: refused on production before writing, nothing of a real partner, nothing sent',()=>{
 const partner=readFileSync(new URL('../scripts/staging-fixtures/partner-agencesia.sql',import.meta.url),'utf8');
 const guard=partner.indexOf('STAGING_FIXTURE_REFUSED');const write=partner.indexOf('insert into public.');
 assert.ok(guard>0&&write>guard);
 assert.match(partner,/published_on >= current_date - 14 and source_id not like 'FICTIF-TEST-%'/);
 assert.match(partner,/a real partner \(production\?\)/);
 const siren=partner.match(/'(\d{14})'/)![1]!.slice(0,9);assert.ok(siren.startsWith('000000'));assert.equal(luhnValid(siren),false);
 assert.deepEqual([...partner.matchAll(/'([^'\s]+@[^'\s]+)'/g)].map(m=>m[1]),['partenaire@fictif-test.invalid']);
});
