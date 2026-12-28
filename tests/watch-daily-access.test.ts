// Owner decision (28 Dec. 2026): « Tant que la veille est payée, « Aujourd'hui », les fiches et le suivi restent ouverts pour sa zone et son
// métier. Pas les quotas des offres Solo, Pro ou Équipe. » The database applies the same rule (tests/watch-daily-access-db.mjs).
import test from 'node:test';
import assert from 'node:assert/strict';
import {readFileSync} from 'node:fs';
import {createElement} from 'react';
import {renderToStaticMarkup} from 'react-dom/server';
import './helpers/tsx.ts';
import {dailyWork,requireBusinessAccess} from '../src/server/watch-access.ts';
import {BUSINESS_RESOURCES} from '../src/server/read-only.ts';
import {readWatch} from '../src/ui/v2/watch/state.ts';
import {handleWatch} from '../src/watch/api.ts';
import {localizeApiErrorMessage} from '../src/i18n/errors.ts';
import {paywallReasonForCode} from '../src/domain/paywall.ts';
const read=(p:string)=>readFileSync(new URL('../'+p,import.meta.url),'utf8');
const route=read('app/api/v1/[...path]/route.ts');
const P='00000000-0000-4000-8000-0000000000a1';

// The routes as they exist: src/nba/api.ts, src/signals/api.ts, src/notices/api.ts, src/outreach/api.ts, src/discovery/api.ts, route.ts.
const DAILY:[string,string[]][]=[
 ['POST',['projects',P,'next-best-actions','compute']],['POST',['projects',P,'next-best-actions','ensure-fresh']],['POST',['next-best-actions',P,'decision']],['POST',['next-best-actions',P,'outcome']],
 ['PATCH',['prospects',P]],['POST',['prospects',P,'observations',P,'confirm']],['POST',['prospects',P,'signals']],['POST',['prospects',P,'public-content']],['POST',['public-content',P,'review']],
 ['POST',['evidence']],['POST',['channels']],['POST',['outreach']],['PATCH',['outreach',P]],
 ['POST',['signals',P,'review']],['POST',['signals',P,'confirm-notice']],['POST',['signals',P,'revoke-notice']]];
const PLAN:[string,string[]][]=[
 ['POST',['projects']],['PATCH',['projects',P]],['DELETE',['projects',P]],['PUT',['projects',P,'watch-profile']],['POST',['projects',P,'intent-profile']],['POST',['projects',P,'discovery']],['PATCH',['icps',P]],
 ['POST',['prospects']],['DELETE',['prospects',P]],['POST',['prospects',P,'analyze']],['POST',['prospects',P,'registry']],['POST',['prospects',P,'signal-scan']],['POST',['prospects',P,'monitor']],['POST',['analyze-company']],
 ['POST',['discovery-runs',P]],['POST',['discovery-results',P]],['POST',['candidates',P]],['POST',['signals',P]],['POST',['signal-discovery-runs']],['POST',['signal-discovery-candidates',P]],
 ['PUT',['outreach-style']],['POST',['icp-imports']],['POST',['a-new-action']],['POST',[]]];

test('the daily work is a closed list; every search, analysis, monitoring and target stays in the plans',()=>{
 for(const [m,p] of DAILY)assert.equal(dailyWork(m,p),true,`${m} ${p.join('/')}`);
 for(const [m,p] of PLAN)assert.equal(dailyWork(m,p),false,`${m} ${p.join('/')}`);
 for(const r of BUSINESS_RESOURCES)assert.ok([...DAILY,...PLAN].some(([,p])=>p[0]===r),`${r} is decided here`);
});

const entitlement=(over:boolean)=>({plan:'BETA',status:'ACTIVE',expires_at:new Date(Date.now()+(over?-1:1)*86_400_000).toISOString()});
const db=(over:boolean,watch:{data?:unknown;error?:unknown}={data:false})=>{const asked:string[]=[];
 const client:any={asked,rpc:(fn:string)=>{asked.push(fn);const answer=fn==='watch_access_open'?{data:watch.data??null,error:watch.error??null}:{data:entitlement(over),error:null};
  const p:any=Promise.resolve(answer);p.maybeSingle=p.single=()=>Promise.resolve(answer);return p}};
 const row:any={select:()=>row,eq:()=>row,maybeSingle:async()=>({data:entitlement(over),error:null}),single:async()=>({data:entitlement(over),error:null})};client.from=()=>row;return client};
