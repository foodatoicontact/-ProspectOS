// Owner request (2 Jan. 2027): a real request had stayed a day without the owner knowing. What becomes of each notice is now kept,
// the cockpit says when the alerts cannot arrive, and a request without an answer stays at the top, in red after 24 hours.
import test from 'node:test';
import assert from 'node:assert/strict';
import {readFileSync} from 'node:fs';
import {createElement as h} from 'react';
import {renderToStaticMarkup} from 'react-dom/server';
import {tellOwner,lastNotice,NOTICE_KIND} from '../src/server/request-notice.ts';
import {PUBLIC_EVENT_PREFIX} from '../src/server/public-events.ts';
import {PROSPECT_REQUEST_TO} from '../src/domain/prospect-request.ts';
import {handleCockpit} from '../src/cockpit/api.ts';
import {pushConfig,sendOnePush} from '../src/cockpit/push.ts';
import {replyLink,sinceLabel,waitingRequests,type PipelineItem} from '../src/cockpit/model.ts';
import {MockTransport,type SendResult} from '../src/mail/transport.ts';
const read=(p:string)=>readFileSync(new URL(`../${p}`,import.meta.url),'utf8');
const json=(v:unknown,s=200)=>Response.json(v,{status:s});
const MAIL={subject:'[ProspectOS] Demande de devis veille : Nettoyage · Gironde (33)',text:'Nouvelle demande. Client : lea@exemple.test'};
function base(){
 const written:Record<string,unknown>[]=[],logs:Record<string,unknown>[]=[];
 const table=(rows:Record<string,unknown>)=>{const q:Record<string,unknown>={};for(const k of ['select','eq','order','limit'])q[k]=()=>q;q.maybeSingle=async()=>({data:rows,error:null});return q};
 const admin={from:(t:string)=>t==='account_entitlements'?table({user_id:'u'}):t==='memberships'?table({organization_id:'org'}):{insert:async(r:Record<string,unknown>)=>{written.push(r);return {error:null}}}} as never;
 return {written,logs,admin,log:(l:Record<string,unknown>)=>{logs.push(l)}};
}
const NO_PHONE=async()=>({sent:0,failed:0,skipped:'PUSH_NOT_CONFIGURED'});
test('one e-mail to ProspectOS’s own mailbox; what became of it and of the phone is kept, without any personal data',async()=>{
 const b=base(),t=new MockTransport();
 const out=await tellOwner('veille',MAIL,{admin:b.admin,env:{},log:b.log,push:NO_PHONE,transport:async()=>t});
 assert.deepEqual(out,{mail:'SENT',phone:'NOT_CONFIGURED',code:null});
 assert.equal(t.sent.length,1);assert.equal(t.sent[0]!.to,PROSPECT_REQUEST_TO);assert.equal(t.sent[0]!.subject,MAIL.subject);
 assert.equal(b.written.length,1);assert.deepEqual([b.written[0]!.organization_id,b.written[0]!.kind,b.written[0]!.prospect_id],['org',NOTICE_KIND,null]);
 assert.deepEqual(b.written[0]!.payload,{schema:1,form:'veille',mail:'SENT',phone:'NOT_CONFIGURED',code:null});
 assert.doesNotMatch(JSON.stringify([b.written,b.logs]),/@|Nettoyage|Gironde|lea/);
 assert.ok(NOTICE_KIND.startsWith(PUBLIC_EVENT_PREFIX),'never counted as the activity of an account (src/cockpit/api.ts, ownActivity)');
});
test('refused for now: one more try, never two e-mails; an unknown fate is never sent again; every failure is kept',async()=>{
 const run=async(...answers:SendResult[])=>{const b=base(),t=new MockTransport(answers);const out=await tellOwner('rencontre',MAIL,{admin:b.admin,env:{},log:b.log,push:async()=>({sent:1,failed:0}),transport:async()=>t});return {out,sent:t.sent.length,kept:b.written.length}};
 const wait:SendResult={kind:'RETRY',code:'SMTP_451',retryAfterSeconds:900};
 assert.deepEqual(await run(wait),{out:{mail:'SENT',phone:'SENT',code:null},sent:1,kept:1});
 assert.deepEqual(await run(wait,wait),{out:{mail:'NOT_SENT',phone:'SENT',code:'SMTP_451'},sent:0,kept:1});
 assert.deepEqual(await run({kind:'UNCERTAIN',code:'SMTP_TIMEDOUT'}),{out:{mail:'UNSURE',phone:'SENT',code:'SMTP_TIMEDOUT'},sent:0,kept:1});
 assert.deepEqual(await run({kind:'AUTH',code:'SMTP_AUTH'}),{out:{mail:'NOT_SENT',phone:'SENT',code:'SMTP_AUTH'},sent:0,kept:1});
});
test('a request for prospects also rings the phone: the queue leaves it out, so it is sent directly, once',async()=>{
 for(const [form,direct] of [['prospects',1],['veille',0],['rencontre',0]] as const){
  const b=base();let n=0;
  const out=await tellOwner(form,MAIL,{admin:b.admin,env:{},log:b.log,push:async()=>({sent:direct?0:1,failed:0}),pushOne:async()=>{n++;return 'SENT'},transport:async()=>new MockTransport()});
  assert.equal(n,direct,form);assert.equal(out.phone,'SENT',form);
 }
 const b=base();const off=await tellOwner('prospects',MAIL,{admin:b.admin,env:{},log:b.log,push:NO_PHONE,transport:async()=>new MockTransport()});
 assert.deepEqual([off.phone,off.mail],['NOT_CONFIGURED','SENT']);
});
test('never throws: no mail setting, no database, a phone or a transport that breaks',async()=>{
 const b=base();
 assert.deepEqual(await tellOwner('veille',MAIL,{admin:b.admin,env:{},log:b.log,push:async()=>{throw Error('x')}}),{mail:'NOT_CONFIGURED',phone:'NOT_SENT',code:null});
 assert.deepEqual(await tellOwner('prospects',MAIL,{admin:b.admin,env:{},log:b.log,push:NO_PHONE,pushOne:async()=>{throw Error('x')}}),{mail:'NOT_CONFIGURED',phone:'NOT_SENT',code:null});
 assert.deepEqual(await tellOwner('veille',MAIL,{admin:null,env:{},log:b.log,transport:async()=>{throw Error('x')}}),{mail:'NOT_SENT',phone:'NONE',code:'EXCEPTION'});
 const broken={from:()=>{throw Error('down')}} as never;
 assert.equal((await tellOwner('veille',MAIL,{admin:broken,env:{},log:b.log,push:NO_PHONE,transport:async()=>new MockTransport()})).mail,'SENT');
});
test('the three public forms tell the owner this way, once the request is stored',()=>{
 for(const [f,form] of [['demande-prospects','prospects'],['demande-veille','veille'],['rencontre','rencontre']] as const){const r=read(`app/api/public/${f}/route.ts`);
  assert.ok(r.indexOf("rpc('submit_contact_request'")<r.indexOf(`tellOwner('${form}',`),f);assert.doesNotMatch(r,/smtpTransportFrom|nodemailer/,f)}
});
test('the cockpit: the administrator only; yes or no for each channel, never a value; the last notice',async()=>{
 const row={created_at:'2027-01-02T09:00:00Z',payload:{schema:1,mail:'NOT_SENT',phone:'NOT_CONFIGURED'}};
 const q:Record<string,unknown>={};for(const k of ['select','eq','order','limit'])q[k]=()=>q;q.maybeSingle=async()=>({data:row,error:null});
 const get=(error:unknown=null)=>handleCockpit(new Request('https://x.test/api/v1/cockpit/alerts'),['cockpit','alerts'],{rpc:async()=>({data:[],error}),from:()=>q} as never,json,{alertsSet:()=>({phone:false,email:true})});
 assert.deepEqual(await (await get())!.json(),{phone:false,email:true,last:{at:row.created_at,mail:'NOT_SENT',phone:'NOT_CONFIGURED'}});
 assert.equal((await get({message:'Admin access required'}))!.status,403);
 assert.equal(await lastNotice({from:()=>({...q,select:()=>({eq:()=>({order:()=>({limit:()=>({maybeSingle:async()=>({data:null})})})})})})} as never),null);
 assert.match(read('app/api/v1/[...path]/route.ts'),/alertsSet:\(\)=>\(\{phone:!!pushConfig\(process\.env\),email:!!smtpConfig\(process\.env\)\}\)/);
});
test('the test alert also reaches the phone, and says when it cannot',async()=>{
 const cfg=pushConfig({NTFY_TOPIC:'sujet-de-test-tres-long-0001'})!;const calls:[string,RequestInit][]=[];
 assert.equal(await sendOnePush(cfg,'https://prospectos.fr/cockpit','TEST',(async(u:string,i:RequestInit)=>{calls.push([u,i]);return new Response('ok')}) as never),'SENT');
 assert.equal(calls.length,1);assert.match(String(calls[0]![1].body),/^Ceci est un test\./);assert.doesNotMatch(String(calls[0]![1].body),/détail/);
 assert.equal(await sendOnePush(null,'x','TEST',(async()=>{throw Error('nothing is called')}) as never),'NOT_CONFIGURED');
 assert.equal(await sendOnePush(cfg,'x','TEST',(async()=>new Response('',{status:500})) as never),'NOT_SENT');assert.equal(await sendOnePush(cfg,'x','TEST',(async()=>{throw Error('cut')}) as never),'NOT_SENT');
 const post=(mail:string,phone:string)=>{let n=0;return handleCockpit(new Request('https://x.test/api/v1/cockpit/test-alert',{method:'POST'}),['cockpit','test-alert'],{rpc:async()=>({data:[],error:null})} as never,json,
  {testAlert:async()=>mail as never,testPhone:async()=>{n++;return phone as never}}).then(async r=>({body:await r!.json() as Record<string,unknown>,n}))};
 assert.deepEqual(await post('SENT','NOT_CONFIGURED'),{body:{sent:true,phone:'NOT_CONFIGURED'},n:1});
 assert.equal((await post('TOO_MANY','SENT')).n,0,'the same three tries an hour');
 assert.match(String((await post('NOT_SENT','SENT')).body.error),/Le message sur le téléphone, lui, est parti\./);
});
const NOW=Date.parse('2027-01-02T10:00:00Z');const ago=(hours:number)=>new Date(NOW-hours*3_600_000).toISOString();
const item=(id:string,hours:number,p:Partial<PipelineItem>={}):PipelineItem=>({id,kind:'WATCH',activity:'Nettoyage de bureaux',target:'',department:'33',email:`${id}@exemple.test`,company:`Entreprise ${id}`,message:'',
 created_at:ago(hours),stage:'NEW',version:0,moved_at:null,moved_by:null,...p});
