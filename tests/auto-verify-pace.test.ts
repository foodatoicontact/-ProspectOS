// Vérification automatique — order and pace (owner decision, 7 Dec. 2026, after the first real pass in production: 11 of
// 26 register reads refused in a burst, out-of-zone notices read for nothing):
//  - the zone and the event first (local checks); the register only for a notice that passed both;
//  - at most 5 register reads per second, a refused read retried with a growing wait, never a burst;
//  - « registre indisponible » NEVER verifies: the notice stays « à confirmer », the next pass tries again (guard);
//  - a second run of the pass changes nothing.
import test from 'node:test';
import {strict as assert} from 'node:assert';
import {autoVerifySignal,autoVerifyPending,createPace,READS_PER_SECOND,RETRY_WAITS_MS,PASS_BUDGET_MS,PASS_DEADLINE_MS} from '../src/autoverify/run.ts';

const SIREN='552100554';
type Row=Record<string,unknown>;
// A minimal stand-in for the Supabase client: each table answers its rows, filtered by the .eq() calls; rpc is recorded.
function fakeDb(o:{profile?:Row|null;event:Row;reviewed?:boolean;signals?:string[];verify?:(a:Row)=>Row}){
 const calls:{rpc:{fn:string;args:Row}[]}={rpc:[]};
 const reviewed=new Set<string>(o.reviewed?['s1']:[]);
 const tables:Record<string,(f:Row)=>Row[]>={
  signals:f=>(o.signals??['s1']).filter(id=>!f.id||f.id===id).map(id=>({id,prospect_id:'p1',project_id:'j1',provider:'bodacc',source_type:'legal_announcement',
   source_url:'https://www.bodacc.fr/pages/annonces-commerciales-detail/?q.id=id:A202600000001',excerpt:'Transfert du siège.',status:'PENDING_REVIEW',signal_type:'new_site',raw_metadata:{siren:SIREN}})),
  notice_reviews:f=>reviewed.has(String(f.signal_id))?[{id:'r'}]:[],
  prospects:()=>[{id:'p1',siren:SIREN,registry_excluded_at:null,project_id:'j1'}],
  watch_profiles:()=>o.profile===null?[]:[o.profile??{project_id:'j1',trade_key:'securite-incendie',targets:[{key:'restaurants',naf:['56.10']}],zone:{departments:['77'],communes:[],postal_codes:['75004']},events:['TRANSFERT','REPRISE']}],
  public_events:()=>[o.event],
  projects:()=>[{id:'j1',icps:null}],
 };
 const db={
  from(t:string){const f:Row={};const q:any={select:()=>q,eq:(k:string,v:unknown)=>{f[k]=v;return q},in:()=>q,order:()=>q,limit:()=>Promise.resolve({data:tables[t]!(f),error:null}),
   maybeSingle:()=>Promise.resolve({data:tables[t]!(f)[0]??null,error:null}),single:()=>Promise.resolve({data:tables[t]!(f)[0]??null,error:null}),
   then:(r:(v:unknown)=>unknown)=>Promise.resolve({data:tables[t]!(f),error:null}).then(r)};return q},
  rpc(fn:string,args:Row){calls.rpc.push({fn,args});
   if(fn==='auto_verify_official_notice'){const out=o.verify?o.verify(args):{ok:true};if(out.ok)reviewed.add(String(args.p_signal_id));return Promise.resolve({data:out,error:null})}
   return Promise.resolve({data:null,error:null})},
 };
 return {db:db as never,calls};
}
const register=(naf='56.10A')=>({results:[{siren:SIREN,nom_complet:'SOCIETE TEST',etat_administratif:'A',nature_juridique:'5710',activite_principale:naf,
 nombre_etablissements_ouverts:1,siege:{code_postal:'77240',commune:'77300',libelle_commune:'CESSON',departement:'77'},
 matching_etablissements:[{siret:SIREN+'00011',est_siege:true,etat_administratif:'A',activite_principale:naf,code_postal:'77240',commune:'77300',libelle_commune:'CESSON'}]}]});