test('trial or plan: nothing changes and the watch is not even read',async()=>{
 const c=db(false);assert.equal(await requireBusinessAccess(c,'u','POST',['projects']),false);assert.ok(!c.asked.includes('watch_access_open'));
});
test('trial over: refused as before without a paid watch, or when it cannot be read',async()=>{
 for(const w of [{data:false},{data:null},{data:null,error:{message:'function does not exist'}},{data:true,error:{message:'timeout'}}])
  await assert.rejects(requireBusinessAccess(db(true,w),'u','PATCH',['prospects',P]),/^Error: BETA_ACCESS_EXPIRED$/,JSON.stringify(w));
});
test('trial over, watch paid: the daily work opens, the rest is refused in plain words',async()=>{
 for(const [m,p] of DAILY)assert.equal(await requireBusinessAccess(db(true,{data:true}),'u',m,p),true);
 for(const [m,p] of PLAN)await assert.rejects(requireBusinessAccess(db(true,{data:true}),'u',m,p),/^Error: WATCH_PLAN_ONLY$/);
 const text='Votre veille ne comprend pas cette action. Elle fait partie des offres Solo, Pro et Équipe.';
 assert.ok(route.includes(`WATCH_PLAN_ONLY:['${text}',402]`));
 assert.equal(localizeApiErrorMessage(text,'WATCH_PLAN_ONLY','fr'),text);assert.match(localizeApiErrorMessage(text,'WATCH_PLAN_ONLY','en'),/^Your watch does not include this action\./);
 assert.equal(paywallReasonForCode('WATCH_PLAN_ONLY'),null,'never « votre accès est terminé »');
});
test('wired: only the list and the message skip the second plan check; everything that uses a unit keeps it',()=>{
 assert.equal(route.split('byWatch').length-1,4,'the gate, the daily list, the public text of a record, the message');
 const code=['src/nba/api.ts','src/signals/api.ts','src/notices/api.ts','src/outreach/api.ts','src/discovery/api.ts','src/onboarding/api.ts'].map(read).join('')+route;
 for(const [,p] of [...DAILY,...PLAN])for(const word of p)if(word!==P&&word!=='a-new-action')assert.ok(new RegExp(`['/\\]]${word}\\b`).test(code)||BUSINESS_RESOURCES.has(word),`« ${word} » is a route that exists`);
 assert.match(route,/if\(resource==='outreach'&&request\.method==='POST'\)\{\n if\(!byWatch\)await requireActiveEntitlement\(db,user\.id\);/);
 assert.doesNotMatch(read('src/server/entitlement.ts'),/watch/i,'the plan rule itself is untouched');
});

test('GET watch asks the database whether the application stays open; before migration 102: no; not read: an error',async()=>{
 const ask=async(rpc:unknown)=>{const rows=(d:unknown)=>{const q:any={select:()=>q,eq:()=>q,in:()=>q,order:()=>q,limit:()=>q,maybeSingle:async()=>({data:null,error:null}),then:(f:any,g:any)=>Promise.resolve({data:d,error:null}).then(f,g)};return q};
  const c:any={from:(t:string)=>rows(t==='memberships'?[{organization_id:P,role:'owner'}]:[]),rpc:async()=>rpc};
  return handleWatch(new Request('https://x/api/v1/watch'),['watch'],c,(v,s=200)=>Response.json(v,{status:s}),{user:{id:P,email:null},availability:()=>({month:true,year:true}),coverage:async()=>({regions:['11'],france:false})} as any).then(async r=>(await r!.json()).access_open)};
 assert.equal(await ask({data:true,error:null}),true);assert.equal(await ask({data:false,error:null}),false);assert.equal(await ask({data:null,error:null}),false);
 for(const code of ['PGRST202','42883'])assert.equal(await ask({data:null,error:{code}}),false);
 await assert.rejects(ask({data:null,error:{code:'57014'}}),/DATABASE_REQUEST_FAILED/);
});

const NOT={unpaid:false,noProject:false,failed:false};
test('what the screen knows: the database\u2019s answer, an unpaid watch, no project; a failed reading is tried again, never « no watch »',async()=>{
 const api=(watch:unknown,access_open:boolean,projects:unknown[]=[{id:P}])=>async(p:string)=>p==='watch'?{watch,access_open,offers:{month:{}}}:projects;
 assert.deepEqual(await readWatch(api({status:'ACTIVE'},true),true),{state:'mine',open:true,...NOT});
 assert.deepEqual(await readWatch(api({status:'ACTIVE'},true,[]),true),{state:'mine',open:true,...NOT,noProject:true});
 assert.deepEqual(await readWatch(api({status:'PAST_DUE'},false,[]),true),{state:'mine',open:false,...NOT,unpaid:true});
 assert.deepEqual(await readWatch(api({status:'ACTIVE'},false)),{state:'mine',open:false,...NOT},'its scheduled end has passed');
 assert.deepEqual(await readWatch(api({status:'CANCELED'},false)),{state:'online',open:false,...NOT});
 assert.deepEqual(await readWatch(api(null,true)),{state:'mine',open:true,...NOT},'paid by another of the person\u2019s organizations');
 let n=0;const twice=async(p:string)=>{if(++n<3)throw Error('429');return api({status:'ACTIVE'},true)(p)};
 assert.deepEqual(await readWatch(twice,true,[1,1]),{state:'mine',open:true,...NOT});
 assert.deepEqual(await readWatch(async()=>{throw Error('x')},true,[1,1]),{state:'none',open:false,...NOT,failed:true});
 let asked=0;await readWatch(async()=>{asked++;throw Error('401')},true,[1,1],()=>false);assert.equal(asked,1,'a closed screen asks nothing more');
 assert.match(read('src/ui/v2/watch/state.ts'),/return read&&!read\.failed\?read\.state:null/,'the offers never conclude « no watch » from a failure');
});

test('the screen itself, for each situation',async()=>{
 const {TrialEndedView}=await import('../src/ui/v2/shell/TrialEnded.tsx');
 const say=(read:object,o:object={})=>renderToStaticMarkup(createElement(TrialEndedView,{read:{state:'none',open:false,...NOT,...read},locale:'fr',onConsult(){},onOffers(){},onExport(){},...o} as never)).replace(/<(style|script)[^]*?<\/\1>/g,'').replace(/<[^>]+>/g,' ').replace(/&#x27;/g,"'").replace(/\s+/g,' ').trim();
 assert.equal(say({state:'mine',open:true}),'','a paying customer sees the application, nothing over it');
 const none=say({state:'mine',open:true,noProject:true});assert.match(none,/^Votre veille est active Votre essai est terminé\. Vos entreprises de la semaine sont dans « Votre veille »\. Ouvrir « Votre veille »/);
 assert.match(none,/Voir Solo et Pro Exporter mes données$/);
 const unpaid=say({state:'mine',unpaid:true});assert.match(unpaid,/^Votre essai est terminé/);assert.match(unpaid,/Votre veille est en pause : le dernier paiement n’a pas abouti\. Ouvrir « Votre veille »/);assert.doesNotMatch(unpaid,/179 €/);
 const failed=say({failed:true});assert.match(failed,/^Votre espace ne s’ouvre pas Nous n’avons pas pu lire votre abonnement\. Rien n’est perdu\. Réessayer/);assert.match(failed,/Voir Solo et Pro.*Consulter mes données Exporter mes données$/);
 assert.match(say({failed:true},{consulting:true}),/^Lecture seule\./,'consulting works without the answer');
 assert.match(say({state:'online'}),/179 € par mois par région, sans engagement\. Activer ma veille/);assert.match(say({state:'none'}),/Recevoir une démo et un devis/);
 assert.equal(say({state:'none'},{consulting:true}),'Lecture seule. Votre essai est terminé. Continuer avec la veille');
 for(const r of [{state:'mine',open:true,noProject:true},{state:'mine',unpaid:true},{failed:true},{state:'online'},{state:'none'}])
  assert.equal(renderToStaticMarkup(createElement(TrialEndedView,{read:{state:'none',open:false,...NOT,...r},locale:'fr',onConsult(){},onOffers(){},onExport(){}} as never)).match(/pos-btn--primary/g)!.length,1,'one main button');
});