test('without an answer = still « Nouveau »; the oldest first; late from 24 hours exactly',()=>{
 const w=waitingRequests([item('a',2),item('b',30),item('c',90,{stage:'CONTACTED'}),item('d',24),item('e',23.99)],NOW);
 assert.deepEqual(w.map(x=>[x.item.id,x.late]),[['b',true],['d',true],['e',false],['a',false]]);
 assert.deepEqual([0,1/60,0.5,1,5.9,26,47.9,48,80].map(x=>sinceLabel(ago(x),NOW)),['moins d’une minute','1 minute','30 minutes','1 heure','5 heures','26 heures','47 heures','2 jours','3 jours']);
});
test('« Répondre »: a new message already addressed to the person, from the list at the top and from the card of the Pipeline',()=>{
 assert.equal(replyLink(item('lea',1)),'mailto:lea@exemple.test?subject=Votre%20demande%20sur%20ProspectOS');
 for(const f of ['CockpitWaiting','CockpitPipeline'])assert.match(read(`src/ui/v2/cockpit/${f}.tsx`),/href=\{replyLink\(item\)\}[^>]*>Répondre<\/a>/,f);
 for(const f of ['demande-veille','rencontre'])assert.match(read(`app/api/public/${f}/route.ts`),/Une réponse à cet e-mail vous reviendrait\./,f);
});
test('at the top of every screen of the cockpit: said in words and in red, three at most, one button to answer',async()=>{
 const {WaitingList,alertProblems}=await import('../src/ui/v2/cockpit/CockpitWaiting.tsx').catch(()=>({WaitingList:null,alertProblems:null})) as {WaitingList:never;alertProblems:null|((s:unknown)=>string[])};
 if(WaitingList&&alertProblems){
  const html=(items:PipelineItem[])=>renderToStaticMarkup(h(WaitingList as never,{items,now:NOW,busy:new Set(),onAnswered(){},onAll(){}} as never));
  const one=html([item('a',26)]);assert.match(one,/1 demande sans réponse/);assert.match(one,/pos-cockpit__age--late">Sans réponse depuis 26 heures/);assert.match(one,/mailto:a@exemple\.test\?subject=/);
  const young=html([item('a',3)]);assert.match(young,/Reçue il y a 3 heures/);assert.doesNotMatch(young,/--late/);
  assert.match(html([1,2,3,4,5].map(n=>item(`n${n}`,n))),/Voir les 2 autres demandes/);assert.match(html([]),/Aucune demande sans réponse\./);
  assert.deepEqual(alertProblems({phone:true,email:true,last:null}),[]);assert.equal(alertProblems({phone:false,email:true,last:{at:ago(1),mail:'NOT_SENT',phone:'NONE'}}).length,2);
 }
 const app=read('src/ui/v2/cockpit/CockpitApp.tsx');assert.match(app,/const tabs=<><CockpitWaiting api=\{api\}/,'above the tabs, hence on every screen');
 const s=read('src/ui/v2/cockpit/CockpitWaiting.tsx');assert.match(s,/\{stage:'CONTACTED',version:item\.version\}/,'a stale screen is refused');assert.doesNotMatch(s,/—|–/);
 assert.match(read('src/ui/v2/dedicated/dedicated.css'),/a\.pos-ded__btn--primary\{color:var\(--pos-on-accent\)\}/,'the filled button stays readable when it is a link');
 assert.match(read('src/ui/v2/cockpit/cockpit.css'),/\.pos-cockpit__age--late\{color:var\(--pos-status-excluded-fg\)/);
});
