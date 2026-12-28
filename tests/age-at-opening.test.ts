// Owner decision (23 Dec. 2026): « il y a N jours » is the age on the day the page is opened, Paris time, wherever it is
// shown; an official notice of a project with a watch profile is shown for 30 days at most, a creation included. Real case:
// the Seine-et-Marne demo said « il y a 9 jours » eleven days after its computation, and « Recalculer » did not change it.
import test from 'node:test';
import assert from 'node:assert/strict';
import {readFileSync} from 'node:fs';
import {ageInParisDays,parisDay} from '../src/domain/paris-day.ts';
import {expiryToSave,rowsToday,rowToday,sentenceToday,ageLimit} from '../src/nba/current-age.ts';
import {buildOpportunity,type NbaSignal} from '../src/nba/engine.ts';
import {handleNextBestActions} from '../src/nba/api.ts';
import {demoTodayView} from '../src/demo-share/today.ts';
import {renderDemoTodayPage} from '../src/demo-share/today-page.ts';
import {withLeads} from '../src/digest/send.ts';
import {timelineView} from '../src/ux/cockpit-view.ts';
import {scoreIntent} from '../src/domain/intent.ts';

const at=(iso:string)=>new Date(iso);
const URL_1='https://www.bodacc.fr/pages/annonces-commerciales-detail/?q.id=id:B2026000001';
const PROJECT='11111111-1111-4111-8111-111111111111',PROSPECT='22222222-2222-4222-8222-222222222222',SIGNAL='33333333-3333-4333-8333-333333333333';
// The titles and the source the BODACC provider writes (src/signals/providers/bodacc.ts).
const TITLE={transfer:'Transfert de siège publié au BODACC',takeover:'Reprise de fonds de commerce publiée au BODACC',creation:'Création d’entreprise publiée au BODACC'};
const KIND={transfer:'TRANSFERT_SIEGE',takeover:'REPRISE_FONDS',creation:'CREATION'};// Owner decision (27 Dec. 2026): a creation notice has its own type.
const signal=(kind:keyof typeof TITLE,day:string):NbaSignal=>({id:SIGNAL,signal_type:kind==='takeover'?'acquisition':'new_site',source_type:'legal_announcement',status:'VERIFIED',title:TITLE[kind],
 excerpt:`${TITLE[kind]} publié il y a 2 jours`,source_url:URL_1,source_domain:'bodacc.fr',confidence:1,event_date:day,published_at:`${day}T00:00:00+00:00`,observed_at:`${day}T08:00:00Z`,
 matched_terms:[],provider:'bodacc',raw_metadata:{}} as unknown as NbaSignal);
// A stored row, exactly as computeProject + save_nba_actions write it.
function stored(kind:keyof typeof TITLE,day:string,computed:string,trade=true){
 const o=buildOpportunity({prospect:{id:PROSPECT,project_id:PROJECT,name:'EXEMPLE SAS',status:'À qualifier'},criteria:[{key:'activite',label:'Activité dans vos cibles',weight:100}],evidence:[],signals:[signal(kind,day)],publicContent:[],profile:null,
  now:at(computed),tradeEvents:trade?['TRANSFERT','REPRISE','CREATION']:null} as never);
 assert.equal(o.primary?.kind==='signal'&&o.primary.commercial_type,KIND[kind],'classified as in production');
 return {id:'44444444-4444-4444-8444-444444444444',project_id:PROJECT,prospect_id:PROSPECT,state:'PENDING',recommended_action:o.recommended_action,rule:o.rule,opportunity_score:o.scores.opportunity.score,
  fit_score:null,fit_basis:'unknown',intent_score:0,timing_score:o.scores.timing.score,freshness_score:o.scores.freshness.score,evidence_quality_score:0,scores:o.scores,primary_kind:o.primary?.kind??null,
  primary_signal_type:o.primary?.kind==='signal'?o.primary.commercial_type:null,primary_evidence_status:'VERIFIED',signal_age_days:o.primary?.age_days??null,primary_detail:o.primary,target:o.target,
  explanation:o.explanation,computed_at:o.computed_at,expires_at:expiryToSave(o.expires_at),config_version:o.config_version,prospects:{name:'EXEMPLE SAS',siren:'known',city:null}};
}
const show=(r:ReturnType<typeof stored>,now:string,trade=true)=>rowsToday([r as never],at(now),()=>trade)[0] as unknown as ReturnType<typeof stored>|undefined;

