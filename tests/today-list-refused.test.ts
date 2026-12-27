// Owner request (27 Dec. 2026): « une fiche refusée par la base ne bloque jamais les autres. Si rien ne peut s'enregistrer, le
// client voit « Nous préparons votre liste, revenez dans quelques minutes. », jamais un écran vide, et je suis alerté. »
// The real database is checked by tests/next-best-action-db.mjs (ONE REFUSED ROW).
import test from 'node:test';
import assert from 'node:assert/strict';
import {readFileSync} from 'node:fs';
import {computeProject,handleNextBestActions,saveEach,SAVE_MS,type ListAlert} from '../src/nba/api.ts';
import {alertListRefused,listAlertMail,opsAddress,LIST_ALERT_KIND} from '../src/server/ops-alert.ts';
import {EDITOR} from '../src/domain/legal.ts';
import {NBA_DEFAULT_CONFIG} from '../src/nba/engine.ts';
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
  assert.deepEqual([t.created,t.refused,t.codes],[99,1,['23514']]);assert.ok(!b.saved.includes(`p${at}`));assert.ok(b.calls()<=16,`${b.calls()} calls`);assert.deepEqual(t.unsaved.map(i=>i.prospect_id),[`p${at}`])}
 const several=base();const t=await saveEach(several.db,P,rows(250,[3,120,240]));assert.deepEqual([t.created,t.refused],[247,3]);
 const clean=base();assert.deepEqual(await saveEach(clean.db,P,rows(250)),{created:250,unchanged:0,superseded:0,kept_approved:0,refused:0,untried:0,codes:[],unsaved:[]});assert.equal(clean.calls(),3);
});
test('many refused rows, together or spread out: every healthy one is saved all the same',async()=>{
 for(const bad of [[0,1,2,3,4,5],Array.from({length:31},(_,i)=>i),Array.from({length:10},(_,i)=>i*50+7),Array.from({length:250},(_,i)=>i*2)]){
  const b=base();const t=await saveEach(b.db,P,rows(500,bad));assert.deepEqual([t.created,t.refused,t.untried],[500-bad.length,bad.length,0]);assert.equal(new Set(b.saved).size,500-bad.length);
 }
});
test('everything refused: all counted, never longer than the time given, the largest slices first; a missing right or a cut connection is said at once',async()=>{
 const all=base();const t=await saveEach(all.db,P,rows(500,Array.from({length:500},(_,i)=>i)));
 assert.deepEqual([t.refused,t.created,t.untried],[500,0,0]);assert.ok(all.calls()<=655,`${all.calls()} calls`);
 assert.ok(SAVE_MS<=25_000,'the route has 60 seconds');let ms=0;const slow=base();const late=await saveEach(slow.db,P,rows(500,[3]),()=>{ms+=2200;return ms});
 assert.equal(late.created,480,'the four healthy slices first, then four fifths of the fifth');assert.equal(late.created+late.refused+late.untried,500);assert.equal(late.unsaved.length,late.refused+late.untried);
 for(const code of ['42501','57014','PGRST301','']){const b=base(code);await assert.rejects(()=>saveEach(b.db,P,rows(9,[4])),/DATABASE_REQUEST_FAILED/);assert.equal(b.calls(),1,`${code||'no code'}: not cut`)}
});

