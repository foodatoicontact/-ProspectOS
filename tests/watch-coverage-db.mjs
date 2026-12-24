// Migration 094 — couverture mesurée de la veille (owner decision, 14 Dec. 2026), on real PostgreSQL (PGlite) with the
// full migration chain: per-department share of the last 14 days' events re-read in the registry (today excluded), the
// measure reused while fresh (at most once an hour for /veille), the open regions stored for the daily check, service_role
// only, and no subscription ever touched.
import {strict as assert} from 'node:assert';
import {readFile,readdir} from 'node:fs/promises';
import {PGlite} from '@electric-sql/pglite';

const WITHOUT=process.env.WITHOUT_094==='1';
const db=new PGlite();const sql=(t,p=[])=>db.query(t,p);
async function as(user,text,params=[]){await sql('reset role');await sql("select set_config('request.jwt.claim.sub',$1,false)",[user??'']);await sql(`set role ${user===undefined?'anon':'authenticated'}`);try{return await sql(text,params)}finally{await sql('reset role')}}
async function asService(text,params=[]){await sql('reset role');await sql("select set_config('request.jwt.claim.sub','',false)");await sql('set role service_role');try{return await sql(text,params)}finally{await sql('reset role')}}
const results=[];const check=async(n,f)=>{try{await f();results.push([n,'PASS',''])}catch(e){results.push([n,'FAIL',String(e?.message??e).split('\n')[0].slice(0,400)])}};
async function refused(op,pattern,what){let msg=null;try{await op()}catch(e){msg=String(e.message)}if(msg===null)throw Error(`BYPASS: ${what}`);if(!pattern.test(msg))throw Error(`refused for the wrong reason (${msg})`)}
try{
 await db.exec(`create role anon nologin;create role authenticated nologin;create role service_role nologin bypassrls;create schema auth;
  create table auth.users(id uuid primary key,email text,email_confirmed_at timestamptz,raw_user_meta_data jsonb not null default '{}'::jsonb);
  create function auth.uid() returns uuid language sql stable as $$ select nullif(current_setting('request.jwt.claim.sub',true),'')::uuid $$;
  grant usage on schema auth,public to anon,authenticated,service_role;grant execute on function auth.uid() to anon,authenticated,service_role;
  set timezone='UTC';`);
 await db.exec(await readFile(new URL('../db/schema.sql',import.meta.url),'utf8'));
 const files=(await readdir(new URL('../db/migrations/',import.meta.url))).filter(f=>f.endsWith('.sql')).filter(f=>!(WITHOUT&&f.startsWith('094_'))).sort();
 for(const f of files)await db.exec(await readFile(new URL(`../db/migrations/${f}`,import.meta.url),'utf8'));
 const USER='00000000-0000-4000-8000-000000000001';
 await sql(`insert into auth.users(id,email,email_confirmed_at) values($1::uuid,'u@t',now())`,[USER]);
 let n=0;
 const event=(dep,daysAgo,siren,kind='CREATION')=>sql(`insert into public.public_events(source,source_id,kind,siren,published_on,department,source_url)
  values('bodacc',$1,$2,$3,current_date-$4::int,$5,'https://www.bodacc.fr/x')`,[`t${++n}`,kind,siren,daysAgo,dep]);
 const cache=siren=>sql(`insert into public.company_cache(siren,active,individual,opposition,expires_at) values($1,true,false,false,now()+interval '30 days') on conflict do nothing`,[siren]);
 // 14 (Calvados): 4 events in the window, 3 re-read. 61: 2 events, 1 re-read. Outside the window: today and 15 days ago.
 for(const [s,read] of [['100000001',true],['100000002',true],['100000003',true],['100000004',false]]){await event('14',3,s);if(read)await cache(s)}
 await event('61',1,'200000001','TRANSFERT_SIEGE');await cache('200000001');await event('61',14,'200000002','VENTE_FONDS');
 await event('14',0,'300000001');await event('14',15,'300000002');await cache('300000002');
 const rates=async(age)=>(await asService('select public.watch_department_rates($1) r',[age])).rows[0].r;

 await check('MEASURE: last 14 days (today excluded), per department, events and re-read',async()=>{
  const r=await rates(60);
  assert.deepEqual(r.rates,{'14':{events:4,read:3},'61':{events:2,read:1}});
  assert.ok(r.computed_at);
 });
 await check('CACHE: a fresh measure is reused (at most once an hour); age 0 recomputes',async()=>{
  const first=await rates(60);
  await event('14',2,'100000005');
  assert.deepEqual((await rates(60)).rates,first.rates,'new event not counted while the measure is fresh');
  assert.equal((await rates(60)).computed_at,first.computed_at);
  assert.deepEqual((await rates(0)).rates['14'],{events:5,read:3},'the daily check takes a fresh measure');
  await refused(()=>rates(-1),/INVALID_MAX_AGE/,'a negative age');
  await refused(()=>rates(5000),/INVALID_MAX_AGE/,'an age over a day');
 });
 await check('OPEN REGIONS: stored, the previous ones returned; bad codes refused',async()=>{
  const rec=p=>asService('select public.watch_record_open_regions($1::text[]) r',[p]).then(x=>x.rows[0].r);
  assert.deepEqual(await rec(['11','28']),[]);
  assert.deepEqual(await rec(['11']),['11','28']);
  await refused(()=>rec(['1']),/INVALID_REGIONS/,'a malformed region');
  await refused(()=>rec(null),/INVALID_REGIONS/,'null');
  assert.ok((await rates(60)).rates,'the measure survives storing the regions');
 });
 await check('STATUS: the last measure and the last daily check, for the cockpit job',async()=>{
  const st=(await asService('select public.watch_coverage_status() r')).rows[0].r;
  assert.ok(st.computed_at,'measured');assert.ok(st.open_checked_at,'checked');assert.deepEqual(st.open_regions,['11']);
 });
 // Owner decision (24 Dec. 2026): the sale follows the decision of the day, which a morning arrival never changes.
 await check('ARRIVAL: unread notices change the measure, never the stored decision of the day',async()=>{
  const status=async()=>(await asService('select public.watch_coverage_status() r')).rows[0].r;
  await asService(`select public.watch_record_open_regions('{11,28}'::text[])`);const before=await status();
  for(let i=0;i<20;i++)await event('14',1,String(400000000+i));
  assert.deepEqual((await rates(0)).rates['14'],{events:25,read:3},'the measure falls');
  const after=await status();assert.deepEqual([after.open_regions,after.open_checked_at],[['11','28'],before.open_checked_at],'the decision does not move');
 });
 await check('COCKPIT: the pause of a region is written in the administrator’s feed',async()=>{
  const r=(await asService(`select public.record_collect_failure('watch-coverage','REGION_SALE_PAUSED') r`)).rows[0].r;assert.equal(r.recorded,true);
 });
 await check('RIGHTS: neither a visitor nor a signed-in user can run the functions or read the table',async()=>{
  for(const who of [undefined,USER]){
   await refused(()=>as(who,'select public.watch_department_rates(60)'),/permission denied/,'rates from a browser');
   await refused(()=>as(who,`select public.watch_record_open_regions('{}'::text[])`),/permission denied/,'regions from a browser');
   await refused(()=>as(who,'select * from prospectos_private.watch_coverage'),/permission denied/,'the table from a browser');
   await refused(()=>as(who,'select public.watch_coverage_status()'),/permission denied/,'the status from a browser');
  }
 });
 await check('NO SUBSCRIPTION TOUCHED: the measure never writes the watch tables',async()=>{
  const before=(await sql('select count(*)::int n from public.watch_subscriptions')).rows[0].n;
  await rates(0);await asService(`select public.watch_record_open_regions('{}'::text[])`);
  assert.equal((await sql('select count(*)::int n from public.watch_subscriptions')).rows[0].n,before);
 });
}catch(e){results.push(['SETUP','FAIL',String(e?.message??e).split('\n')[0].slice(0,400)])}
for(const [n,s,m] of results)console.log(`${s}  ${n}${m?` — ${m}`:''}`);
const passed=results.filter(r=>r[1]==='PASS').length;
console.log(`\n${passed}/${results.length} passed`);
if(passed!==results.length)process.exit(1);