const ok=()=>new Response(JSON.stringify(register()),{status:200});
const busy=()=>new Response('{}',{status:429});
const inZone={kind:'TRANSFERT_SIEGE',siren:SIREN,department:'77',commune:'Cesson',postal_code:'77240'};
// A clock the test drives: wait() advances it, nothing really sleeps.
function clock(){let t=0;const waits:number[]=[];return {waits,now:()=>t,wait:async(ms:number)=>{waits.push(ms);t+=ms}}}

test('ORDER: out of the zone or an event the profile does not list → refused locally, the register is never read',async()=>{
 let reads=0;const fetchCount=(async()=>{reads++;return ok()}) as typeof fetch;
 const out=fakeDb({event:{kind:'TRANSFERT_SIEGE',siren:SIREN,department:'75',commune:'Paris',postal_code:'75008'}});
 assert.deepEqual(await autoVerifySignal(out.db,'s1',{fetch:fetchCount}),{signal_id:'s1',ok:false,reason:'OUT_OF_ZONE'});
 const notListed=fakeDb({event:{kind:'FUSION',siren:SIREN,department:'77',commune:'Cesson',postal_code:'77240'}});
 assert.deepEqual(await autoVerifySignal(notListed.db,'s1',{fetch:fetchCount}),{signal_id:'s1',ok:false,reason:'EVENT_NOT_ELIGIBLE'});
 const unknown=fakeDb({event:{kind:'RADIATION',siren:SIREN,department:'77',commune:'Cesson',postal_code:'77240'}});
 assert.deepEqual(await autoVerifySignal(unknown.db,'s1',{fetch:fetchCount}),{signal_id:'s1',ok:false,reason:'EVENT_NOT_MATCHED'});
 assert.equal(reads,0,'no register read for a notice the local checks refuse');
 for(const x of [out,notListed,unknown])assert.equal(x.calls.rpc.length,0);
 // Paris by arrondissement: the 4th is in this profile's zone → the register is read.
 const paris=fakeDb({event:{kind:'TRANSFERT_SIEGE',siren:SIREN,department:'75',commune:'Paris 4e Arrondissement',postal_code:'75004'}});
 assert.equal((await autoVerifySignal(paris.db,'s1',{fetch:fetchCount})).ok,true);assert.equal(reads,1);
});

test('« REGISTRE INDISPONIBLE » NEVER VERIFIES: retried with a growing wait, then left « à confirmer » for the next pass (guard)',async()=>{
 const c=clock();const pace=createPace(c);let reads=0;
 const down=(async()=>{reads++;return busy()}) as typeof fetch;
 const x=fakeDb({event:inZone});
 const r=await autoVerifySignal(x.db,'s1',{fetch:down,pace});
 assert.deepEqual(r,{signal_id:'s1',ok:false,reason:'REGISTER_UNAVAILABLE'});
 assert.equal(reads,1+RETRY_WAITS_MS.length,'first read + one per wait');
 assert.deepEqual(c.waits.filter(w=>w>=1000),[...RETRY_WAITS_MS],'a growing wait between attempts');
 assert.equal(x.calls.rpc.some(k=>k.fn==='auto_verify_official_notice'),false,'the database is never asked to verify');
 assert.equal(x.calls.rpc.some(k=>k.fn==='upsert_company_cache'),false,'nothing is written to the cache either');
 assert.equal(pace.sent,4);assert.equal(pace.refused,4);
 // The next pass, register back: the same notice is verified.
 const back=await autoVerifySignal(x.db,'s1',{fetch:ok as unknown as typeof fetch,pace:createPace(clock())});
 assert.equal(back.ok,true);
 // A refusal then an answer within the same pass: one retry, verified.
 let n=0;const flaky=(async()=>++n===1?busy():ok()) as typeof fetch;
 assert.equal((await autoVerifySignal(fakeDb({event:inZone}).db,'s1',{fetch:flaky,pace:createPace(clock())})).ok,true);
});

