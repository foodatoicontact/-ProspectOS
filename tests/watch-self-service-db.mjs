// Migration 095 — self-service watch (owner decisions, 12-14 Dec. 2026), on real PostgreSQL (PGlite) with the full
// migration chain: the intent is a member's own, the webhook activates only what was stored before the payment and is
// idempotent, the Monday list respects exclusion 068 and never repeats a company, a member never sees a list before
// the administrator validates it, and nothing touches a Solo/Pro/Équipe entitlement.
import {strict as assert} from 'node:assert';
import {readFile,readdir} from 'node:fs/promises';
import {PGlite} from '@electric-sql/pglite';
import {WATCH_REGIONS,regionDepartments} from '../src/domain/billing-catalog.ts';
import {openCoverage} from '../src/domain/watch-coverage.ts';
import {watchQuery} from '../src/watch/model.ts';

const WITHOUT=process.env.WITHOUT_095==='1';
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
 const files=(await readdir(new URL('../db/migrations/',import.meta.url))).filter(f=>f.endsWith('.sql')).filter(f=>!(WITHOUT&&f.startsWith('095_'))).sort();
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

 // ── Review of 21 Dec. 2026: money safety ──────────────────────────────────────────────────────────────────────────────
 const row=async id=>(await sql('select status,stripe_subscription_id sub,billing_interval i,cancel_at_period_end c from public.watch_subscriptions where id=$1',[id])).rows[0];
 const solo=async(n,name)=>{const u=U(n);await sql(`insert into auth.users(id,email,email_confirmed_at) values($1::uuid,$2,now())`,[u,`u${n}@t`]);
  return {u,org:(await as(u,`select public.create_organization($1) id`,[name])).rows[0].id}};
 await check('OLD TAB: an earlier unpaid choice, paid from an old Stripe tab, is activated; a second payment is refused, not lost',async()=>{
  const a=await solo(10,'Ancien onglet');
  const first=(await intent(a.u,a.org,'REGIONS',['11'])).id,second=(await intent(a.u,a.org,'REGIONS',['11','28'])).id;
  assert.equal((await row(first)).status,'PENDING','the first choice is still there');
  assert.equal((await apply(first,'evt_o1',{sub:'sub_old',count:1})).outcome,'applied');
  assert.equal((await row(first)).status,'ACTIVE');
  assert.equal((await apply(second,'evt_o2',{sub:'sub_second',count:2})).outcome,'watch_exists');
  assert.equal((await apply(second,'evt_o2',{sub:'sub_second',count:2})).outcome,'watch_exists','a refused event is not recorded: it can be replayed');
  await apply(first,'evt_o3',{sub:'sub_old',status:'canceled',count:1});
  assert.equal((await apply(second,'evt_o2',{sub:'sub_second',count:2})).outcome,'applied','replayed once the first watch has ended');
 });
 await check('OLD INTENTS: removed after 2 days, never one that Stripe has confirmed',async()=>{
  const a=await solo(11,'Vieux choix');
  const old=(await intent(a.u,a.org,'REGIONS',['11'])).id;
  await sql(`update public.watch_subscriptions set created_at=now()-interval '3 days' where id=$1`,[old]);
  const confirmed=(await intent(a.u,a.org,'REGIONS',['28'])).id;
  assert.equal(await row(old),undefined,'an abandoned choice of 3 days ago is gone');
  await apply(confirmed,'evt_i1',{sub:'sub_inc',status:'incomplete',count:1});
  await sql(`update public.watch_subscriptions set created_at=now()-interval '3 days' where id=$1`,[confirmed]);
  await intent(a.u,a.org,'REGIONS',['11']);
  assert.equal((await row(confirmed)).sub,'sub_inc','a payment being confirmed is kept');
 });
 await check('STOPS: canceled or unpaid applies whatever the lines; a canceled watch never comes back',async()=>{
  const a=await solo(12,'Résiliation');
  const w=(await intent(a.u,a.org,'REGIONS',['11'],'nettoyage','year')).id;
  await apply(w,'evt_s1',{sub:'sub_s',interval:'year',count:1});
  assert.equal((await apply(w,'evt_s2',{sub:'sub_s',status:'past_due',interval:null,count:0})).status,'PAST_DUE');
  assert.equal((await row(w)).i,'year','unknown lines do not change the interval');
  assert.equal((await apply(w,'evt_s3',{sub:'sub_s',status:'active',interval:'year',count:9})).outcome,'scope_mismatch','an activation still needs the exact lines');
  assert.equal((await apply(w,'evt_s4',{sub:'sub_s',status:'canceled',interval:null,count:0})).status,'CANCELED');
  assert.equal((await apply(w,'evt_s5',{sub:'sub_s',status:'active',interval:'year',count:1})).outcome,'already_canceled');
  assert.equal((await row(w)).status,'CANCELED');
 });
 // ── Owner decision (23 Dec. 2026), before production: no list during an unpaid period, none once a scheduled end has passed ──
 const week=nextMonday();
 const due=async()=>(await asService('select public.watches_to_deliver($1) r',[week])).rows[0].r.map(x=>x.id);
 const prepare=(w,direct=false)=>asService(`select public.prepare_watch_delivery($1,$2,'[{"siren":"300000001"}]'::jsonb,$3) r`,[w,week,direct]).then(r=>r.rows[0].r);
 const validate=id=>as(ADMIN,'select public.admin_validate_watch_delivery($1) r',[id]);
 const sent=async w=>(await sql(`select count(*)::int n from public.watch_deliveries where subscription_id=$1 and status='SENT'`,[w])).rows[0].n;
 const remind=async()=>(await asService('select public.claim_watch_reminders($1) r',[week])).rows[0].r.map(x=>x.id);
 await check('UNPAID: no list is prepared, reminded, validated nor sent while a payment is missing; it leaves once the payment is made',async()=>{
  const a=await solo(20,'Impayé');const w=(await intent(a.u,a.org,'REGIONS',['11'])).id;
  await apply(w,'evt_u1',{sub:'sub_u',count:1});assert.ok((await due()).includes(w),'paid: due');
  // Refused by the bank before the Monday job.
  for(const status of ['past_due','unpaid']){
   await apply(w,status==='unpaid'?'evt_u2b':'evt_u2a',{sub:'sub_u',status,count:1});
   assert.ok(!(await due()).includes(w),`${status}: not due`);
   for(const direct of [false,true])assert.equal((await prepare(w,direct)).outcome,'exists_or_inactive',`${status}: nothing prepared (direct ${direct})`);
  }
  await apply(w,'evt_u3',{sub:'sub_u',count:1});
  // Refused AFTER the list was prepared, before « Valider l'envoi ».
  const p=await prepare(w);assert.equal(p.outcome,'prepared');
  await apply(w,'evt_u4',{sub:'sub_u',status:'past_due',count:1});
  assert.ok(!(await remind()).includes(p.id),'the administrator is not asked to validate it');
  await refused(()=>validate(p.id),/watch_not_in_force/,'a list prepared before the refusal is sent during it');
  assert.equal(await sent(w),0);
  assert.equal((await as(a.u,'select count(*)::int n from public.watch_deliveries')).rows[0].n,0,'the customer reads nothing');
  // Paid again: the same list can leave.
  await apply(w,'evt_u5',{sub:'sub_u',count:1});await validate(p.id);assert.equal(await sent(w),1);
 });
 await check('SCHEDULED END: once the date has passed, no list, even while Stripe has not confirmed; before it, the watch is served',async()=>{
  const a=await solo(21,'Fin programmée');const w=(await intent(a.u,a.org,'REGIONS',['11'])).id;
  await apply(w,'evt_e1',{sub:'sub_e',count:1});
  const end=(when,cancel=true)=>sql(`update public.watch_subscriptions set cancel_at_period_end=$2,current_period_end=now()+$3::interval where id=$1`,[w,cancel,when]);
  await end('10 days');assert.ok((await due()).includes(w),'paid until the end: still served');
  const p=await prepare(w);assert.equal(p.outcome,'prepared');
  // The date has passed; no event from Stripe: the row still says ACTIVE.
  await end('-1 minute');assert.equal((await row(w)).status,'ACTIVE');
  assert.ok(!(await remind()).includes(p.id),'the administrator is not asked to validate it');
  await refused(()=>validate(p.id),/watch_not_in_force/,'a list prepared before the end is sent after it');
  await sql('delete from public.watch_deliveries where id=$1',[p.id]);
  assert.ok(!(await due()).includes(w),'not due');
  for(const direct of [false,true])assert.equal((await prepare(w,direct)).outcome,'exists_or_inactive',`nothing prepared (direct ${direct})`);
  assert.equal(await sent(w),0);
  // A renewal whose confirmation is late is not an end: a paying customer is not cut off.
  await end('-1 minute',false);assert.ok((await due()).includes(w),'renewing: served');
 });
 await check('VOLUME: 4 regions (200 companies) and 18 regions (900) are prepared; 901 is refused',async()=>{
  const lim=n=>asService(`select public.watch_candidates($1,array['75'],array['CREATION'],array[]::text[],current_date-14,$2) r`,[W,n]);
  await lim(200);await lim(900);await refused(()=>lim(901),/Invalid candidates request/,'above the maximum');
  const a=await solo(13,'Quatre régions');
  const w=(await intent(a.u,a.org,'REGIONS',['11','27','28','75'])).id;await apply(w,'evt_v1',{sub:'sub_v',count:4});
  const items=JSON.stringify(Array.from({length:200},(_,i)=>({siren:String(200000000+i)})));
  assert.equal((await asService(`select public.prepare_watch_delivery($1,$2,$3::jsonb,false) r`,[w,nextMonday(),items])).rows[0].r.count,200);
 });
 await check('ALERT: a payment that activates nothing is one cockpit line per subscription and day, pushed, server only',async()=>{
  const a=await solo(14,'Alerte');const w=(await intent(a.u,a.org,'REGIONS',['11'])).id;
  const issue=(s,id,o)=>asService('select public.record_watch_payment_issue($1,$2,$3) r',[s,id,o]).then(r=>r.rows[0].r.recorded);
  assert.equal(await issue('sub_al1',w,'scope_mismatch'),true);assert.equal(await issue('sub_al1',w,'scope_mismatch'),false,'once a day');
  assert.equal(await issue('sub_al2',null,'unknown_watch'),true,'another subscription the same day is not hidden');
  const e=(await sql(`select e.kind,e.organization_id o,e.detail,q.state from public.admin_events e left join prospectos_private.admin_push_queue q on q.event_id=e.id where e.source_id='sub_al1'`)).rows[0];
  assert.deepEqual(e,{kind:'PAYMENT_FAILED',o:a.org,detail:{code:'WATCH_NOT_ACTIVATED',reason:'scope_mismatch'},state:'PENDING'});
  await refused(()=>issue('sub_x; drop',null,'unknown_watch'),/Invalid payment issue/,'an unexpected id');
  for(const r of ['anon','authenticated'])assert.equal((await sql(`select has_function_privilege($1,'public.record_watch_payment_issue(text,uuid,text)','execute') x`,[r])).rows[0].x,false);
 });
 await check('ACCOUNT: the deletion is refused while the watch renews, allowed once its end is scheduled',async()=>{
  const a=await solo(15,'Suppression');const w=(await intent(a.u,a.org,'REGIONS',['11'])).id;
  const del=()=>as(a.u,'select public.delete_own_account() r').then(r=>r.rows[0].r);
  await apply(w,'evt_d1',{sub:'sub_d',count:1});
  await refused(del,/active_subscription_blocked/,'an account Stripe still charges');
  await apply(w,'evt_d2',{sub:'sub_d',status:'past_due',count:1});await refused(del,/active_subscription_blocked/,'an unpaid watch Stripe retries');
  await sql('update public.watch_subscriptions set cancel_at_period_end=true where id=$1',[w]);
  assert.deepEqual(await del(),{memberships_removed:true});
  const b=await solo(16,'Choix non payé');await intent(b.u,b.org,'REGIONS',['11']);
  assert.deepEqual(await as(b.u,'select public.delete_own_account() r').then(r=>r.rows[0].r),{memberships_removed:true},'an unpaid choice blocks nothing');
 });
 // The staging script of scenarios 4 and 8 (#177): a real waiting list, impossible to send once the watch is canceled or unpaid.
 await check('STAGING LIST: refused beside real notices; one list to validate per watch in force, never sent after an end or a refusal',async()=>{
  const read=f=>readFile(new URL(`../scripts/staging-fixtures/${f}.sql`,import.meta.url),'utf8');
  const [seed,list,renew]=[await read('watch-coverage-seed-phase1'),await read('watch-list-to-validate'),await read('watch-coverage-renew')];
  await sql('reset role');await sql(`delete from public.watch_deliveries`);
  await sql(`insert into public.public_events(source,source_id,kind,siren,name,published_on,department,source_url) values('bodacc','REAL-1','CREATION','552100554','Vraie annonce',current_date,'75','https://www.bodacc.fr/x')`);
  await refused(()=>db.exec(list),/STAGING_FIXTURE_REFUSED: this database has real recent events/,'a database with real notices');
  await db.exec('rollback').catch(()=>{});await sql(`delete from public.public_events where source_id not like 'FICTIF-TEST-%'`);
  await refused(()=>db.exec(list),/run watch-coverage-seed-phase1/,'no fictitious notice');
  await db.exec('rollback').catch(()=>{});await refused(()=>db.exec(renew),/run watch-coverage-seed-phase1/,'nothing to renew');
  await db.exec(seed);
  // Owner request (2 Jan. 2027): the renewal. Old dates come back into the 14 days, 30 companies are added once, what is open does not change.
  const rates=async()=>(await sql(`select public.watch_department_rates(0) r`)).rows[0].r.rates;
  const open=r=>openCoverage(WATCH_REGIONS.filter(x=>x.code!=='53').flatMap(x=>regionDepartments(x.code)),r).regions;
  const opened=open(await rates());assert.deepEqual(opened.slice().sort(),['11','28','76']);
  await sql(`update public.public_events set published_on=current_date-20 where source_id like 'FICTIF-TEST-%'`);assert.deepEqual(open(await rates()),[],'expired: nothing is open any more');
  const renewed=(await db.exec(renew)).at(-1).rows[0];assert.deepEqual([renewed.notices_renewed,renewed.companies_renewed,renewed.notices_added,renewed.companies_added].map(Number),[84,72,30,30]);
  assert.deepEqual(open(await rates()),opened);
  const again=(await db.exec(renew)).at(-1).rows[0];assert.deepEqual([again.notices_renewed,again.companies_renewed,again.notices_added,again.companies_added].map(Number),[114,102,0,0],'run twice: nothing twice');
  // Owner request (21 Dec. 2026): the fictitious partner AGENCESIA, added once, refused beside a real partner.
  const partner=await read('partner-agencesia');const made=async()=>{const r=(await db.exec(partner)).at(-1).rows[0];return [Number(r.partners_added),Number(r.journal_lines)]};
  assert.deepEqual(await made(),[1,1]);assert.deepEqual(await made(),[0,0],'run twice: one partner');
  assert.deepEqual((await sql(`select code,status,rate_percent::int rate,user_id from public.partners`)).rows,[{code:'AGENCESIA',status:'ACTIVE',rate:30,user_id:null}]);
  await sql(`insert into public.partners(name,company,siret,email,code,created_by) values('Autre','Autre société','73282932000074','autre@exemple.test','AUTRE01','00000000-0000-4000-8000-000000000001')`);
  await refused(()=>db.exec(partner),/this database has a real partner/,'beside a real partner');await db.exec('rollback').catch(()=>{});await sql(`delete from public.partners where code='AUTRE01'`);
  const run=async()=>(await db.exec(list)).at(-1).rows[0];
  const make=async(n,label,trade='nettoyage',regions=['11'])=>{const a=await solo(n,label);const w=(await intent(a.u,a.org,'REGIONS',regions,trade)).id;await apply(w,`evt_l${n}`,{sub:`sub_l${n}`,count:regions.length});return w};
  const paid=await make(30,'Payée'),ended=await make(31,'Annulée'),unpaid=await make(32,'Impayée'),before=await make(33,'Annulée avant');
  await apply(before,'evt_l33b',{sub:'sub_l33',status:'canceled',count:1});
  const first=await run();assert.ok(Number(first.lists_to_validate)>=3);assert.equal(Number((await run()).lists_to_validate),0,'run twice: nothing more');
  const of=async w=>(await sql('select id,status,item_count n from public.watch_deliveries where subscription_id=$1',[w])).rows;
  assert.deepEqual(await of(before),[],'canceled before the list: none');
  for(const w of [paid,ended,unpaid]){const r=await of(w);assert.equal(r.length,1);assert.equal(r[0].status,'TO_VALIDATE');assert.equal(r[0].n,12)}
  const fire=await make(34,'Incendie','securite-incendie',['11','76']);assert.equal(Number((await run()).lists_to_validate),1);
  const items=(await sql('select items from public.watch_deliveries where subscription_id=$1',[fire])).rows[0].items;
  assert.equal(items.length,20);assert.ok(items.every(i=>/^FICTIF TEST 1\d\d$/.test(i.name)));assert.equal(new Set(items.map(i=>i.department)).size>10,true,'both regions');
  assert.deepEqual((await asService(`select public.watch_candidates($1,$2,$3,$4,current_date-14,100) r`,[fire,...(q=>[q.departments,q.kinds,q.nafPrefixes])(watchQuery({scope:'REGIONS',regions:['11','76'],trade_key:'securite-incendie'}))])).rows[0].r,[],'already in the list: never offered again')
  await apply(ended,'evt_l31b',{sub:'sub_l31',status:'canceled',count:1});await apply(unpaid,'evt_l32b',{sub:'sub_l32',status:'past_due',count:1});
  for(const w of [ended,unpaid]){await refused(async()=>validate((await of(w))[0].id),/watch_not_in_force/,'« Valider l\'envoi »');assert.equal((await of(w))[0].status,'TO_VALIDATE')}
  await validate((await of(paid))[0].id);assert.equal((await of(paid))[0].status,'SENT');
 });
}catch(e){results.push(['SETUP','FAIL',String(e?.message??e).split('\n')[0].slice(0,400)])}
for(const [n,s,m] of results)console.log(`${s}  ${n}${m?` — ${m}`:''}`);
const passed=results.filter(r=>r[1]==='PASS').length;
console.log(`\n${passed}/${results.length} passed`);
if(passed!==results.length)process.exit(1);