test('Paris days: the age changes at midnight in Paris, winter and summer, never at the hour of the notice',()=>{
 assert.equal(parisDay(at('2026-12-22T22:59:59Z')),'2026-12-22');assert.equal(parisDay(at('2026-12-22T23:00:00Z')),'2026-12-23');
 assert.equal(parisDay(at('2026-07-14T21:59:59Z')),'2026-07-14');assert.equal(parisDay(at('2026-07-14T22:00:00Z')),'2026-07-15');
 for(const d of ['2026-12-03','2026-12-03T00:00:00+00:00']){
  assert.equal(ageInParisDays(d,at('2026-12-03T10:00:00Z')),0,d);
  assert.equal(ageInParisDays(d,at('2026-12-22T22:59:00Z')),19,d);assert.equal(ageInParisDays(d,at('2026-12-22T23:01:00Z')),20,d);
 }
 assert.equal(ageInParisDays('2026-03-28',at('2026-03-30T06:00:00Z')),2,'over the change to summer time');
 assert.equal(ageInParisDays('2026-12-24',at('2026-12-23T10:00:00Z')),0,'never negative');
 for(const bad of [null,undefined,'','pas une date','2026-13-45'])assert.equal(ageInParisDays(bad,at('2026-12-23T10:00:00Z')),null);
});

test('the sentences too, and never inside the quotation of the notice',()=>{
 assert.equal(sentenceToday('Un signal vérifié (Transfert de siège, il y a 9 jours, TIMING 80/100).',11),'Un signal vérifié (Transfert de siège, il y a 20 jours, TIMING 80/100).');
 assert.equal(sentenceToday('Transfert de siège : « ouvert il y a 3 jours » (bodacc.fr, daté aujourd’hui).',1),'Transfert de siège : « ouvert il y a 3 jours » (bodacc.fr, daté il y a 1 jour).');
 assert.equal(sentenceToday('daté il y a 1 jour',1),'daté il y a 2 jours');
 assert.equal(sentenceToday('sa durée de vie est de 30 jours.',11),'sa durée de vie est de 30 jours.');
});

test('a row computed on the 12th and opened on the 23rd says exactly what a computation of the 23rd would say',()=>{
 const old=stored('transfer','2026-12-03','2026-12-12T22:30:55Z');
 assert.equal(old.signal_age_days,9,'the stored age, as in the demo');
 const today=show(old,'2026-12-23T10:00:00Z')!,fresh=stored('transfer','2026-12-03','2026-12-23T10:00:00Z');
 assert.equal(today.signal_age_days,20);assert.equal(today.signal_age_days,fresh.signal_age_days);
 assert.deepEqual(today.explanation.why_now,fresh.explanation.why_now);
 assert.match(JSON.stringify(today.explanation),/publié il y a 2 jours »/,'the quotation is the notice’s own');
 assert.equal(old.signal_age_days,9,'the stored row is not modified');
 assert.deepEqual([today.opportunity_score,today.recommended_action,today.computed_at],[old.opportunity_score,old.recommended_action,old.computed_at],'nothing else changes');
 // Computed after midnight in Paris (still the day before in UTC, the engine's count), opened later that day.
 const night=stored('transfer','2026-12-03','2026-12-12T23:30:00Z');
 assert.equal(show(night,'2026-12-13T09:00:00Z')!.signal_age_days,10);
});