// A member's project with two companies, read by the route; `save` and `prospects` decide what the database answers.
const COMPANY=(n:number)=>({id:`00000000-0000-4000-8000-00000000010${n}`,project_id:P,name:`Société ${n}`,status:'NEW',evidence:[]});
function member(o:{save:(items:unknown[])=>{data:unknown;error:unknown};refresh?:unknown;prospects?:unknown;listed?:unknown[];last?:string}){
 const answer:Record<string,unknown>={projects:{id:P,offer:'',icps:[],organization_id:O},prospects:o.listed??[COMPANY(1),COMPANY(2)],watch_profiles:null,nba_actions:o.last?[{computed_at:o.last,config_version:NBA_DEFAULT_CONFIG.version}]:[]};
 const from=(table:string)=>{const data=table in answer?answer[table]:[];const error=table==='prospects'&&o.prospects?o.prospects:null;
  const q:unknown=new Proxy({},{get:(_,k)=>k==='then'?(ok:(v:unknown)=>unknown)=>ok({data:error?null:data,error}):()=>q});return q};
 return {from,rpc:async(fn:string,a:{p_items?:unknown[]})=>fn==='save_nba_actions'?o.save(a.p_items!):fn==='refresh_nba_states'?{data:{},error:o.refresh??null}:{data:{},error:null}} as never;
}
const json=(v:unknown,s=200)=>Response.json(v,{status:s});
async function open(db:never,sub='ensure-fresh',reason='data_changed'){
 const alerts:ListAlert[]=[];
 const r=await handleNextBestActions(new Request('http://x',{method:'POST'}),['projects',P,'next-best-actions',sub],sub==='compute'?{}:{reason},db,json,{enabled:true,now:()=>new Date('2026-12-27T08:00:00Z'),requireEntitlement:async()=>{},alert:e=>alerts.push(e)});
 return {status:r!.status,body:await r!.json() as Record<string,unknown>,alerts};
}
test('the route answers how many were refused, and tells the owner; a clean list tells nobody',async()=>{
 const refused={data:null,error:{code:'23514',message:'x'}};
 for(const sub of ['ensure-fresh','compute']){
  const none=await open(member({save:()=>refused}),sub);assert.ok(none.status<300);assert.equal(none.body.refused,2);assert.equal(none.body.preparing,true);
  assert.deepEqual(none.alerts,[{project_id:P,refused:2,saved:0,codes:['23514']}]);
  const one=await open(member({save:i=>i.length>1||JSON.stringify(i).includes(COMPANY(2).id)?refused:{data:{created:1},error:null}}),sub);
  assert.deepEqual([one.body.created,one.body.refused,one.body.preparing],[1,1,false],'the company refused was not one to contact');assert.deepEqual(one.alerts,[{project_id:P,refused:1,saved:1,codes:['23514']}]);
  const fine=await open(member({save:i=>({data:{created:i.length},error:null})}),sub);assert.deepEqual([fine.body.created,fine.body.refused,fine.body.preparing,fine.alerts.length],[2,0,false,0]);
  const broken=await open(member({save:()=>refused,prospects:{message:'down'}}),sub);assert.equal(broken.status,400);assert.deepEqual(broken.alerts.map(a=>a.codes),[['COMPUTATION_FAILED']]);
  // Someone who is not a member is refused before anything: no alert.
  const other=await open(member({save:()=>refused,refresh:{code:'42501',message:'Forbidden'}}),sub);assert.equal(other.status,400);assert.equal(other.alerts.length,0);
  const slow=await open(member({save:()=>refused,refresh:{code:'57014',message:'timeout'}}),sub);assert.equal(slow.status,400);assert.equal(slow.alerts.length,1,'the database did not answer: told');
 }
});

test('a company the list could not keep: computed again at the next opening, not six hours later',async()=>{
 const last='2026-12-27T07:30:00Z',save=(i:unknown[])=>({data:{created:i.length},error:null}),row=(n:number,kept:boolean)=>({...COMPANY(n),nba_actions:kept?[{id:'x'}]:[]});
 const whole=await open(member({save,last,listed:[row(1,true),row(2,true)]}),'ensure-fresh','open');assert.deepEqual([whole.body.recomputed,whole.body.reason],[false,'FRESH']);
 const hole=await open(member({save,last,listed:[row(1,true),row(2,false)]}),'ensure-fresh','open');assert.equal(hole.body.recomputed,true);assert.equal(hole.body.created,2);
});
test('a company whose data cannot be computed never blocks the others, and is told',async()=>{
 const broken={...COMPANY(2),get evidence():never{throw Error('x')}};
 const r=computeProject({project:{offer:'',icps:[]},prospects:[COMPANY(1),broken],signals:[],content:[],profile:null,tradeEvents:null,profileZone:null,addressFlags:null} as never,new Date('2026-12-27T08:00:00Z'));
 assert.deepEqual([r.items.length,r.unread],[1,1]);
});

