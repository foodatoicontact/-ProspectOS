// Owner decision (28 Dec. 2026): « Tant que la veille est payée, « Aujourd'hui », les fiches et le suivi restent ouverts pour sa zone et son
// métier. Pas les quotas des offres Solo, Pro ou Équipe. » The database applies the same rule (tests/watch-daily-access-db.mjs).
import test from 'node:test';
import assert from 'node:assert/strict';
import {readFileSync} from 'node:fs';
import {dailyWork,requireBusinessAccess} from '../src/server/watch-access.ts';
import {BUSINESS_RESOURCES} from '../src/server/read-only.ts';
import {readWatch,watchPaid} from '../src/ui/v2/watch/state.ts';
import {localizeApiErrorMessage} from '../src/i18n/errors.ts';
import {paywallReasonForCode} from '../src/domain/paywall.ts';
const read=(p:string)=>readFileSync(new URL('../'+p,import.meta.url),'utf8');
const route=read('app/api/v1/[...path]/route.ts');
const P='00000000-0000-4000-8000-0000000000a1';

const DAILY:[string,string[]][]=[
 ['POST',['projects',P,'next-best-actions','compute']],['POST',['projects',P,'next-best-actions','ensure-fresh']],['PATCH',['next-best-actions',P]],['POST',['next-best-actions',P,'done']],
 ['PATCH',['prospects',P]],['POST',['prospects',P,'observations',P,'confirm']],['POST',['evidence']],['POST',['channels']],['POST',['outreach']],['PATCH',['outreach',P]],
 ['POST',['signals',P,'review']],['POST',['signals',P,'confirm-notice']],['POST',['signals',P,'revoke-notice']]];
const PLAN:[string,string[]][]=[
 ['POST',['projects']],['PATCH',['projects',P]],['DELETE',['projects',P]],['PUT',['projects',P,'watch-profile']],['POST',['projects',P,'discovery']],['POST',['projects',P,'signal-scan']],['PATCH',['icps',P]],
 ['POST',['prospects']],['DELETE',['prospects',P]],['POST',['prospects',P,'analyze']],['POST',['prospects',P,'public-records']],['POST',['prospects',P,'monitor']],['POST',['analyze-company']],
 ['POST',['discovery-runs',P]],['POST',['discovery-results',P]],['POST',['candidates',P]],['POST',['signals',P,'mission']],['POST',['signals',P]],['POST',['signal-discovery-runs']],['POST',['signal-discovery-candidates',P]],
 ['POST',['public-content',P]],['PUT',['outreach-style']],['POST',['icp-imports']],['POST',['a-new-action']],['POST',[]]];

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
 assert.equal(route.split('byWatch').length-1,3,'the gate, the daily list, the message');
 assert.match(route,/if\(resource==='outreach'&&request\.method==='POST'\)\{\n if\(!byWatch\)await requireActiveEntitlement\(db,user\.id\);/);
 assert.doesNotMatch(read('src/server/entitlement.ts'),/watch/i,'the plan rule itself is untouched');
});

test('the screens: open only while paid; an unpaid watch is said, an ended one is not « mine »',async()=>{
 const now=Date.parse('2027-01-10T00:00:00Z');
 assert.equal(watchPaid({status:'ACTIVE'},now),true);assert.equal(watchPaid({status:'ACTIVE',cancel_at_period_end:true,current_period_end:'2027-01-20T00:00:00Z'},now),true);
 for(const w of [{status:'ACTIVE',cancel_at_period_end:true,current_period_end:'2027-01-09T00:00:00Z'},{status:'PAST_DUE'},{status:'PENDING'},{status:'CANCELED'},null,undefined])assert.equal(watchPaid(w,now),false,JSON.stringify(w));
 const api=(watch:unknown,projects:unknown[]=[{id:P}])=>async(p:string)=>p==='watch'?{watch,offers:{month:{}}}:projects;
 assert.deepEqual(await readWatch(api({status:'ACTIVE'}),true),{state:'mine',open:true,noProject:false});
 assert.deepEqual(await readWatch(api({status:'ACTIVE'},[]),true),{state:'mine',open:true,noProject:true});
 assert.deepEqual(await readWatch(api({status:'PAST_DUE'},[]),true),{state:'mine',open:false,noProject:false});
 assert.deepEqual(await readWatch(api({status:'CANCELED'})),{state:'online',open:false,noProject:false});
 assert.deepEqual(await readWatch(api({status:'ACTIVE',cancel_at_period_end:true,current_period_end:'2020-01-01T00:00:00Z'})),{state:'online',open:false,noProject:false});
 assert.deepEqual(await readWatch(async()=>{throw Error('x')}),{state:'none',open:false,noProject:false});
 const ui=read('src/ui/v2/shell/TrialEnded.tsx');
 assert.match(ui,/if\(!read\)return null;/,'nothing is said before knowing');
});