// Real case (26 Dec. 2026): a new trial found 16 companies and showed an empty list. One notice was exactly 30 days old: its
// expiry was the computation time itself, the table refuses that (expires_at > computed_at), and the whole save with it.
test('the expiry saved is the end of the last day: after the computation at every age and hour, shown that day, gone the next',()=>{
 for(const kind of ['transfer','takeover'] as const)for(const hour of ['00:00:00.000','12:00:00.000','22:25:29.921','23:59:59.999'])for(let day=1;day<=31;day++){
  const r=stored(kind,`2026-12-${String(day).padStart(2,'0')}`,`2026-12-31T${hour}Z`);
  assert.ok(Date.parse(r.expires_at)>Date.parse(r.computed_at),`${kind}, ${31-day} days, ${hour}`);
  assert.equal(r.expires_at,new Date(Date.UTC(2026,11,day+31)).toISOString(),`${kind}, the same end whatever the hour`);
 }
 const last=stored('takeover','2026-11-26','2026-12-26T12:00:00Z');
 assert.equal(last.signal_age_days,30);assert.equal(last.expires_at,'2026-12-27T00:00:00.000Z','until the end of its last day');
 for(const trade of [true,false]){
  assert.equal(ageLimit(last as never,trade),30,'no day added');
  assert.equal(show(last,'2026-12-26T20:00:00Z',trade)!.signal_age_days,30);
  assert.equal(show(last,'2026-12-27T09:00:00Z',trade),undefined,'gone the day after');
 }
 // Computed on day 20 in the morning: still there on the evening of day 30 (it used to leave at the hour of the computation).
 const day20=stored('transfer','2026-11-26','2026-12-16T09:00:00Z');
 assert.equal(day20.expires_at,'2026-12-27T00:00:00.000Z');assert.equal(ageLimit(day20 as never,false),30);
 // The route saves exactly this value, for every recommendation.
 assert.match(readFileSync(new URL('../src/nba/api.ts',import.meta.url),'utf8'),/computed_at:o\.computed_at,expires_at:expiryToSave\(o\.expires_at\)\}\)/);
});

test('30 days at most on the day of the opening: shown on day 30, gone on day 31 from midnight in Paris — creations included',()=>{
 for(const kind of ['transfer','takeover','creation'] as const){
  const r=stored(kind,'2026-12-03','2026-12-12T22:30:00Z');
  assert.equal(ageLimit(r as never,true),30,kind);
  assert.equal(show(r,'2027-01-02T20:00:00Z')!.signal_age_days,30,kind);
  assert.equal(show(r,'2027-01-02T23:01:00Z'),undefined,`${kind}: 3 January, 0 h 01 in Paris`);
 }
 // Without a watch profile, the general limit the engine stored is kept; a closed recommendation is history, never removed.
 const general=stored('creation','2026-12-03','2026-12-12T22:30:00Z',false);
 assert.ok(ageLimit(general as never,false)!>30);assert.ok(show(general,'2027-01-10T10:00:00Z',false));
 const done={...stored('transfer','2026-12-03','2026-12-12T22:30:00Z'),state:'DONE'};
 assert.equal(show(done,'2027-01-10T10:00:00Z')!.signal_age_days,38);
 // No dated reason: nothing to age.
 assert.equal(rowToday({signal_age_days:null,computed_at:'2026-12-12T22:30:00Z'},at('2026-12-23T10:00:00Z')).signal_age_days,null);
});