test('PACE: never more than 5 register reads per second over a whole pass, never a burst',async()=>{
 const c=clock();const pace=createPace(c);const at:number[]=[];
 const timed=(async()=>{at.push(c.now());return ok()}) as typeof fetch;
 const ids=Array.from({length:26},(_,i)=>`s${i}`);
 const x=fakeDb({event:inZone,signals:ids,verify:()=>({ok:false,reason:'UNKNOWN_STATUS'})});
 const r=await autoVerifyPending(x.db,{fetch:timed,pace,clock:c.now});
 assert.equal(r.checked,26);assert.equal(r.register_reads,26);assert.equal(r.register_refused,0);
 assert.equal(READS_PER_SECOND,5);
 for(let i=0;i<at.length;i++){const inWindow=at.filter(t=>t>=at[i]!&&t<at[i]!+1000).length;assert.ok(inWindow<=5,`at most 5 reads in any second (${inWindow})`)}
 for(let i=1;i<at.length;i++)assert.ok(at[i]!-at[i-1]!>=200,'at least 200 ms between two reads');
});

test('PASS: a second run changes nothing; the pass stops before the time limit and leaves the rest for the next one',async()=>{
 const x=fakeDb({event:inZone,signals:['s1']});
 const first=await autoVerifyPending(x.db,{fetch:ok as unknown as typeof fetch,pace:createPace(clock())});
 assert.equal(first.verified,1);
 const again=await autoVerifyPending(x.db,{fetch:ok as unknown as typeof fetch,pace:createPace(clock())});
 assert.equal(again.verified,0);assert.deepEqual(again.reasons,{ALREADY_REVIEWED:1});assert.equal(again.register_reads,0,'an already verified notice costs no read');
 // Time budget: with a register that refuses everything (≈ 7 s per notice), the pass stops before PASS_BUDGET_MS.
 const c=clock();const ids=Array.from({length:20},(_,i)=>`s${i}`);
 const slow=await autoVerifyPending(fakeDb({event:inZone,signals:ids}).db,{fetch:busy as unknown as typeof fetch,pace:createPace({...c,deadline:PASS_DEADLINE_MS}),clock:c.now});
 assert.equal(slow.stopped_early,true);assert.ok(slow.checked<20);assert.equal(slow.verified,0);
 assert.ok(c.now()<=PASS_DEADLINE_MS,'no attempt started after the deadline: the pass ends within the function limit (60 s)');
 assert.ok(PASS_BUDGET_MS<PASS_DEADLINE_MS&&PASS_DEADLINE_MS+8000<60000);
 assert.equal(slow.reasons.REGISTER_UNAVAILABLE,slow.checked);
});

// Owner decision (7 Dec. 2026, demo 77): the register's answer for Q & P SUFFREN as it really is — no establishment list,
// the head office declared 70.10Z, main activity 56.10A, in the zone — is verified and classed « bureaux / siège
// administratif » (target « tertiaire »), never « restaurants ».
test('REGISTER → CATEGORY: a head office declared 70.10Z reaches the database as « bureaux / siège administratif »',async()=>{
 const real=()=>new Response(JSON.stringify({results:[{siren:SIREN,nom_complet:'SOCIETE TEST',etat_administratif:'A',nature_juridique:'5710',activite_principale:'56.10A',
  nombre_etablissements_ouverts:2,siege:{code_postal:'75004',commune:'75104',libelle_commune:'PARIS',departement:'75',activite_principale:'70.10Z'},matching_etablissements:[]}]}),{status:200});
 const x=fakeDb({event:{kind:'TRANSFERT_SIEGE',siren:SIREN,department:'75',commune:'Paris',postal_code:'75004'},
  profile:{project_id:'j1',trade_key:'securite-incendie',targets:[{key:'restaurants',naf:['56.10']},{key:'tertiaire',naf:['70']}],zone:{departments:['77'],communes:[],postal_codes:['75004']},events:['TRANSFERT']}});
 const r=await autoVerifySignal(x.db,'s1',{fetch:real as unknown as typeof fetch,pace:createPace(clock())});
 assert.equal(r.ok,true);
 const call=x.calls.rpc.find(k=>k.fn==='auto_verify_official_notice')!;
 const act=call.args.p_activity as {target:string;category:string;sentence:string};
 assert.equal(act.target,'tertiaire');assert.equal(act.category,'HEAD_OFFICE');
 assert.match(act.sentence,/^Siège administratif transféré à Paris 4e \(déclaré au registre en « activités des sièges sociaux »/);
});
