// Migration 102 — a paid watch keeps the daily work open after the trial (owner decision, 28 Dec. 2026), on real PostgreSQL (PGlite)
// with the full migration chain: the records that exist stay open to changes, what makes the software plans stays closed, an unpaid or
// ended watch closes again, and nobody else gains anything. WITHOUT_102=1 runs the same checks without the migration: they must fail.
import {strict as assert} from 'node:assert';
import {readFile,readdir} from 'node:fs/promises';
import {PGlite} from '@electric-sql/pglite';

const WITHOUT=process.env.WITHOUT_102==='1';
const db=new PGlite();const sql=(t,p=[])=>db.query(t,p);
async function as(user,text,params=[]){await sql('reset role');await sql("select set_config('request.jwt.claim.sub',$1,false)",[user??'']);await sql(`set role ${user===undefined?'anon':'authenticated'}`);try{return await sql(text,params)}finally{await sql('reset role')}}
async function asService(text,params=[]){await sql('reset role');await sql("select set_config('request.jwt.claim.sub','',false)");await sql('set role service_role');try{return await sql(text,params)}finally{await sql('reset role')}}
const results=[];const check=async(n,f)=>{try{await f();results.push([n,'PASS',''])}catch(e){results.push([n,'FAIL',String(e?.message??e).split('\n')[0].slice(0,400)])}};
async function refused(op,pattern,what){let msg=null;try{await op()}catch(e){msg=String(e.message)}if(msg===null)throw Error(`BYPASS: ${what}`);if(!pattern.test(msg))throw Error(`refused for the wrong reason (${msg})`)}
const RLS=/row-level security/;
try{
 await db.exec(`create role anon nologin;create role authenticated nologin;create role service_role nologin bypassrls;create schema auth;
  create table auth.users(id uuid primary key,email text,email_confirmed_at timestamptz,raw_user_meta_data jsonb not null default '{}'::jsonb);
  create function auth.uid() returns uuid language sql stable as $$ select nullif(current_setting('request.jwt.claim.sub',true),'')::uuid $$;
  grant usage on schema auth,public to anon,authenticated,service_role;grant execute on function auth.uid() to anon,authenticated,service_role;
  set timezone='UTC';`);
 await db.exec(await readFile(new URL('../db/schema.sql',import.meta.url),'utf8'));
 const dir=new URL('../db/migrations/',import.meta.url),files=(await readdir(dir)).filter(f=>f.endsWith('.sql')).sort();
 const run=async f=>db.exec(await readFile(new URL(f,dir),'utf8'));
 for(const f of files.filter(f=>f<'102_'))await run(f);
 const policies=async()=>(await sql(`select tablename||'.'||policyname||' '||coalesce(qual,'')||' '||coalesce(with_check,'') p from pg_policies where schemaname='public' order by 1`)).rows.map(r=>r.p);
 const before=await policies();
 if(!WITHOUT)for(const f of files.filter(f=>f>='102_'))await run(f);

 const U=n=>`00000000-0000-4000-8000-${String(n).padStart(12,'0')}`;
 const customer=async(n,name)=>{const u=U(n);await sql(`insert into auth.users(id,email,email_confirmed_at) values($1::uuid,$2,now())`,[u,`client${n}@t`]);
  const org=(await as(u,'select public.create_organization($1) id',[name])).rows[0].id;
  await trial(u,"now()+interval '5 days'");
  const project=(await as(u,`insert into public.projects(organization_id,name) values($1,'Projet') returning id`,[org])).rows[0].id;
  const prospect=(await as(u,`insert into public.prospects(organization_id,project_id,name,website) values($1,$2,'EXEMPLE','https://exemple.example') returning id`,[org,project])).rows[0].id;
  return {u,org,project,prospect}};
 const trial=(u,ends,plan='BETA')=>sql(`insert into public.account_entitlements(user_id,plan,status,starts_at,expires_at,updated_at) values($1,$2,'ACTIVE',now()-interval '40 days',${ends},now())
  on conflict(user_id) do update set plan=excluded.plan,status='ACTIVE',starts_at=excluded.starts_at,expires_at=excluded.expires_at,updated_at=now()`,[u,plan]);
 let evt=0;const apply=(c,status='active',{end="2099-01-28T09:35:26Z",ending=false}={})=>asService(
  `select public.apply_watch_subscription($1,$2,$3,$4,$5,'month',false,1,$6::timestamptz,$7) r`,[c.watch,`evt_${++evt}`,`sub_${c.u.slice(-4)}`,`cus_${c.u.slice(-4)}`,status,end,ending]).then(r=>r.rows[0].r);
 const buy=async c=>{c.watch=(await as(c.u,`select public.create_watch_intent($1,'REGIONS',array['11'],'nettoyage','month') r`,[c.org])).rows[0].r.id;return c};
 const over=c=>trial(c.u,"now()-interval '1 day'");
 // W pays for a watch; S never did; each trial is over.
 const W=await customer(1,'Veille'),S=await customer(2,'Sans veille');
 await buy(W);await apply(W);await over(W);await over(S);
 const daily=c=>[
  ['status',()=>as(c.u,`update public.prospects set status='À contacter' where id=$1 returning id`,[c.prospect])],
  ['evidence',()=>as(c.u,`insert into public.evidence(prospect_id,organization_id,criterion,value,status,source_url,excerpt,observed_at) values($1,$2,'effectif',true,'NOT_VERIFIED','https://exemple.example','Extrait',now()) returning id`,[c.prospect,c.org])],
  ['channel',()=>as(c.u,`insert into public.channels(prospect_id,organization_id,kind,value,source_url) values($1,$2,'form','https://exemple.example/contact','https://exemple.example/contact') returning id`,[c.prospect,c.org])],
  ['message',()=>as(c.u,`insert into public.outreach(prospect_id,organization_id,content) values($1,$2,'Bonjour') returning id`,[c.prospect,c.org])]];
 const paidOnly=c=>[
  ['a new project',()=>as(c.u,`insert into public.projects(organization_id,name) values($1,'Autre') returning id`,[c.org])],
  ['a new target',()=>as(c.u,`insert into public.icps(organization_id,project_id,criteria) values($1,$2,'[]') returning id`,[c.org,c.project])],
  ['a new company',()=>as(c.u,`insert into public.prospects(organization_id,project_id,name,website) values($1,$2,'AUTRE','https://autre.example') returning id`,[c.org,c.project])]];
 const changes=async op=>{const r=await op();assert.equal(r.rows.length,1,'one row changed')};

 await check('a paid watch, the trial over: the records stay open to changes',async()=>{for(const [n,op] of daily(W))await changes(op).catch(e=>{throw Error(`${n}: ${e.message}`)})});
 await check('a paid watch does not open the software: no other project, target or company',async()=>{
  for(const [n,op] of paidOnly(W))await refused(op,RLS,n);
  assert.equal((await as(W.u,`update public.projects set name='Autre' where id=$1 returning id`,[W.project])).rows.length,0,'its project is not changed');
  assert.equal((await as(W.u,`delete from public.projects where id=$1 returning id`,[W.project])).rows.length,0);
 });
 await check('no watch: closed as before',async()=>{
  assert.equal((await daily(S)[0][1]()).rows.length,0);
  for(const [n,op] of [...daily(S).slice(1),...paidOnly(S)])await refused(op,RLS,n);
  assert.equal((await as(S.u,'select public.watch_access_open() r')).rows[0].r,false);
 });
 await check('someone else’s record stays out of reach, watch or not',async()=>{
  assert.equal((await as(W.u,`update public.prospects set status='À contacter' where id=$1 returning id`,[S.prospect])).rows.length,0);
  await refused(()=>as(W.u,`insert into public.channels(prospect_id,organization_id,kind,value,source_url) values($1,$2,'form','https://x.example','https://x.example')`,[S.prospect,S.org]),RLS,'another organization');
 });
 await check('an official notice: confirming and cancelling pass the gate with a paid watch only',async()=>{
  for(const c of [W,S])c.signal=(await sql(`insert into public.signals(organization_id,project_id,prospect_id,provider,signal_type,title,excerpt,source_url,source_type,observed_at,confidence,content_hash,event_key,raw_metadata)
   values($1,$2,$3,'bodacc','expansion','Transfert','Transfert de siège','https://www.bodacc.fr/x','legal_announcement',now(),0.9,$4,$4,'{}') returning id`,[c.org,c.project,c.prospect,c.u.slice(-4).repeat(16)])).rows[0].id;
  for(const f of ['confirm_official_notice','revoke_official_notice']){
   const sig=(await sql(`select pg_get_function_identity_arguments(oid) a,pronargs n,pronargdefaults d from pg_proc where proname=$1`,[f])).rows[0],call=c=>as(c.u,`select public.${f}(${['$1',...Array(sig.n-sig.d-1).fill('null')].join(',')})`,[c.signal]);
   await refused(()=>call(S),/Access ended/,`${f} without a watch`);
   let said='';try{await call(W)}catch(e){said=String(e.message)}assert.doesNotMatch(said,/Access ended/,`${f} with a paid watch`);
  }
 });
 await check('two organizations: the watch is the person’s, their rights stay those of each organization',async()=>{
  const other=(await as(W.u,'select public.create_organization($1) id',['Deuxième'])).rows[0]?.id??null;
  assert.equal((await as(W.u,'select public.watch_access_open() r')).rows[0].r,true,'whatever organization is read first');
  if(other)await refused(()=>as(W.u,`insert into public.projects(organization_id,name) values($1,'X')`,[other]),RLS,'still no new project');
 });
 await check('the server asks the same rule: open for its customer, closed without a session',async()=>{
  assert.equal((await as(W.u,'select public.watch_access_open() r')).rows[0].r,true);
  await refused(()=>as(undefined,'select public.watch_access_open()'),/permission denied/,'anon');
  for(const f of ['prospectos_private.watch_access_for(uuid)'])assert.equal((await sql(`select has_function_privilege('authenticated',$1,'execute') a`,[f])).rows[0].a,false,'the rule for another person is not readable');
 });
 await check('the quotas of the plans are untouched: a watch alone has no AI message and no analysis',async()=>{
  await refused(()=>as(W.u,'select public.reserve_ai_outreach($1)',[W.prospect]),/ai_outreach_not_available/,'an AI message');
  await refused(()=>as(W.u,'select public.reserve_offer_analysis($1,$2)',[W.project,'a'.repeat(64)]),/plan_limit_reached/,'an analysis: none is left once the plan is over');
  const m=(await readFile(new URL('102_watch_daily_access.sql',dir),'utf8')).split('\n').filter(l=>!l.trim().startsWith('--')).join('\n');
  assert.doesNotMatch(m,/reserve_|usage|quota|stripe|billing|account_entitlements\s+set|alter table|create table|insert into public\.|update public\./i);
  assert.equal((await sql('select prospectos_private.access_open_for($1::uuid) r',[W.u])).rows[0].r,false,'the plan itself is over');
 });
 await check('unpaid: closed; paid again: open; ended at its scheduled date: closed',async()=>{
  const open=async()=>[(await as(W.u,'select public.watch_access_open() r')).rows[0].r,(await daily(W)[0][1]()).rows.length];
  await apply(W,'past_due');assert.deepEqual(await open(),[false,0]);
  await apply(W,'active');assert.deepEqual(await open(),[true,1]);
  await apply(W,'active',{ending:true});assert.deepEqual(await open(),[true,1],'cancelled for later: open until the end of what is paid');
  await apply(W,'active',{ending:true,end:'2026-01-01T00:00:00Z'});assert.deepEqual(await open(),[false,0],'the end has passed');
  await apply(W,'active');assert.deepEqual(await open(),[true,1]);
 });
 await check('a trial or a plan gives exactly what it gave: everything open',async()=>{
  const P=await customer(4,'Abonné');await trial(P.u,"now()+interval '20 days'",'PAID');
  for(const [n,op] of [...daily(P),...paidOnly(P)])await changes(op).catch(e=>{throw Error(`${n}: ${e.message}`)});
  await as(P.u,'select public.reserve_offer_analysis($1,$2)',[P.project,'a'.repeat(64)]);
 });
 await check('the messages about the end of the trial are not sent to a customer of the watch; the others are',async()=>{
  const D=await buy(await customer(5,'Jour 6')),E=await customer(6,'Jour 6 sans veille');await apply(D);
  for(const c of [D,E,W,S]){await sql(`insert into public.push_subscriptions(user_id,endpoint,p256dh,auth) values($1,$2,$3,$4)`,[c.u,`https://push.example/${c.u}`,'p'.repeat(87),'a'.repeat(22)]);
   await sql(`insert into public.user_app_settings(user_id,push_trial,push_delivery) values($1,true,true) on conflict(user_id) do update set push_trial=true,push_delivery=true`,[c.u])}
  for(const c of [D,E])await trial(c.u,"now()+interval '30 hours'");
  const told=(await asService('select public.claim_trial_day6(50) r')).rows[0].r.map(x=>x.user_id);
  assert.ok(told.includes(E.u),'a trial without a watch is reminded');assert.ok(!told.includes(D.u),'not a customer');
  const push=(c,kind)=>sql(`select prospectos_private.queue_user_push($1,$2,'/app',$3) r`,[c.u,kind,`${kind}:${c.u}`]).then(r=>r.rows[0].r);
  assert.equal(await push(W,'TRIAL_ENDED'),false);assert.equal(await push(S,'TRIAL_ENDED'),true);
  assert.equal(await push(W,'DELIVERY'),true,'its Monday list is still announced');
 });
 await check('only the rules named here change, and the migration can be run twice',async()=>{
  const now=await policies(),name=p=>p.split(' ')[0];
  assert.deepEqual(now.map(name),before.map(name));
  assert.deepEqual(now.filter((p,i)=>p!==before[i]).map(name),['discovery_runs.discovery_runs_update','icps.tenant_delete','icps.tenant_insert','icps.tenant_update','projects.tenant_delete','projects.tenant_insert','projects.tenant_update','prospects.tenant_insert']);
  for(const p of now.filter((p,i)=>p!==before[i]))assert.ok(before.includes(p.replaceAll('plan_access_open','write_access_open')),`same rule under its own name: ${p}`);
  await run('102_watch_daily_access.sql');assert.deepEqual(await policies(),now);
 });
}catch(e){results.push(['SETUP','FAIL',String(e?.stack??e).slice(0,900)])}
for(const [n,s,d] of results)console.log(`${s==='PASS'?'ok':'not ok'} - ${n}${d?` — ${d}`:''}`);
const failed=results.filter(r=>r[1]!=='PASS').length;console.log(`${results.length-failed}/${results.length} passed`);
process.exit(failed?1:0);
