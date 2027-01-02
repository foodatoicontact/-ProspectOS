// Owner request (27 Dec. 2026): « Envoie une alerte de test […] depuis la production, clairement marquée « Test ». » The cockpit
// sends it, by the path of a real alert, for the administrator only.
import test from 'node:test';
import assert from 'node:assert/strict';
import {readFileSync} from 'node:fs';
import {sendTestAlert,testAlertMail,opsAddress,TEST_ALERTS_AN_HOUR} from '../src/server/ops-alert.ts';
import {handleCockpit} from '../src/cockpit/api.ts';
import type {OutgoingMail,SendResult} from '../src/mail/transport.ts';
const read=(p:string)=>readFileSync(new URL(`../${p}`,import.meta.url),'utf8');
const json=(v:unknown,s=200)=>Response.json(v,{status:s});
const SENT:SendResult={kind:'SENT',providerMessageId:null};
function outside(answer:SendResult|Error=SENT){
 const mails:OutgoingMail[]=[],logs:unknown[]=[],keys:string[]=[];let hits=0,closed=0;
 return {mails,logs,keys,closed:()=>closed,deps:{env:{OPS_ALERT_EMAIL:'alertes@exemple.test'},now:()=>Date.parse('2026-12-27T11:05:00Z'),log:(l:Record<string,unknown>)=>{logs.push(l)},
  admin:()=>({rpc:async(_:string,a:{p_key:string;p_limit:number})=>{keys.push(a.p_key);return {data:{allowed:++hits<=a.p_limit,retry_after:60},error:null}}}) as never,
  transport:async()=>({name:'t',close:async()=>{closed++},send:async(m:OutgoingMail)=>{if(answer instanceof Error)throw answer;if(answer.kind==='SENT')mails.push(m);return answer}}) as never}};
}
test('one e-mail, clearly marked « Test », to the address of the real alerts',async()=>{
 const o=outside();assert.equal(await sendTestAlert(o.deps),'SENT');
 assert.equal(o.mails.length,1);assert.equal(o.mails[0].to,opsAddress(o.deps.env));assert.match(o.mails[0].subject,/^Test : /);
 assert.match(o.mails[0].text,/Ceci est un test, demandé depuis le cockpit le 27 décembre 2026 à 12:05/);assert.match(o.mails[0].text,/rien à faire/);
 assert.equal(o.closed(),1);assert.deepEqual(o.logs,[]);
 assert.doesNotMatch(JSON.stringify(testAlertMail(new Date())),/—|–/);
});
test('three an hour at most; a failure is said, never the address',async()=>{
 const o=outside();for(let i=0;i<TEST_ALERTS_AN_HOUR;i++)assert.equal(await sendTestAlert(o.deps),'SENT');
 assert.equal(await sendTestAlert(o.deps),'TOO_MANY');assert.equal(o.mails.length,TEST_ALERTS_AN_HOUR);
 const refused=outside({kind:'AUTH',code:'SMTP_AUTH'});assert.equal(await sendTestAlert(refused.deps),'NOT_SENT');assert.equal(refused.closed(),1);
 const cut=outside(Error('smtp'));assert.equal(await sendTestAlert(cut.deps),'NOT_SENT');assert.equal(cut.closed(),1);
 const none=outside();assert.equal(await sendTestAlert({...none.deps,transport:undefined}),'NOT_CONFIGURED','no SMTP configuration');
 const unsure=outside({kind:'UNCERTAIN',code:'SMTP_TIMEDOUT'});assert.equal(await sendTestAlert(unsure.deps),'UNSURE','handed over, fate unknown: never « pas partie »');
 assert.deepEqual(refused.logs,[{component:'test-alert',event:'not_sent',code:'SMTP_AUTH'}],'the reason is in the log');
 for(const x of [refused,cut,none,unsure]){assert.equal(x.logs.length,1);assert.doesNotMatch(JSON.stringify(x.logs),/exemple\.test|@/)}
});
test('no valid address, or no server access to the database: nothing is sent, and it is said (second review, 27 Dec. 2026)',async()=>{
 for(const OPS_ALERT_EMAIL of [undefined,'','alertes@','a b@exemple.test']){const o=outside();assert.equal(await sendTestAlert({...o.deps,env:{OPS_ALERT_EMAIL,DEDICATED_NOTIFY_EMAIL:'autre@exemple.test'}}),'NO_ADDRESS');assert.equal(o.mails.length,0);assert.equal(o.keys.length,0)}
 const o=outside();assert.equal(await sendTestAlert({...o.deps,admin:()=>null}),'NOT_CONFIGURED');assert.equal(o.mails.length,0);
});
test('its counter is its own: a test never uses up the hour of a real alert',async()=>{
 const o=outside();await sendTestAlert(o.deps);assert.equal(o.keys.length,1);assert.match(o.keys[0]!,/^test_alert:/);
});
test('the route: the database names the administrator first; each answer has its own words',async()=>{
 const post=(answer:unknown,error:unknown=null)=>{let sent=0;const db={rpc:async()=>({data:[],error})} as never;
  return handleCockpit(new Request('https://x.test/api/v1/cockpit/test-alert',{method:'POST'}),['cockpit','test-alert'],db,json,{testAlert:async()=>{sent++;return answer as never}})
   .then(async r=>({status:r!.status,body:await r!.json() as {sent?:boolean;code?:string;error?:string},sent}))};
 // 2 Jan. 2027: the phone is tested by the same button (tests/request-notice.test.ts); here it is not set.
 assert.deepEqual(await post('SENT'),{status:200,body:{sent:true,phone:'NOT_CONFIGURED'},sent:1});
 const other=await post('SENT',{message:'Admin access required'});assert.deepEqual([other.status,other.body.code,other.sent],[403,'ADMIN_ACCESS_REQUIRED',0]);
 for(const [code,status] of [['TOO_MANY',429],['NO_ADDRESS',503],['NOT_CONFIGURED',503],['UNSURE',502],['NOT_SENT',502]] as const){const r=await post(code);assert.deepEqual([r.status,r.body.code],[status,code]);assert.ok(r.body.error);assert.doesNotMatch(r.body.error!,/—|–/)}
 const get=await handleCockpit(new Request('https://x.test/api/v1/cockpit/test-alert'),['cockpit','test-alert'],{} as never,json,{testAlert:async()=>{throw Error('a GET sends nothing')}});assert.equal(get!.status,404);
});
test('wired: the route gives the real sender, the feed shows the button',()=>{
 assert.match(read('app/api/v1/[...path]/route.ts'),/testAlert:\(\)=>sendTestAlert\(\{admin:uxAdmin,env:process\.env,/);
 assert.match(read('src/ui/v2/cockpit/CockpitApp.tsx'),/<CockpitTestAlert api=\{api\}\/>/);
 assert.match(read('src/ui/v2/cockpit/CockpitTestAlert.tsx'),/'cockpit\/test-alert','POST'/);
});
