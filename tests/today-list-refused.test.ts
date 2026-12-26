// Owner request (27 Dec. 2026): « une fiche refusée par la base ne bloque jamais les autres. Si rien ne peut s'enregistrer, le
// client voit « Nous préparons votre liste, revenez dans quelques minutes. », jamais un écran vide, et je suis alerté. »
// The real database is checked by tests/next-best-action-db.mjs (ONE REFUSED ROW).
import test from 'node:test';
import assert from 'node:assert/strict';
import {readFileSync} from 'node:fs';
import {handleNextBestActions,saveEach,SAVE_CALLS,type ListAlert} from '../src/nba/api.ts';
import {alertListRefused,listAlertMail,opsAddress,LIST_ALERT_KIND} from '../src/server/ops-alert.ts';
import {EDITOR} from '../src/domain/legal.ts';
const read=(p:string)=>readFileSync(new URL(`../${p}`,import.meta.url),'utf8');
const P='00000000-0000-4000-8000-000000000001',O='00000000-0000-4000-8000-0000000000aa';
const rows=(n:number,bad:number[]=[])=>Array.from({length:n},(_,i)=>({prospect_id:`p${i}`,bad:bad.includes(i)}));
// The function of migration 031 seen from outside: one refused row refuses its whole call, with a database code.
function base(code='23514'){
 const saved:string[]=[];let calls=0;
 return {saved,calls:()=>calls,db:{rpc:async(_:string,a:{p_items:{prospect_id:string;bad?:boolean}[]})=>{calls++;
  if(a.p_items.some(i=>i.bad))return {data:null,error:{code,message:'refused'}};
  saved.push(...a.p_items.map(i=>i.prospect_id));return {data:{created:a.p_items.length,unchanged:0,superseded:0,kept_approved:0},error:null}}} as never};
}
test('one refused row: every other one is saved, whatever its place; nothing is refused = one call a slice, as before',async()=>{
 for(const at of [0,49,99]){const b=base();const t=await saveEach(b.db,P,rows(100,[at]));
  assert.deepEqual([t.created,t.refused,t.codes],[99,1,['23514']]);assert.ok(!b.saved.includes(`p${at}`));assert.ok(b.calls()<=15,`${b.calls()} calls`)}
 const several=base();const t=await saveEach(several.db,P,rows(250,[3,120,240]));assert.deepEqual([t.created,t.refused],[247,3]);
 const clean=base();assert.deepEqual(await saveEach(clean.db,P,rows(250)),{created:250,unchanged:0,superseded:0,kept_approved:0,refused:0,codes:[]});assert.equal(clean.calls(),3);
});
test('everything refused: a bounded number of calls, all counted; a missing right or a cut connection is said at once',async()=>{
 const all=base();const t=await saveEach(all.db,P,rows(500,Array.from({length:500},(_,i)=>i)));
 assert.equal(t.refused,500);assert.equal(t.created,0);assert.equal(all.calls(),SAVE_CALLS);
 for(const code of ['42501','57014','PGRST301','']){const b=base(code);await assert.rejects(()=>saveEach(b.db,P,rows(9,[4])),/DATABASE_REQUEST_FAILED/);assert.equal(b.calls(),1,`${code||'no code'}: not cut`)}
});

// A member's project with two companies, read by the route; `save` and `prospects` decide what the database answers.
const COMPANY=(n:number)=>({id:`00000000-0000-4000-8000-00000000010${n}`,project_id:P,name:`Société ${n}`,status:'NEW',evidence:[]});
function member(o:{save:(items:unknown[])=>{data:unknown;error:unknown};refresh?:unknown;prospects?:unknown}){
 const answer:Record<string,unknown>={projects:{id:P,offer:'',icps:[],organization_id:O},prospects:[COMPANY(1),COMPANY(2)],watch_profiles:null};
 const from=(table:string)=>{const data=table in answer?answer[table]:[];const error=table==='prospects'&&o.prospects?o.prospects:null;
  const q:unknown=new Proxy({},{get:(_,k)=>k==='then'?(ok:(v:unknown)=>unknown)=>ok({data:error?null:data,error}):()=>q});return q};
 return {from,rpc:async(fn:string,a:{p_items?:unknown[]})=>fn==='save_nba_actions'?o.save(a.p_items!):fn==='refresh_nba_states'?{data:{},error:o.refresh??null}:{data:{},error:null}} as never;
}
const json=(v:unknown,s=200)=>Response.json(v,{status:s});
async function open(db:never,sub='ensure-fresh'){
 const alerts:ListAlert[]=[];
 const r=await handleNextBestActions(new Request('http://x',{method:'POST'}),['projects',P,'next-best-actions',sub],sub==='compute'?{}:{reason:'data_changed'},db,json,{enabled:true,now:()=>new Date('2026-12-27T08:00:00Z'),requireEntitlement:async()=>{},alert:e=>alerts.push(e)});
 return {status:r!.status,body:await r!.json() as Record<string,unknown>,alerts};
}
test('the route answers how many were refused, and tells the owner; a clean list tells nobody',async()=>{
 const refused={data:null,error:{code:'23514',message:'x'}};
 for(const sub of ['ensure-fresh','compute']){
  const none=await open(member({save:()=>refused}),sub);assert.ok(none.status<300);assert.equal(none.body.refused,2);
  assert.deepEqual(none.alerts,[{project_id:P,refused:2,saved:0,codes:['23514']}]);
  const one=await open(member({save:i=>i.length>1||JSON.stringify(i).includes(COMPANY(2).id)?refused:{data:{created:1},error:null}}),sub);
  assert.deepEqual([one.body.created,one.body.refused],[1,1]);assert.deepEqual(one.alerts,[{project_id:P,refused:1,saved:1,codes:['23514']}]);
  const fine=await open(member({save:i=>({data:{created:i.length},error:null})}),sub);assert.deepEqual([fine.body.created,fine.body.refused,fine.alerts.length],[2,0,0]);
  const broken=await open(member({save:()=>refused,prospects:{message:'down'}}),sub);assert.equal(broken.status,400);assert.deepEqual(broken.alerts.map(a=>a.codes),[['COMPUTATION_FAILED']]);
  // Someone who is not a member is refused before anything: no alert.
  const other=await open(member({save:()=>refused,refresh:{message:'Forbidden'}}),sub);assert.equal(other.status,400);assert.equal(other.alerts.length,0);
 }
});

