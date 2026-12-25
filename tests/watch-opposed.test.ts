// Owner request (25 Dec. 2026): « une entreprise opposée n'apparaît plus dans aucune […] livraison. L'opposition est
// revérifiée à l'affichage et avant chaque envoi, pas seulement à l'ajout. » — the self-service watch, step by step.
import test from 'node:test';
import assert from 'node:assert/strict';
import {readFileSync} from 'node:fs';
import {runWatchPrepare} from '../src/watch/run.ts';
import {handleWatch,type WatchApiDeps} from '../src/watch/api.ts';
import type {RegisterFacts} from '../src/server/opposition.ts';
const OPP='111111111',OK='222222222',LATE='333333333';const ID='11111111-1111-4111-8111-111111111111';
const read=(p:string)=>readFileSync(new URL('../'+p,import.meta.url),'utf8');
const json=(v:unknown,status=200)=>Response.json(v,{status});
const facts=async():Promise<RegisterFacts>=>new Map([[OPP,{reason:'OPPOSED',fetched_at:'2026-12-25T05:00:00Z'}],[OK,{reason:null,fetched_at:'2026-12-25T05:00:00Z'}]]);
const check=(unknown:string[]=[])=>async(s:string[])=>({refused:new Set(s.filter(x=>x===OPP)),unknown:new Set(s.filter(x=>unknown.includes(x)))});
const item=(siren:string,name:string)=>({siren,event_id:1,kind:'VENTE_FONDS',event_on:'2026-12-18',source_url:'https://www.bodacc.fr/x',name,naf:'56.10A',department:'69',commune:'Lyon',why:'Un repreneur revoit souvent ses contrats.',note:null});
const ITEMS=[item(OPP,'OPPOSEE SAS'),item(OK,'CONTACTABLE SAS')];

test('Monday — a company refused or not read again never enters the list; the others leave',async()=>{
 const sent:any[]=[];
 const rpc=async(n:string,a:any)=>n==='watches_to_deliver'?[{id:'w',owner_user_id:'u',scope:'REGIONS',regions:['84'],trade_key:'securite-incendie'}]
  :n==='watch_candidates'?[OPP,OK,LATE].map(s=>({...item(s,s),activity:null,address_flag:null})):n==='prepare_watch_delivery'?(sent.push(a.p_items.map((i:any)=>i.siren)),{outcome:'prepared',id:'d',count:a.p_items.length}):null;
 const run=(c:any)=>runWatchPrepare({rpc,week:'2026-12-28',direct:false,check:c,notifyAdmin:async()=>true,siteUrl:'https://prospectos.fr'});
 const r=await run(check([LATE]));assert.deepEqual(sent,[[OK]]);assert.deepEqual([r.prepared,r.refused,r.unchecked],[1,1,1]);
 const down=await run(async()=>{throw Error('register down')});assert.deepEqual([down.prepared,down.failed,sent.length],[0,1,1],'no list without the check: the administrator is told');
 const cron=read('app/api/cron/watch/[step]/route.ts');assert.match(cron,/runWatchPrepare\(\{rpc,week,check,/);assert.match(cron,/refresh:refreshNow\(\(\)=>admin,\(\)=>deadline\)/);
});

const deps=(o:Partial<WatchApiDeps>,mails:any[]=[]):WatchApiDeps=>({user:{id:'u',email:null},checkout:async()=>({status:200,body:{}}),annual:async()=>({status:200,body:{}}),availability:()=>({month:false,year:false}),
 coverage:async()=>({regions:[],france:false}) as never,notifyCustomer:async v=>{mails.push(v)},registerFacts:facts,check:check(),...o});
function db(items:unknown[]){
 const calls:string[]=[];
 const rows:Record<string,unknown[]>={memberships:[{organization_id:'o',role:'member'}],watch_subscriptions:[{id:'w',owner_user_id:'u',scope:'REGIONS',regions:['84'],status:'ACTIVE'}],watch_profiles:[],
  watch_deliveries:[{id:ID,week_start:'2026-12-21',item_count:items.length,sent_at:'2026-12-21',items,subscription_id:'w'}]};
 return {calls,from:(t:string)=>{const q:any={then:(ok:any)=>Promise.resolve({data:rows[t],error:null}).then(ok),maybeSingle:async()=>({data:rows[t]![0],error:null})};for(const m of ['select','eq','in','order','limit'])q[m]=()=>q;return q},
  rpc:async(n:string)=>{calls.push(n);return {data:n==='admin_watch_deliveries'?[{id:ID,count:items.length,items}]:{id:ID,owner_user_id:'u',week_start:'2026-12-21',count:items.length,subscription_id:'w'},error:null}}} as any;
}
const call=(path:string[],d:WatchApiDeps,client:any,method='GET',q='')=>handleWatch(new Request(`https://x/api/v1/${path.join('/')}${q}`,{method}),path,client,json,d) as Promise<Response>;

test('« Votre veille » — a list already sent no longer names it: screen, count, CSV and PDF',async()=>{
 const client=db(ITEMS);
 const home=await (await call(['watch'],deps({}),client)).json();assert.equal(home.deliveries[0].item_count,1);assert.equal('items' in home.deliveries[0],false);
 const list=await (await call(['watch','deliveries',ID],deps({}),client)).json();assert.deepEqual(list.items.map((i:any)=>i.name),['CONTACTABLE SAS']);
 const csv=await (await call(['watch','deliveries',ID],deps({}),client,'GET','?format=csv')).text();assert.ok(csv.includes('CONTACTABLE SAS')&&!csv.includes('OPPOSEE'));
 const pdf=Buffer.from(await (await call(['watch','deliveries',ID],deps({}),client,'GET','?format=pdf')).arrayBuffer()).toString('latin1');assert.ok(pdf.includes('CONTACTABLE SAS')&&!pdf.includes('OPPOSEE'));
 await assert.rejects(call(['watch','deliveries',ID],deps({registerFacts:async()=>{throw Error('DATABASE_REQUEST_FAILED')}}),client),/DATABASE_REQUEST_FAILED/,'never a list that could name it');
 const admin=await (await call(['watch','admin','deliveries'],deps({}),client)).json();assert.deepEqual([admin.deliveries[0].count,admin.deliveries[0].items.length],[1,1]);
});

test('« Valider l’envoi » — checked just before: the e-mail counts the companies really delivered; no answer, no sending',async()=>{
 const path=['watch','admin','deliveries',ID,'validate'];const mails:any[]=[];
 const client=db(ITEMS);assert.equal((await call(path,deps({},mails),client,'POST')).status,200);assert.equal(mails[0].count,1);assert.deepEqual(client.calls,['admin_validate_watch_delivery']);
 const late=db(ITEMS),r=await call(path,deps({check:check([OK])},mails),late,'POST');assert.deepEqual([r.status,(await r.json()).code,late.calls.length,mails.length],[503,'DELIVERY_NOT_CHECKED',0,1]);
 const none=db([ITEMS[0]]),e=await call(path,deps({},mails),none,'POST');assert.deepEqual([e.status,(await e.json()).code,none.calls.length,mails.length],[409,'DELIVERY_REFUSED_COMPANIES',0,1]);
 assert.match(read('app/api/v1/[...path]/route.ts'),/registerFacts:readRegisterFacts,check:sirens=>checkBeforeSending\(sirens,\{read:readRegisterFacts,refresh:refreshRegister,/);
});