let start=0;
function owner(){
 const clock=start+=1e9;const hits=new Map<string,number>(),events:Record<string,unknown>[]=[],mails:{to:string;subject:string;text:string}[]=[],logs:Record<string,unknown>[]=[];
 const admin={rpc:async(_:string,a:{p_key:string;p_limit:number})=>{const n=(hits.get(a.p_key)??0)+1;hits.set(a.p_key,n);return {data:{allowed:n<=a.p_limit,retry_after:9},error:null}},
  from:(t:string)=>t==='events'?{insert:async(e:Record<string,unknown>)=>{events.push(e);return {error:null}}}:{select:()=>({eq:()=>({maybeSingle:async()=>({data:{organization_id:O}})})})}};
 return {events,mails,logs,deps:{admin:()=>admin as never,env:{},now:()=>clock,log:(l:Record<string,unknown>)=>{logs.push(l)},transport:async()=>({name:'t',close:async()=>{},send:async(m:never)=>{mails.push(m);return {kind:'SENT' as const,providerMessageId:null}}})}};
}
test('the alert: a line in the journal, an e-mail to the owner\'s own address, once an hour — and nothing about anyone',async()=>{
 const o=owner(),e:ListAlert={project_id:P,refused:2,saved:0,codes:['23514']};
 assert.deepEqual(await alertListRefused(e,o.deps),{traced:true,mailed:true});
 assert.deepEqual(o.events,[{organization_id:O,prospect_id:null,actor_id:null,kind:LIST_ALERT_KIND,payload:{schema:1,refused:2,saved:0,codes:['23514']}}]);
 assert.equal(o.mails[0]!.to,EDITOR.legalEmail);assert.match(o.mails[0]!.text,/n’a pas pu être enregistrée/);
 assert.deepEqual(await alertListRefused(e,o.deps),{traced:false,mailed:false},'the same project, the same hour');
 assert.deepEqual(await alertListRefused({...e,project_id:O},o.deps),{traced:true,mailed:false},'another project: traced, one e-mail an hour');
 assert.equal(o.mails.length,1);
 assert.deepEqual(await alertListRefused({...e,project_id:'part',saved:9},o.deps),{traced:true,mailed:true},'a few refused rows never hide a list that could not be saved, nor the reverse');
 assert.equal(opsAddress({OPS_ALERT_EMAIL:'alerte@example.fr'}),'alerte@example.fr');assert.equal(opsAddress({OPS_ALERT_EMAIL:'pas une adresse'}),EDITOR.legalEmail);
 assert.match(listAlertMail({...e,refused:1,saved:15}).text,/^Bonjour,\n\n1 fiche n’a pas pu être enregistrée dans une liste « Aujourd’hui »\. Les 15 autres sont enregistrées\./);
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
 assert.match(ui,/const preparing=notSaved&&!!model&&model\.counts\.contact===0&&hasTarget!==false;/);
 assert.match(ui,/\{preparing&&<div className="pos-banner" role="status" data-testid="today-preparing"><p>\{t\.preparing\}<\/p><\/div>\}/);
 assert.match(ui,/\{model&&!preparing&&<p className="pos-visually-hidden" role="status">\{todaySummary\(/);
 assert.match(ui,/refused=f\?\.preparing===true;/);assert.match(ui,/catch\{refused=true/);assert.match(ui,/setNotSaved\(f\?\.preparing===true\)/);assert.match(ui,/catch\{setRecomputeError\(true\);setNotSaved\(true\)\}/);
});