function owner(){
 const hits=new Map<string,number>(),events:Record<string,unknown>[]=[],mails:{to:string;subject:string;text:string}[]=[],logs:Record<string,unknown>[]=[];
 const admin={rpc:async(_:string,a:{p_key:string;p_limit:number})=>{const n=(hits.get(a.p_key)??0)+1;hits.set(a.p_key,n);return {data:{allowed:n<=a.p_limit,retry_after:9},error:null}},
  from:(t:string)=>t==='events'?{insert:async(e:Record<string,unknown>)=>{events.push(e);return {error:null}}}:{select:()=>({eq:()=>({maybeSingle:async()=>({data:{organization_id:O}})})})}};
 return {events,mails,logs,deps:{admin:()=>admin as never,env:{},log:(l:Record<string,unknown>)=>{logs.push(l)},transport:async()=>({name:'t',close:async()=>{},send:async(m:never)=>{mails.push(m);return {kind:'SENT' as const,providerMessageId:null}}})}};
}
test('the alert: a line in the journal, an e-mail to the owner\'s own address, once an hour — and nothing about anyone',async()=>{
 const o=owner(),e:ListAlert={project_id:P,refused:2,saved:0,codes:['23514']};
 assert.deepEqual(await alertListRefused(e,o.deps),{traced:true,mailed:true});
 assert.deepEqual(o.events,[{organization_id:O,prospect_id:null,actor_id:null,kind:LIST_ALERT_KIND,payload:{schema:1,refused:2,saved:0,codes:['23514']}}]);
 assert.equal(o.mails[0]!.to,EDITOR.legalEmail);assert.match(o.mails[0]!.text,/n’a pas pu être enregistrée/);
 assert.deepEqual(await alertListRefused(e,o.deps),{traced:false,mailed:false},'the same project, the same hour');
 assert.deepEqual(await alertListRefused({...e,project_id:O},o.deps),{traced:true,mailed:false},'another project: traced, one e-mail an hour');
 assert.equal(o.mails.length,1);
 assert.equal(opsAddress({OPS_ALERT_EMAIL:'alerte@example.fr'}),'alerte@example.fr');assert.equal(opsAddress({OPS_ALERT_EMAIL:'pas une adresse'}),EDITOR.legalEmail);
 assert.match(listAlertMail({...e,refused:1,saved:15}).text,/^Bonjour,\n\n1 fiche n’a pas pu être enregistrée dans une liste « Aujourd’hui »\. Les 15 autres sont affichées\./);
 assert.match(listAlertMail({...e,refused:3,saved:15}).text,/3 fiches n’ont pas pu être enregistrées/);
 for(const t of [o.mails[0]!.subject,o.mails[0]!.text])assert.doesNotMatch(t,/—|Société|@/);
});
test('the alert never breaks the answer: no database, a refused journal, a mail server down',async()=>{
 const e:ListAlert={project_id:P,refused:1,saved:0,codes:[]};const o=owner();
 assert.deepEqual(await alertListRefused(e,{...o.deps,admin:()=>null}),{traced:false,mailed:false});
 assert.deepEqual(await alertListRefused(e,{...o.deps,admin:()=>{throw Error('x')}}),{traced:false,mailed:false});
 assert.deepEqual(await alertListRefused(e,{...o.deps,transport:async()=>{throw Error('smtp')}}),{traced:true,mailed:false});
 // Sent once the answer has gone (after): the person never waits for it.
 assert.match(read('app/api/v1/[...path]/route.ts'),/alert:e=>after\(async\(\)=>\{await alertListRefused\(e,/);
});
test('the screen: the exact words, only when the list could not be saved and nothing can be contacted; never « Aucune entreprise » with them',()=>{
 const ui=read('src/ui/v2/today/TodayV2.tsx');
 assert.ok(ui.includes("preparing:'Nous préparons votre liste, revenez dans quelques minutes.'"));
 assert.match(ui,/const preparing=notSaved&&!!model&&model\.counts\.contact===0;/);
 assert.match(ui,/\{preparing&&<div className="pos-banner" role="status" data-testid="today-preparing"><p>\{t\.preparing\}<\/p><\/div>\}/);
 assert.match(ui,/\{model&&!preparing&&<p className="pos-visually-hidden" role="status">\{todaySummary\(/);
 assert.match(ui,/refused=Number\(f\?\.refused\?\?0\)>0;/);assert.match(ui,/catch\{refused=true/);
});
