// Guard — « Confirmer l'entreprise » (migration 075, owner decisions of 6 Dec. 2026):
// - the button only for a record with a SIREN and an official notice (BODACC) carrying that same SIREN;
// - the screen shows the exact excerpt, the official link and the register's card — never an executive;
// - on the click, rule 068 is re-checked on the register read live: opposed, sole trader, ceased or unknown → refused with
//   the reason;
// - « Annuler la confirmation » is append-only: a revoked notice is « à vérifier » again for the engine (the record leaves
//   « à contacter »), a new confirmation puts it back — the database side (verified evidence byte-identical after a
//   revocation, journal append-only) is guarded by tests/notice-confirmations-db.mjs.
import test from 'node:test';
import assert from 'node:assert/strict';
import {readFileSync} from 'node:fs';
import {isOfficialNoticeOf,latestReviews,noticeState,confirmable,withNoticeState,noticeCriteria,REFUSAL_TEXT,type NoticeReview} from '../src/notices/rules.ts';
import {handleNotices,registryCard} from '../src/notices/api.ts';
import {buildOpportunity,type NbaSignal} from '../src/nba/engine.ts';
import type {Criterion,Evidence} from '../src/domain/core.ts';
import type {SireneCompany} from '../src/discovery/public-records.ts';

const read=(p:string)=>readFileSync(new URL(p,import.meta.url),'utf8');
const SIREN='552100554';
const SIG='40000000-0000-4000-8000-000000000001',PROS='40000000-0000-4000-8000-000000000002',PROJ='40000000-0000-4000-8000-000000000003';
const notice=(o:Record<string,unknown>={})=>({id:SIG,prospect_id:PROS,project_id:PROJ,provider:'bodacc',source_type:'legal_announcement',signal_type:'new_site',status:'PENDING_REVIEW',
 title:'Modifications diverses — GARAGE DU PORT',excerpt:'Transfert du siège social au 12 rue du Port, 33000 Bordeaux.',
 source_url:'https://www.bodacc.fr/pages/annonces-commerciales-detail/?q.id=id:B1',source_domain:'www.bodacc.fr',confidence:0.9,event_date:null,
 published_at:'2026-12-01T00:00:00.000Z',observed_at:'2026-12-02T00:00:00.000Z',matched_terms:[],raw_metadata:{siren:SIREN,bodacc_id:'B1'},...o});
const rev=(action:'CONFIRMED'|'REVOKED',seq:number,signal_id=SIG):NoticeReview=>({signal_id,action,seq,evidence_ids:['e1','e2']});
const COMPANY={siren:SIREN,nom_complet:'GARAGE DU PORT',nom_raison_sociale:'GARAGE DU PORT',activite_principale:'43.21A',etat_administratif:'A',date_creation:'2010-03-01',
 statut_diffusion:'O',opposition_diffusion_commerciale:false,nature_juridique:'5710',complements:{est_entrepreneur_individuel:false},
 siege:{adresse:'12 RUE DU PORT 33000 BORDEAUX',libelle_commune:'BORDEAUX',departement:'33'},
 dirigeants:[{type_dirigeant:'personne physique',nom:'MARTIN',prenoms:'JEAN',qualite:'Président',date_de_naissance:'1970-01'}]} as unknown as SireneCompany;