test('Today, the queue and the fiche of the recommendation: the API answers the age of the day and writes nothing',async()=>{
 const transfer=stored('transfer','2026-12-03','2026-12-12T22:30:55Z'),creation={...stored('creation','2026-11-20','2026-11-25T10:00:00Z'),id:'55555555-5555-4555-8555-555555555555'};
 const calls:string[]=[];
 const db={rpc:async(n:string)=>{calls.push(n);return {data:{},error:null}},from:(t:string)=>{
  const one=()=>Promise.resolve({data:transfer,error:null});
  const q:any={single:one,maybeSingle:one,then:(ok:any)=>Promise.resolve({data:t==='nba_actions'?[transfer,creation]
   // Owner request (25 Dec. 2026): every list reads its companies again and drops those that refused prospecting.
   :t==='prospects'?[transfer,creation].map(x=>({id:x.prospect_id,siren:null,registry_exclusion:null})):[],error:null}).then(ok)};
  for(const m of ['select','eq','in','gte','order','limit'])q[m]=()=>q;
  for(const m of ['insert','update','upsert','delete'])q[m]=()=>{throw Error('no write')};
  return q}};
 const get=async(path:string[])=>(await handleNextBestActions(new Request(`https://x/api/v1/${path.join('/')}`),path,undefined,db as never,
  (v,status=200)=>Response.json(v,{status}),{enabled:true,now:()=>at('2026-12-23T10:00:00Z'),requireEntitlement:async()=>{}}))!.json();
 const home=(await get(['projects',PROJECT,'next-best-actions','home'])).items,today=(await get(['projects',PROJECT,'next-best-actions','today'])).items,queue=await get(['projects',PROJECT,'next-best-actions']);
 for(const [name,rows] of Object.entries({home,today,queue})){
  assert.deepEqual(rows.map((r:any)=>[r.id,r.signal_age_days]),[[transfer.id,20]],`${name}: the age of the day, the 33-day-old creation left out`);
  assert.match(JSON.stringify(rows),/daté il y a 20 jours/,name);
 }
 const one=await get(['next-best-actions',transfer.id]);
 assert.equal(one.signal_age_days,20);assert.match(JSON.stringify(one.explanation),/daté il y a 20 jours/);
 assert.ok(calls.every(c=>['refresh_nba_states','transfer_origins'].includes(c)),calls.join());
 // Every list the API answers goes through the same step.
 const api=readFileSync(new URL('../src/nba/api.ts',import.meta.url),'utf8');
 assert.equal(api.split('.select(QUEUE_COLUMNS').length,api.split(/openedToday<\w+>\(await withCreations\(db,rows\),deps\.now\(\)\)/).length);
});

test('the demo link « Aujourd’hui »: the age of the day it is opened, never past 30 days',()=>{
 const {expires_at:_e,config_version:_c,...r}=stored('transfer','2026-12-03','2026-12-12T22:30:55Z');// what read_demo_today returns
 const raw={project:{name:'Démo'},expires_at:'2027-01-20T09:00:00Z',trade_key:'securite-incendie',rows:[r],evidence:[],tenders:null,
  transfers:{B2026000001:{status:'FOUND',former:{commune:'Drancy',postal_code:'93700',department:'93'},new:{commune:'Serris',postal_code:'77700',department:'77'}}}};
 const page=(now:string)=>renderDemoTodayPage(demoTodayView(raw,at(now))!,{now:Date.parse(now)});
 assert.match(page('2026-12-12T23:00:00Z'),/à Serris \(77\) · il y a 10 jours/);
 assert.match(page('2026-12-23T10:00:00Z'),/à Serris \(77\) · il y a 20 jours/);
 assert.doesNotMatch(page('2026-12-23T10:00:00Z'),/il y a 9 jours/);
 assert.match(page('2027-01-02T10:00:00Z'),/il y a 30 jours/);
 assert.match(page('2027-01-03T10:00:00Z'),/Rien à signaler aujourd’hui dans cette démo/);
});

test('the morning recap and the fiche count the same way',async()=>{
 const move={status:'FOUND',former:{commune:'Drancy',postal_code:'93700',department:'93'},new:{commune:'Serris',postal_code:'77700',department:'77'}};
 const [mail]=await withLeads(async()=>({}),[{signal_id:'s',project_name:'P',prospect_name:'EXEMPLE SAS',signal_type:'new_site',title:'t',excerpt:'',source_url:URL_1,published_at:'2026-12-03T00:00:00+00:00',move} as never],at('2026-12-22T23:30:00Z'));
 assert.match(mail!.lead!.move!,/· il y a 20 jours$/);
 const now=at('2026-12-22T23:30:00Z'),intent=scoreIntent([signal('transfer','2026-12-03')] as never,null,now);
 assert.equal(timelineView({now,intent,criteria:[],evidence:[],content:[]}).items[0]!.age_days,20);
});
