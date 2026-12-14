// Migration 090 — self-service watch (owner decisions, 12-14 Dec. 2026), on real PostgreSQL (PGlite) with the full
// migration chain: the intent is a member's own, the webhook activates only what was stored before the payment and is
// idempotent, the Monday list respects exclusion 068 and never repeats a company, a member never sees a list before
// the administrator validates it, and nothing touches a Solo/Pro/Équipe entitlement.
import {strict as assert} from 'node:assert';
import {readFile,readdir} from 'node:fs/promises';
import {PGlite} from '@electric-sql/pglite';

const WITHOUT=process.env.WITHOUT_090==='1';
const db=new PGlite();const sql=(t,p=[])=>db.query(t,p);
async function as(user,text,params=[]){await sql('reset role');await sql("select set_config('request.jwt.claim.sub',$1,false)",[user??'']);await sql(`set role ${user===undefined?'anon':'authenticated'}`);try{return await sql(text,params)}finally{await sql('reset role')}}
async function asService(text,params=[]){await sql('reset role');await sql("select set_config('request.jwt.claim.sub','',false)");await sql('set role service_role');try{return await sql(text,params)}finally{await sql('reset role')}}
const results=[];const check=async(n,f)=>{try{await f();results.push([n,'PASS',''])}catch(e){results.push([n,'FAIL',String(e?.message??e).split('\n')[0].slice(0,400)])}};
async function refused(op,pattern,what){let msg=null;try{await op()}catch(e){msg=String(e.message)}if(msg===null)throw Error(`BYPASS: ${what}`);if(!pattern.test(msg))throw Error(`refused for the wrong reason (${msg})`)}
const monday=()=>{const d=new Date();const dow=(d.getUTCDay()+6)%7;d.setUTCDate(d.getUTCDate()-dow);return d.toISOString().slice(0,10)};
const nextMonday=()=>{const d=new Date(`${monday()}T00:00:00Z`);d.setUTCDate(d.getUTCDate()+7);return d.toISOString().slice(0,10)};
try{
 await db.exec(`create role anon nologin;create role authenticated nologin;create role service_role nologin bypassrls;create schema auth;
  create table auth.users(id uuid primary key,email text,email_confirmed_at timestamptz,raw_user_meta_data jsonb not null default '{}'::jsonb);
  create function auth.uid() returns uuid language sql stable as $$ select nullif(current_setting('request.jwt.claim.sub',true),'')::uuid $$;
  grant usage on schema auth,public to anon,authenticated,service_role;grant execute on function auth.uid() to anon,authenticated,service_role;
  set timezone='UTC';`);
 await db.exec(await readFile(new URL('../db/schema.sql',import.meta.url),'utf8'));
 const files=(await readdir(new URL('../db/migrations/',import.meta.url))).filter(f=>f.endsWith('.sql')).filter(f=>!(WITHOUT&&f.startsWith('090_'))).sort();
 for(const f of files)await db.exec(await readFile(new URL(`../db/migrations/${f}`,import.meta.url),'utf8'));
 const U=n=>`00000000-0000-4000-8000-${String(n).padStart(12,'0')}`;
 const OWNER=U(1),COLLEAGUE=U(2),STRANGER=U(3),ADMIN=U(4);
 for(const [u,e] of [[OWNER,'owner@t'],[COLLEAGUE,'colleague@t'],[STRANGER,'stranger@t'],[ADMIN,'admin@t']])
  await sql(`insert into auth.users(id,email,email_confirmed_at) values($1::uuid,$2,now())`,[u,e]);
 const org=(await as(OWNER,`select public.create_organization('Cliente veille') id`)).rows[0].id;
 const other=(await as(STRANGER,`select public.create_organization('Autre') id`)).rows[0].id;
 await sql(`insert into public.memberships(organization_id,user_id,role) values($1,$2,'member')`,[org,COLLEAGUE]);
 await sql(`insert into public.account_entitlements(user_id,plan,status,starts_at,expires_at,updated_at) values($1,'INTERNAL','ACTIVE',now(),now()+interval '1 year',now())
  on conflict (user_id) do update set plan='INTERNAL',status='ACTIVE'`,[ADMIN]);
 const entBefore=(await sql(`select count(*)::int n, string_agg(user_id||plan||status,',' order by user_id) s from public.account_entitlements`)).rows[0];
 const intent=(u,o,scope,regions,trade='nettoyage',interval='month')=>as(u,`select public.create_watch_intent($1,$2,$3::text[],$4,$5) r`,[o,scope,regions,trade,interval]).then(r=>r.rows[0].r);
 const apply=(w,evt,{sub='sub_1',status='active',interval='month',france=false,count=2}={})=>asService(
  `select public.apply_watch_subscription($1,$2,$3,'cus_1',$4,$5,$6,$7,now()+interval '1 month',false) r`,[w,evt,sub,status,interval,france,count]).then(r=>r.rows[0].r);
 let W;

 await check('INTENT: a member stores what is bought (regions sorted); a non-member and a visitor are refused',async()=>{
  const r=await intent(OWNER,org,'REGIONS',['28','11']);
  W=r.id;assert.deepEqual(r.regions,['11','28']);
  await refused(()=>intent(STRANGER,org,'REGIONS',['11']),/Organization access required/,'a stranger buys for another organization');
  await refused(()=>as(undefined,`select public.create_watch_intent($1,'FRANCE','{}'::text[],'nettoyage','month')`,[org]),/permission denied|Organization access required/,'a visitor');
  await refused(()=>intent(OWNER,org,'REGIONS',['11','11']),/Invalid regions/,'duplicate regions');
  const row=(await sql('select status,stripe_subscription_id from public.watch_subscriptions where id=$1',[W])).rows[0];
  assert.deepEqual(row,{status:'PENDING',stripe_subscription_id:null});
 });
 await check('ACTIVATION: only what was stored is activated (scope mismatch refused), idempotent per event, first delivery next Monday',async()=>{
  assert.equal((await apply(W,'evt_a1',{count:3})).outcome,'scope_mismatch','3 regions billed for 2 stored');
  assert.equal((await apply(W,'evt_a2',{france:true,count:0})).outcome,'scope_mismatch','France billed for regions stored');
  assert.equal((await apply(W,'evt_a3')).outcome,'applied');
  assert.equal((await apply(W,'evt_a3')).outcome,'duplicate');
  const row=(await sql(`select status,stripe_subscription_id,first_delivery_on::text f from public.watch_subscriptions where id=$1`,[W])).rows[0];
  assert.equal(row.status,'ACTIVE');assert.equal(row.stripe_subscription_id,'sub_1');
  assert.equal(new Date(`${row.f}T00:00:00Z`).getUTCDay(),1,'a Monday');assert.ok(row.f>new Date().toISOString().slice(0,10),'after today');
  assert.equal((await apply(W,'evt_a4',{sub:'sub_other'})).outcome,'other_subscription');
  await refused(()=>intent(COLLEAGUE,org,'FRANCE',[]),/watch_exists/,'a second live watch for the same organization');
 });
 await check('NO PLAN: a watch never grants nor changes a Solo/Pro/Équipe entitlement',async()=>{
  const after=(await sql(`select count(*)::int n, string_agg(user_id||plan||status,',' order by user_id) s from public.account_entitlements`)).rows[0];
  assert.deepEqual(after,entBefore);
 });

 // Events of the zone (77 and 75 are in Île-de-France, 13 is not), companies in the cache.
 const ev=async(i,siren,kind,dep,daysAgo=2)=>(await sql(`insert into public.public_events(source,source_id,kind,siren,published_on,department,source_url)
   values('bodacc',$1,$2,$3,current_date-$4::int,$5,'https://www.bodacc.fr/annonce/'||$1) returning id`,[`A${i}`,kind,siren,daysAgo,dep])).rows[0].id;
 const co=(siren,o={})=>sql(`insert into public.company_cache(siren,name,naf,active,individual,opposition,department,expires_at)
   values($1,$2,$3,$4,$5,$6,$7,now()+interval '30 days')`,[siren,o.individual?null:`Société ${siren}`,o.naf??'56.10A',o.active??true,o.individual??false,o.opposition??false,o.dep??'77']);
 await co('100000001');await co('100000002',{opposition:true});await co('100000003',{individual:true});await co('100000004',{active:false});
 await co('100000005',{dep:'13'});await co('100000006',{naf:'01.11Z'});await co('100000007');
 await ev(1,'100000001','TRANSFERT_SIEGE','77');await ev(2,'100000002','CREATION','77');await ev(3,'100000003','CREATION','77');
 await ev(4,'100000004','CREATION','77');await ev(5,'100000005','CREATION','13');await ev(6,'100000006','CREATION','77');
 await ev(7,'100000007','CREATION','75',40);
 const cands=(days=14)=>asService(`select public.watch_candidates($1,array['75','77'],array['TRANSFERT_SIEGE','CREATION'],array['56'],current_date-$2::int,50) r`,[W,days]).then(r=>r.rows[0].r);

 await check('CANDIDATES: exclusion 068 (opposition, sole trader, closed), the zone, the trade’s activity codes, the horizon',async()=>{
  const c=await cands();
  assert.deepEqual(c.map(x=>x.siren),['100000001'],JSON.stringify(c.map(x=>x.siren)));
  assert.ok((await cands(60)).some(x=>x.siren==='100000007'),'an older notice comes back with a longer horizon');
  for(const k of Object.keys(c[0]))assert.ok(!/mail|phone|tel|dirigeant|person/i.test(k),`no personal field: ${k}`);
 });
 await check('LIST: TO_VALIDATE by default; a member reads nothing until the administrator validates; a company is never delivered twice',async()=>{
  const week=nextMonday();
  await sql(`update public.watch_subscriptions set first_delivery_on=$2 where id=$1`,[W,week]);
  const due=(await asService('select public.watches_to_deliver($1) r',[week])).rows[0].r;
  assert.deepEqual(due.map(x=>x.id),[W]);
  const items=JSON.stringify((await cands()).map(c=>({...c,why:'x',note:null})));
  const p=(await asService(`select public.prepare_watch_delivery($1,$2,$3::jsonb,false) r`,[W,week,items])).rows[0].r;
  assert.equal(p.outcome,'prepared');assert.equal(p.status,'TO_VALIDATE');
  assert.equal((await asService(`select public.prepare_watch_delivery($1,$2,'[]'::jsonb,false) r`,[W,week])).rows[0].r.outcome,'exists_or_inactive','once per week');
  assert.equal((await as(OWNER,'select count(*)::int n from public.watch_deliveries')).rows[0].n,0,'not visible before validation');
  assert.equal((await as(STRANGER,'select count(*)::int n from public.watch_subscriptions')).rows[0].n,0,'another organization sees no watch');
  assert.equal((await as(OWNER,'select count(*)::int n from public.watch_subscriptions')).rows[0].n,1);
  const reminders=(await asService('select public.claim_watch_reminders($1) r',[week])).rows[0].r;
  assert.equal(reminders.length,1);
  assert.equal((await asService('select public.claim_watch_reminders($1) r',[week])).rows[0].r.length,0,'one reminder only');
  await refused(()=>as(OWNER,'select public.admin_validate_watch_delivery($1)',[p.id]),/Admin access required|42501/,'the customer validates his own list');
  await refused(()=>as(OWNER,'select public.admin_watch_deliveries()'),/Admin access required|42501/,'a customer reads the admin list');
  const v=(await as(ADMIN,'select public.admin_validate_watch_delivery($1) r',[p.id])).rows[0].r;
  assert.equal(v.owner_user_id,OWNER);
  await refused(()=>as(ADMIN,'select public.admin_validate_watch_delivery($1)',[p.id]),/delivery_not_to_validate/,'sent twice');
  assert.equal((await as(COLLEAGUE,'select count(*)::int n from public.watch_deliveries')).rows[0].n,1,'a colleague of the organization reads the sent list');
  assert.equal((await as(STRANGER,'select count(*)::int n from public.watch_deliveries')).rows[0].n,0);
  assert.ok(!(await cands()).some(x=>x.siren==='100000001'),'already delivered: never again');
 });
 await check('WRITES: no direct write from a browser; the server functions are closed to members and visitors',async()=>{
  await refused(()=>as(OWNER,`update public.watch_subscriptions set status='ACTIVE' where id=$1`,[W]),/permission denied/,'a member activates a watch by hand');
  await refused(()=>as(OWNER,`insert into public.watch_deliveries(subscription_id,week_start,status,items) values($1,$2,'SENT','[]')`,[W,monday()]),/permission denied/,'a member writes a list');
  for(const f of ['apply_watch_subscription(uuid,text,text,text,text,text,boolean,int,timestamptz,boolean)','watches_to_deliver(date)','watch_candidates(uuid,text[],text[],text[],date,int)',
   'prepare_watch_delivery(uuid,date,jsonb,boolean)','claim_watch_reminders(date)'])for(const r of ['anon','authenticated'])
   assert.equal((await sql(`select has_function_privilege($1,'public.${f}','execute') x`,[r])).rows[0].x,false,`${r} ${f}`);
  assert.equal((await sql(`select has_function_privilege('anon','public.create_watch_intent(uuid,text,text[],text,text)','execute') x`)).rows[0].x,false);
  assert.equal((await sql(`select has_function_privilege('anon','public.admin_validate_watch_delivery(uuid)','execute') x`)).rows[0].x,false);
 });
 await check('CANCELLATION: a canceled watch is not delivered; a new one can then be bought',async()=>{
  assert.equal((await apply(W,'evt_c1',{status:'canceled'})).outcome,'applied');
  assert.equal((await sql('select status from public.watch_subscriptions where id=$1',[W])).rows[0].status,'CANCELED');
  const later=new Date(`${nextMonday()}T00:00:00Z`);later.setUTCDate(later.getUTCDate()+7);
  assert.deepEqual((await asService('select public.watches_to_deliver($1) r',[later.toISOString().slice(0,10)])).rows[0].r,[]);
  assert.ok((await intent(OWNER,org,'FRANCE',[])).id);
  void other;
 });
}catch(e){results.push(['SETUP','FAIL',String(e?.message??e).split('\n')[0].slice(0,400)])}
for(const [n,s,m] of results)console.log(`${s}  ${n}${m?` — ${m}`:''}`);
const passed=results.filter(r=>r[1]==='PASS').length;
console.log(`\n${passed}/${results.length} passed`);
if(passed!==results.length)process.exit(1);
