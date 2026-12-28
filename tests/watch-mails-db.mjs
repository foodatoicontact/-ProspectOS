// Migration 098 — the e-mails after a watch subscription (owner request, 28 Dec. 2026), on real PostgreSQL (PGlite) with the full
// migration chain: each one is owed once, by the change itself; claimed by one caller; never sent twice; and a sending that fails never
// touches the watch. WITHOUT_098=1 runs the same checks without the migration: they must fail.
import {strict as assert} from 'node:assert';
import {readFile,readdir} from 'node:fs/promises';
import {PGlite} from '@electric-sql/pglite';

const WITHOUT=process.env.WITHOUT_098==='1';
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
 const dir=new URL('../db/migrations/',import.meta.url),files=(await readdir(dir)).filter(f=>f.endsWith('.sql')).sort();
 const run=async f=>db.exec(await readFile(new URL(f,dir),'utf8'));
 for(const f of files.filter(f=>f<'098_'))await run(f);
 const U=n=>`00000000-0000-4000-8000-${String(n).padStart(12,'0')}`;
 const customer=async n=>{await sql(`insert into auth.users(id,email,email_confirmed_at) values($1::uuid,$2,now())`,[U(n),`client${n}@t`]);
  return {u:U(n),org:(await as(U(n),`select public.create_organization($1) id`,[`Client ${n}`])).rows[0].id}};
 const intent=async(c,regions=['11'])=>(await as(c.u,`select public.create_watch_intent($1,'REGIONS',$2::text[],'nettoyage','month') r`,[c.org,regions])).rows[0].r.id;
 let evt=0;const apply=(w,sub,status='active',{end='2027-01-28T09:35:26Z',ending=false,event=`evt_m${++evt}`}={})=>asService(
  `select public.apply_watch_subscription($1,$2,$3,'cus_1',$4,'month',false,1,$5::timestamptz,$6) r`,[w,event,sub,status,end,ending]).then(r=>r.rows[0].r);
 // Active before the migration: it owes nothing afterwards.
 const early=await customer(1),earlyWatch=await intent(early);await apply(earlyWatch,'sub_early');
 if(!WITHOUT)for(const f of files.filter(f=>f>='098_'))await run(f);
 const claim=async(n=10)=>(await asService('select public.claim_watch_mails($1) r',[n])).rows[0].r;
 const finish=(id,result,code=null,wait=null)=>asService('select public.finish_watch_mail($1,$2,$3,$4) r',[id,result,code,wait]).then(r=>r.rows[0].r);
 const mails=async w=>(await sql('select id::int,kind,status,attempts,last_code from prospectos_private.watch_mails where watch_id=$1 order by id',[w])).rows;
 const watch=async w=>(await sql('select status,cancel_at_period_end c from public.watch_subscriptions where id=$1',[w])).rows[0];
 const lost=async()=>(await sql(`select detail from public.admin_events where kind='COLLECT_FAILED'`)).rows.map(r=>JSON.stringify(r.detail));

 await check('a watch active before the migration owes nothing',async()=>{assert.deepEqual(await mails(earlyWatch),[]);assert.deepEqual(await claim(),[])});
 const A=await customer(2),a=await intent(A);
 await check('nothing is owed before the payment; the activation owes one e-mail to the customer and one to the administrator',async()=>{
  assert.deepEqual(await mails(a),[],'an intent, not paid');
  assert.equal((await apply(a,'sub_a','active',{event:'evt_same'})).outcome,'applied');
  assert.deepEqual((await mails(a)).map(m=>[m.kind,m.status]),[['CUSTOMER_ACTIVE','PENDING'],['ADMIN_NEW','PENDING']]);
 });
 await check('a replayed, doubled or later event never owes a second one',async()=>{
  assert.equal((await apply(a,'sub_a','active',{event:'evt_same'})).outcome,'duplicate');
  await apply(a,'sub_a');await apply(a,'sub_a');
  assert.equal((await mails(a)).length,2);
 });
 await check('claimed by one caller only, with what the message says and no address',async()=>{
  const got=await claim();assert.deepEqual(got.map(m=>m.kind),['CUSTOMER_ACTIVE','ADMIN_NEW']);
  assert.deepEqual(await claim(),[],'a second caller at the same moment gets nothing');
  assert.deepEqual(Object.keys(got[0]).sort(),['cancel_at_period_end','current_period_end','first_delivery_on','id','interval','kind','owner_user_id','regions','scope','status','subscription_id','trade_key']);
  assert.equal(got[0].owner_user_id,A.u);assert.deepEqual(got[0].regions,['11']);assert.equal(got[0].status,'ACTIVE');
  assert.ok(!JSON.stringify(got).includes('@'),'no address leaves the database here');
 });
 await check('sent: never again. Refused before leaving: waits, then is tried again. The watch stays active',async()=>{
  const [c,n]=await mails(a);
  assert.equal((await finish(c.id,'RETRY','SMTP_451',900)).status,'PENDING');
  assert.deepEqual(await claim(),[],'not before the wait is over');
  await sql(`update prospectos_private.watch_mails set next_try_at=now() where id=$1`,[c.id]);
  assert.deepEqual((await claim()).map(m=>m.id),[c.id],'only the refused one');
  assert.equal((await finish(c.id,'SENT')).status,'SENT');assert.equal((await finish(n.id,'SENT')).status,'SENT');
  assert.equal((await finish(c.id,'RETRY','SMTP_451',60)).outcome,'not_held','an answer given twice changes nothing');
  await sql(`update prospectos_private.watch_mails set next_try_at=now()-interval '1 day'`);
  assert.deepEqual(await claim(),[]);assert.deepEqual(await watch(a),{status:'ACTIVE',c:false});
 });
 const B=await customer(3),b=await intent(B);
 await check('perhaps gone (the server stopped in between, or no clear answer): never sent again, and the administrator is told once',async()=>{
  await apply(b,'sub_b');const [c,n]=await claim();
  await sql(`update prospectos_private.watch_mails set claimed_at=now()-interval '11 minutes' where id=$1`,[c.id]);
  assert.equal((await finish(n.id,'UNCERTAIN','SMTP_TIMEOUT')).status,'UNCERTAIN');
  assert.deepEqual(await claim(),[]);
  assert.deepEqual((await mails(b)).map(m=>[m.status,m.last_code]),[['UNCERTAIN','NO_ANSWER'],['UNCERTAIN','SMTP_TIMEOUT']]);
  await sql(`update prospectos_private.watch_mails set next_try_at=now()-interval '1 day'`);assert.deepEqual(await claim(),[]);
  const l=await lost();assert.equal(l.filter(x=>x.includes('WATCH_MAIL_CUSTOMER')).length,1);assert.equal(l.filter(x=>x.includes('WATCH_MAIL_ADMIN')).length,1);
  assert.equal((await watch(b)).status,'ACTIVE','the watch is untouched');
 });
 await check('refused payment: one alert per unpaid period, none for a payment that never succeeded once',async()=>{
  await apply(a,'sub_a','past_due');await apply(a,'sub_a','past_due');await apply(a,'sub_a','active');await apply(a,'sub_a','past_due');
  assert.equal((await mails(a)).filter(m=>m.kind==='ADMIN_PAYMENT_FAILED').length,1,'Stripe tries the card several times');
  await apply(a,'sub_a','active',{end:'2027-02-28T09:35:26Z'});await apply(a,'sub_a','past_due',{end:'2027-02-28T09:35:26Z'});
  assert.equal((await mails(a)).filter(m=>m.kind==='ADMIN_PAYMENT_FAILED').length,2,'the next period');
  assert.equal((await mails(a)).filter(m=>m.kind==='CUSTOMER_ACTIVE').length,1,'back to active: the customer is not written to again');
  const C=await customer(4),c=await intent(C);await apply(c,'sub_c','incomplete');await apply(c,'sub_c','incomplete_expired');
  assert.deepEqual(await mails(c),[]);
 });
 await check('cancellation: announced when it is asked for, not a second time when the watch ends',async()=>{
  await apply(b,'sub_b','active',{ending:true});await apply(b,'sub_b','active',{ending:true});await apply(b,'sub_b','canceled',{ending:true});
  assert.equal((await mails(b)).filter(m=>m.kind==='ADMIN_CANCELED').length,1);
  const D=await customer(5),d=await intent(D);await apply(d,'sub_d');await apply(d,'sub_d','canceled');
  assert.equal((await mails(d)).filter(m=>m.kind==='ADMIN_CANCELED').length,1,'ended at once');
  const got=(await claim()).filter(m=>m.subscription_id==='sub_d');
  assert.deepEqual(got.map(m=>m.kind),['ADMIN_NEW','ADMIN_CANCELED'],'« Votre veille est active » never leaves for a watch already over');
 });
 await check('seven days and twelve tries at most, then the administrator is told',async()=>{
  const E=await customer(6),e=await intent(E);await apply(e,'sub_e');
  await sql(`update prospectos_private.watch_mails set attempts=11 where watch_id=$1 and kind='CUSTOMER_ACTIVE'`,[e]);
  const c=(await claim()).find(m=>m.subscription_id==='sub_e'&&m.kind==='CUSTOMER_ACTIVE');assert.equal((await finish(c.id,'RETRY','SMTP_451',60)).status,'FAILED');
  const F=await customer(7),f=await intent(F);await apply(f,'sub_f');
  await sql(`update prospectos_private.watch_mails set created_at=now()-interval '8 days' where watch_id=$1`,[f]);
  assert.ok(!(await claim()).some(m=>m.subscription_id==='sub_f'));assert.deepEqual((await mails(f)).map(m=>m.last_code),['TOO_OLD','TOO_OLD']);
 });
 await check('rights: the server only; a customer and a visitor read nothing and call nothing',async()=>{
  for(const who of [A.u,undefined]){
   await refused(()=>as(who,'select public.claim_watch_mails(5)'),/permission denied/,'claim');
   await refused(()=>as(who,`select public.finish_watch_mail(1,'SENT',null,null)`),/permission denied/,'finish');
   await refused(()=>as(who,'select * from prospectos_private.watch_mails'),/permission denied/,'the table');
  }
  await refused(()=>asService('select * from prospectos_private.watch_mails'),/permission denied/,'the server goes through the two functions');
  await refused(()=>finish(1,'OTHER'),/Invalid mail result/,'an unknown result');await refused(()=>finish(1,'FAILED','client@t'),/Invalid mail result/,'an address as a code');
  assert.equal((await sql(`select relrowsecurity r from pg_class where oid='prospectos_private.watch_mails'::regclass`)).rows[0].r,true);
 });
 await check('the migration can be run twice; its rollback leaves the watches as they were',async()=>{
  const all=async()=>JSON.stringify((await sql('select * from public.watch_subscriptions order by id')).rows);const before=await all();
  await run('098_watch_mails.sql');assert.equal(await all(),before);
  const text=await readFile(new URL('098_watch_mails.sql',dir),'utf8');
  await db.exec(text.split('-- Rollback:\n')[1].split('\nbegin;')[0].replace(/^-- /gm,''));
  assert.equal(await all(),before);const G=await customer(8),g=await intent(G);assert.equal((await apply(g,'sub_g')).outcome,'applied');
 });
}catch(e){results.push(['SETUP','FAIL',String(e?.message??e).split('\n')[0].slice(0,400)])}
for(const [n,s,m] of results)console.log(`${s}  ${n}${m?` — ${m}`:''}`);
const passed=results.filter(r=>r[1]==='PASS').length;
console.log(`\n${passed}/${results.length} passed`);
if(passed!==results.length)process.exit(1);