// ------------------------------------------------------------ rules
test('button: only an official BODACC notice carrying the record’s own SIREN',()=>{
 assert.equal(isOfficialNoticeOf(notice(),SIREN),true);
 assert.equal(isOfficialNoticeOf(notice(),null),false,'no SIREN on the record → no button');
 assert.equal(isOfficialNoticeOf(notice(),'893196019'),false,'another SIREN → no button');
 assert.equal(isOfficialNoticeOf(notice({raw_metadata:{}}),SIREN),false,'a notice without its matched SIREN → no button');
 assert.equal(isOfficialNoticeOf(notice({provider:'web_search'}),SIREN),false);
 assert.equal(isOfficialNoticeOf(notice({source_type:'news'}),SIREN),false);
 assert.equal(isOfficialNoticeOf(notice({source_url:'https://evil.example/bodacc.fr/'}),SIREN),false,'only the official site');
 assert.equal(isOfficialNoticeOf(notice({excerpt:'  '}),SIREN),false,'nothing to show → nothing to confirm');
});
test('state: the latest journal row decides; a revoked notice may be confirmed again, a confirmed one may not',()=>{
 const s=notice();
 assert.equal(noticeState(s,latestReviews([])),'TO_CONFIRM');assert.equal(confirmable(s,SIREN,latestReviews([])),true);
 const confirmed=latestReviews([rev('CONFIRMED',1)]);
 assert.equal(noticeState(s,confirmed),'CONFIRMED');assert.equal(confirmable(s,SIREN,confirmed),false);
 const revoked=latestReviews([rev('REVOKED',2),rev('CONFIRMED',1)]);
 assert.equal(noticeState(s,revoked),'REVOKED','order of the rows does not matter: seq decides');assert.equal(confirmable(s,SIREN,revoked),true);
 const again=latestReviews([rev('CONFIRMED',1),rev('REVOKED',2),rev('CONFIRMED',3)]);
 assert.equal(noticeState(s,again),'CONFIRMED');
 assert.equal(noticeState(notice({status:'REJECTED'}),latestReviews([])),null,'a notice reviewed otherwise is not offered');
});
test('engine view: a revoked notice is « à vérifier » again; nothing else changes',()=>{
 const rows=[notice({status:'VERIFIED'}),notice({id:'other',status:'VERIFIED'})];
 const out=withNoticeState(rows,[rev('CONFIRMED',1),rev('REVOKED',2)]);
 assert.equal(out[0]!.status,'PENDING_REVIEW');assert.equal(out[1]!.status,'VERIFIED');
 assert.equal(rows[0]!.status,'VERIFIED','the input rows are never mutated');
 assert.equal(withNoticeState(rows,[rev('CONFIRMED',1),rev('REVOKED',2),rev('CONFIRMED',3)])[0]!.status,'VERIFIED','a new confirmation puts it back');
});
test('criteria: the notice documents the need (or the default signal) and the zone only on a MATCH; the register the activity only on its code',()=>{
 const crit:Criterion[]=[{key:'zone',label:'Zone',weight:40,rules:{type:'target_fit',config:{locations:['Gironde'],match:'any_defined'}}},
  {key:'event',label:'Événement',weight:30,rules:{type:'need_fit',config:{signals:['new_site']}}},
  {key:'trade',label:'Activité',weight:30,rules:{type:'target_fit',config:{categories:['Électricité'],match:'any_defined'}}}] as Criterion[];
 assert.deepEqual(noticeCriteria(crit,{signalType:'new_site',zoneMatch:true,naf:'43.21A',targetNaf:['43.21']}),{notice:['zone','event'],registry:['trade']});
 assert.deepEqual(noticeCriteria(crit,{signalType:'new_site',zoneMatch:false,naf:'43.21A',targetNaf:['47.11']}),{notice:['event'],registry:[]});
 assert.deepEqual(noticeCriteria(crit,{signalType:'funding',zoneMatch:false,naf:null,targetNaf:['']}),{notice:[],registry:[]},'no code from the register → no activity');
 assert.deepEqual(noticeCriteria(crit,{signalType:'new_site',zoneMatch:false,naf:'10.71C',targetNaf:['']}).registry,['trade'],'a target of every activity');
});

// ------------------------------------------------------------ API (a fake database: every route runs as the member)
type Opts={prospect?:Record<string,unknown>|null;signal?:Record<string,unknown>|null;company?:SireneCompany|null;rpc?:(fn:string,args:any)=>{data?:unknown;error?:unknown}};
function harness(o:Opts={}){
 const rpcs:{fn:string;args:any}[]=[],cache:unknown[]=[];
 const rows:Record<string,unknown>={prospects:o.prospect===undefined?{id:PROS,siren:SIREN,project_id:PROJ,registry_exclusion:null}:o.prospect,
  signals:o.signal===undefined?notice():o.signal,projects:{id:PROJ,icps:null},watch_profiles:{targets:[{key:'electricite',naf:['43.21']}]},notice_reviews:[]};
 const db:any={from:(t:string)=>{const one=rows[t];const q:any={select:()=>q,eq:()=>q,in:()=>q,not:()=>q,is:()=>q,order:()=>q,limit:()=>q,
   maybeSingle:async()=>({data:Array.isArray(one)?null:one,error:null}),single:async()=>({data:one,error:null}),
   then:(r:any,j:any)=>Promise.resolve({data:Array.isArray(one)?one:one?[one]:[],error:null}).then(r,j)};return q},
  rpc:async(fn:string,args:any)=>{rpcs.push({fn,args});const r=o.rpc?.(fn,args)??{data:{ok:true,review_id:'r1',evidence_ids:['e1','e2']}};return {data:r.data??null,error:r.error??null}}};
 const fetch=(async()=>new Response(JSON.stringify({results:o.company===null?[]:[o.company??COMPANY]}),{status:200,headers:{'content-type':'application/json'}})) as typeof globalThis.fetch;
 const json=(data:unknown,status=200)=>new Response(JSON.stringify(data),{status,headers:{'content-type':'application/json'}});
 const call=(action:string,method='GET',body:unknown=undefined,id=SIG,resource='signals')=>
  handleNotices(new Request(`https://x/api/v1/${resource}/${id}/${action}`,{method}),[resource,id,action],body,db,json,{fetch,writeCompanyCache:async r=>{cache.push(...r)}});
 return {call,rpcs,cache};
}
const body=async(r:Response|null)=>{assert.ok(r);return {status:r.status,data:await r.json() as any}};

