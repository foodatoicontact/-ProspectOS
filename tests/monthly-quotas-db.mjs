// Migration 089 — quotas stay monthly whatever the billing interval (owner decision, 13 Dec. 2026). Checked on real
// PostgreSQL (PGlite) with the full migration chain: the window functions, then the three counters that use them —
// the commercial check (enforce_plan_limit), the AI outreach reservation and get_commercial_usage. A monthly
// subscription or a trial keeps exactly its former window (the whole period).
import {strict as assert} from 'node:assert';
import {readFile,readdir} from 'node:fs/promises';
import {PGlite} from '@electric-sql/pglite';

const WITHOUT=process.env.WITHOUT_089==='1';
const db=new PGlite();const sql=(t,p=[])=>db.query(t,p);
async function as(user,text,params=[]){await sql('reset role');await sql("select set_config('request.jwt.claim.sub',$1,false)",[user??'']);await sql(`set role ${user===undefined?'anon':'authenticated'}`);try{return await sql(text,params)}finally{await sql('reset role')}}
const results=[];const check=async(n,f)=>{try{await f();results.push([n,'PASS',''])}catch(e){results.push([n,'FAIL',String(e?.message??e).split('\n')[0].slice(0,400)])}};
async function refused(op,pattern,what){let msg=null;try{await op()}catch(e){msg=String(e.message)}if(msg===null)throw Error(`BYPASS: ${what}`);if(!pattern.test(msg))throw Error(`refused for the wrong reason (${msg})`)}
const iso=v=>new Date(v).toISOString().slice(0,10);
try{
 await db.exec(`create role anon nologin;create role authenticated nologin;create role service_role nologin bypassrls;create schema auth;
  create table auth.users(id uuid primary key,email text,email_confirmed_at timestamptz,raw_user_meta_data jsonb not null default '{}'::jsonb);
  create function auth.uid() returns uuid language sql stable as $$ select nullif(current_setting('request.jwt.claim.sub',true),'')::uuid $$;
  grant usage on schema auth,public to anon,authenticated,service_role;grant execute on function auth.uid() to anon,authenticated,service_role;
  set timezone='UTC';`);
 await db.exec(await readFile(new URL('../db/schema.sql',import.meta.url),'utf8'));
 const files=(await readdir(new URL('../db/migrations/',import.meta.url))).filter(f=>f.endsWith('.sql')).filter(f=>!(WITHOUT&&f.startsWith('089_'))).sort();
 for(const f of files)await db.exec(await readFile(new URL(`../db/migrations/${f}`,import.meta.url),'utf8'));
 await sql('update prospectos_private.discovery_quota_settings set runs_per_hour=1000, analyses_per_hour=1000, analyses_per_user_per_hour=1000, ai_offer_per_hour=1000, pro_discovery_limit=3');
 const U=n=>`00000000-0000-4000-8000-${String(n).padStart(12,'0')}`;
 const win=(s,e,at)=>sql(`select prospectos_private.quota_window_start($1::timestamptz,$2::timestamptz,$3::timestamptz) ws, prospectos_private.quota_window_end($1::timestamptz,$2::timestamptz,$3::timestamptz) we`,[s,e,at]).then(r=>[iso(r.rows[0].ws),iso(r.rows[0].we)]);

 await check('WINDOW: a month at most (monthly subscription, Stripe months of 28 to 31 days, a 7-day trial) is ONE window — as before',async()=>{
  assert.deepEqual(await win('2027-01-31','2027-02-28','2027-02-20'),['2027-01-31','2027-02-28']);
  assert.deepEqual(await win('2027-02-28','2027-03-31','2027-03-30'),['2027-02-28','2027-03-31'],'never cut on the 28th');
  assert.deepEqual(await win('2027-03-15','2027-04-15','2027-04-14'),['2027-03-15','2027-04-15']);
  assert.deepEqual(await win('2027-03-01','2027-03-08','2027-03-05'),['2027-03-01','2027-03-08'],'trial');
 });
 await check('WINDOW: a year is cut into months on the anniversary day (a 31st stays the 31st), the last one ending with the period',async()=>{
  const S='2027-01-31',E='2028-01-31';
  assert.deepEqual(await win(S,E,'2027-01-31'),['2027-01-31','2027-02-28']);
  assert.deepEqual(await win(S,E,'2027-02-27'),['2027-01-31','2027-02-28']);
  assert.deepEqual(await win(S,E,'2027-02-28'),['2027-02-28','2027-03-31']);
  assert.deepEqual(await win(S,E,'2027-03-30'),['2027-02-28','2027-03-31']);
  assert.deepEqual(await win(S,E,'2027-03-31'),['2027-03-31','2027-04-30']);
  assert.deepEqual(await win(S,E,'2028-01-15'),['2027-12-31','2028-01-31'],'last window = end of the period');
  assert.deepEqual(await win('2027-05-14','2028-05-14','2027-11-20'),['2027-11-14','2027-12-14']);
  assert.deepEqual(await win('2027-05-14','2100-01-01','2030-02-01'),['2030-01-14','2030-02-14'],'a long operator grant (partner Pro access) is monthly too');
 });

 // Two real accounts: a Pro paid annually (12 months) and a Pro paid monthly. Usage rows dated by hand, as the
 // reservations write them (billable, by user).
 const A=U(1),M=U(2);
 for(const [u,e] of [[A,'annuel@t'],[M,'mensuel@t']])await sql(`insert into auth.users(id,email,email_confirmed_at) values($1::uuid,$2,now())`,[u,e]);
 const orgA=(await as(A,`select public.create_organization('Annuel') id`)).rows[0].id;
 const orgM=(await as(M,`select public.create_organization('Mensuel') id`)).rows[0].id;
 await sql(`delete from public.account_entitlements where user_id in ($1,$2)`,[A,M]);
 await sql(`insert into public.account_entitlements(user_id,plan,status,starts_at,expires_at,updated_at) values
   ($1,'PRO','ACTIVE',now()-interval '40 days',now()+interval '325 days',now()),
   ($2,'PRO','ACTIVE',now()-interval '20 days',now()+interval '10 days',now())`,[A,M]);
 const use=(u,o,days,n)=>sql(`insert into prospectos_private.discovery_quota_usage(organization_id,user_id,action,billable,used_at)
   select $1,$2,'discovery',true,now()-make_interval(days=>$3) from generate_series(1,$4)`,[o,u,days,n]);
 await use(A,orgA,35,3);   // last month of the annual subscription: the whole monthly limit (3) used
 await use(M,orgM,15,3);   // the monthly subscription: the limit used in its current (only) window

 await check('ANNUAL: last month’s use is not counted this month — the counter starts again on the anniversary day',async()=>{
  const u=(await as(A,'select public.get_commercial_usage() u')).rows[0].u;
  assert.equal(u.discovery_used,0,'the annual Pro starts its month at 0');
  assert.equal(u.discovery_limit,3,'the monthly limit, never 12 × 3');
  assert.equal(u.period_end.slice(0,10),iso(Date.now()+325*864e5),'period_end is still the paid period');
  assert.ok(new Date(u.usage_period_end)-Date.now()<32*864e5,'usage_period_end: the end of THIS month');
  assert.ok(new Date(u.usage_period_start)<=new Date()&&new Date(u.usage_period_start)>new Date(Date.now()-32*864e5));
 });
 await check('ANNUAL: the check refuses at the monthly limit inside the window, and only there',async()=>{
  await sql('select prospectos_private.enforce_plan_limit($1,$2)',[A,'discovery']);   // 0/3 this month: allowed
  await use(A,orgA,0,3);
  await refused(()=>sql('select prospectos_private.enforce_plan_limit($1,$2)',[A,'discovery']),/plan_limit_reached/,'a 4th Discovery in the same month');
 });
 await check('MONTHLY: nothing changes — the whole paid period is the window (3/3 used: refused; the counters say 3)',async()=>{
  const u=(await as(M,'select public.get_commercial_usage() u')).rows[0].u;
  assert.equal(u.discovery_used,3);
  assert.equal(u.usage_period_start,u.period_start);assert.equal(u.usage_period_end,u.period_end);
  await refused(()=>sql('select prospectos_private.enforce_plan_limit($1,$2)',[M,'discovery']),/plan_limit_reached/,'over the monthly limit');
 });
 await check('AI OUTREACH: the reservation counts the same monthly window (last month’s 500 do not block this month)',async()=>{
  const pid=(await as(A,`insert into public.projects(organization_id,name) values($1,'P') returning id`,[orgA])).rows[0].id;
  const prospect=(await sql(`insert into public.prospects(organization_id,project_id,name) values($1,$2,'Une société') returning id`,[orgA,pid])).rows[0].id;
  await sql(`insert into prospectos_private.ai_outreach_usage(organization_id,prospect_id,user_id,subject_id,created_at)
    select $1,$2,$3,$3,now()-interval '35 days' from generate_series(1,500)`,[orgA,prospect,A]);
  const r=(await as(A,'select public.reserve_ai_outreach($1) id',[prospect])).rows[0].id;
  assert.ok(r,'reserved: 0/500 this month');
  const u=(await as(A,'select public.get_commercial_usage() u')).rows[0].u;
  assert.equal(u.ai_outreach_used,1);assert.equal(u.ai_outreach_limit,500);
 });
 await check('NOTHING ELSE: no limit, no grant, no row changed; the window functions are private',async()=>{
  const s=(await sql('select pro_discovery_limit from prospectos_private.discovery_quota_settings where singleton')).rows[0];
  assert.equal(s.pro_discovery_limit,3);
  for(const f of ['quota_window_start','quota_window_end'])for(const r of ['anon','authenticated'])
   assert.equal((await sql(`select has_function_privilege($1,'prospectos_private.${f}(timestamptz,timestamptz,timestamptz)','execute') x`,[r])).rows[0].x,false,`${r} ${f}`);
  for(const [f,r,x] of [['public.get_commercial_usage()','authenticated',true],['public.get_commercial_usage()','anon',false],['public.reserve_ai_outreach(uuid)','anon',false],['prospectos_private.enforce_plan_limit(uuid,text)','authenticated',false]])
   assert.equal((await sql(`select has_function_privilege($1,$2,'execute') x`,[r,f])).rows[0].x,x,`${r} ${f}`);
 });
}catch(e){results.push(['SETUP','FAIL',String(e?.message??e).split('\n')[0].slice(0,400)])}
for(const [n,s,m] of results)console.log(`${s}  ${n}${m?` — ${m}`:''}`);
const passed=results.filter(r=>r[1]==='PASS').length;
console.log(`\n${passed}/${results.length} passed`);
if(passed!==results.length)process.exit(1);