test('API card: the register read live — the company and its head office, never an executive nor a date of birth',async()=>{
 const {call}=harness();const {status,data}=await body(await call('notice-card'));
 assert.equal(status,200);
 assert.deepEqual(data,{siren:SIREN,name:'GARAGE DU PORT',activity:'43.21A',head_office:'12 RUE DU PORT 33000 BORDEAUX',active:true,created_on:'2010-03-01',
  source_url:'https://annuaire-entreprises.data.gouv.fr/entreprise/552100554'});
 assert.doesNotMatch(JSON.stringify(data),/MARTIN|JEAN|Président|1970|dirigeant/i);
 assert.doesNotMatch(JSON.stringify(registryCard(COMPANY)),/MARTIN|dirigeant/i);
});
test('API confirm: refused before the database when the notice is not the record’s own SIREN',async()=>{
 for(const signal of [notice({raw_metadata:{siren:'893196019'}}),notice({provider:'web_search'})]){
  const {call,rpcs}=harness({signal});const {status,data}=await body(await call('confirm-notice','POST',{}));
  assert.equal(status,409);assert.equal(data.code,'notice_not_official');assert.equal(rpcs.length,0);
 }
 const {call,rpcs}=harness({prospect:{id:PROS,siren:null,project_id:PROJ}});
 assert.equal((await call('confirm-notice','POST',{}))!.status,409,'a record without a SIREN');assert.equal(rpcs.length,0);
});
test('API confirm: the register is read live and cached, rule 068 re-applied, then the database decides with the criteria',async()=>{
 const {call,rpcs,cache}=harness();const {status,data}=await body(await call('confirm-notice','POST',{}));
 assert.equal(status,200);assert.equal(data.ok,true);
 assert.equal(cache.length,1,'the live reading goes to the shared cache');
 assert.deepEqual(rpcs.map(r=>r.fn),['sync_registry_opposition','confirm_official_notice'],'rule 068 first, then the confirmation');
 assert.equal(rpcs[1]!.args.p_signal_id,SIG);
 assert.doesNotMatch(JSON.stringify(data.card),/MARTIN|dirigeant/i);
});
test('API confirm: every refusal of rule 068 comes back with its reason in French',async()=>{
 for(const reason of ['OPPOSED','SOLE_TRADER','CEASED','UNKNOWN_STATUS']){
  const {call}=harness({rpc:fn=>fn==='confirm_official_notice'?{data:{ok:false,reason}}:{data:null}});
  const {status,data}=await body(await call('confirm-notice','POST',{}));
  assert.equal(status,409,reason);assert.equal(data.code,reason);assert.equal(data.error,REFUSAL_TEXT[reason]);assert.match(data.error,/^Confirmation refusée/);
 }
 const {call}=harness({company:null});
 assert.equal((await call('confirm-notice','POST',{}))!.status,404,'no company with that SIREN in the register → nothing confirmed');
});
test('API revoke: a new journal row through the database (optional reason, 300 characters at most)',async()=>{
 const {call,rpcs}=harness();
 assert.equal((await call('revoke-notice','POST',{reason:'Homonyme'}))!.status,200);
 assert.deepEqual(rpcs.at(-1),{fn:'revoke_official_notice',args:{p_signal_id:SIG,p_reason:'Homonyme'}});
 assert.equal((await call('revoke-notice','POST',{}))!.status,200);assert.equal(rpcs.at(-1)!.args.p_reason,null);
 assert.equal((await call('revoke-notice','POST',{reason:'x'.repeat(301)}))!.status,400);
 const r=harness({rpc:()=>({error:{message:'notice_not_confirmed'}})});
 const {status,data}=await body(await r.call('revoke-notice','POST',{}));assert.equal(status,409);assert.equal(data.code,'notice_not_confirmed');
});
test('API list: the button is offered only for the record’s own SIREN and never for a record excluded by the register',async()=>{
 const own=await body(await harness().call('notices','GET',undefined,PROS,'prospects'));
 assert.equal(own.data.items.length,1);assert.equal(own.data.items[0].confirmable,true);assert.equal(own.data.items[0].excerpt,notice().excerpt);
 const other=await body(await harness({signal:notice({raw_metadata:{siren:'893196019'}})}).call('notices','GET',undefined,PROS,'prospects'));
 assert.equal(other.data.items.length,0);
 const excluded=await body(await harness({prospect:{id:PROS,siren:SIREN,registry_exclusion:'OPPOSED'}}).call('notices','GET',undefined,PROS,'prospects'));
 assert.equal(excluded.data.items[0].confirmable,false);
});

// ------------------------------------------------------------ the screen
test('screen: exact excerpt, official link, register card without any executive, « Annuler la confirmation », nothing kept in the browser',()=>{
 const ui=read('../src/ui/v2/prospects/NoticeConfirm.tsx');
 assert.match(ui,/<blockquote data-testid="notice-excerpt">\{i\.excerpt\}<\/blockquote>/,'the excerpt, word for word');
 assert.match(ui,/\{link&&<a href=\{link\} target="_blank" rel="noreferrer">\{t\.official\}<\/a>\}/);
 assert.match(ui,/<dl data-testid="notice-registry">/);
 assert.doesNotMatch(ui.slice(ui.indexOf('const TEXT')),/dirigeant|executive|people|naissance|birth/i,'no executive on the screen (the header comment says so)');
 assert.match(ui,/revoke:'Annuler la confirmation'/);assert.match(ui,/signals\/\$\{i\.id\}\/revoke-notice/);
 assert.match(ui,/disabled=\{busy\|\|!card\}/,'no confirmation before the register’s card is shown');
 assert.doesNotMatch(ui,/localStorage|sessionStorage|indexedDB|document\.cookie|mailto:|fetch\(/);
 const page=read('../app/page.tsx');
 assert.match(page,/notices:mode==='live'&&projectId&&\(current as \{siren\?:string\|null\}\)\.siren\?<v2\.NoticeConfirm /,'only for a record with a SIREN, in the live app');
});

// ------------------------------------------------------------ the engine: revocation leaves « à contacter », reconfirmation puts it back
test('engine: a confirmed notice drives CONTACT; revoked it does not; confirmed again it does',()=>{
 const NOW=new Date('2026-12-06T12:00:00Z');
 const criteria:Criterion[]=[{key:'target_fit',label:'Cible',weight:35,rules:{type:'target_fit',config:{locations:['Nouvelle-Aquitaine'],match:'any_defined'}}},
  {key:'local_decision',label:'Décision',weight:25},{key:'need_fit',label:'Besoin',weight:25},{key:'contactability',label:'Canal',weight:15}] as Criterion[];
 const ev=(criterion:string):Evidence=>({id:criterion,criterion,value:true,status:'VERIFIED',source_url:'https://www.bodacc.fr/x',excerpt:'Annonce.',observed_at:'2026-12-02T00:00:00Z',verified_by:'u'} as Evidence);
 const sig:NbaSignal={...notice({status:'VERIFIED',provider:'discovery_recycled',published_at:'2026-12-04T00:00:00.000Z',observed_at:'2026-12-04T00:00:00.000Z',
  raw_metadata:{siren:SIREN,location:{text:'Bordeaux',departments:['33'],regions:['Nouvelle-Aquitaine'],basis:'EVENT_MENTION'}}})} as unknown as NbaSignal;
 const run=(reviews:NoticeReview[],evidence:Evidence[])=>buildOpportunity({prospect:{id:PROS,project_id:PROJ,name:'Garage du Port',status:'À analyser'},criteria,
  evidence,signals:withNoticeState([sig],reviews),publicContent:[],profile:null,now:NOW}).recommended_action;
 const proofs=[ev('target_fit'),ev('need_fit')];
 assert.equal(run([rev('CONFIRMED',1)],proofs),'CONTACT');
 // Revoked: the notice is « à vérifier » again and its evidence is hidden from the member (075's read policy) → no proof.
 assert.notEqual(run([rev('CONFIRMED',1),rev('REVOKED',2)],[]),'CONTACT');
 assert.notEqual(run([rev('CONFIRMED',1),rev('REVOKED',2)],proofs),'CONTACT','even the signal alone, revoked, never drives CONTACT');
 assert.equal(run([rev('CONFIRMED',1),rev('REVOKED',2),rev('CONFIRMED',3)],proofs),'CONTACT');
});
