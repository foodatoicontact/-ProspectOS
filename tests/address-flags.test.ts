// A (owner decisions of 12 Dec. 2026) — domiciliation and the group rule on Today and in the morning recap:
//  1. a head-office move flagged domiciliation or group goes to « à surveiller » — never excluded, its action kept; its
//     « pourquoi maintenant » about new premises is replaced by the explanation (there are no new premises);
//  2. a flagged creation keeps its section, at its end, with the explanation line; its « pourquoi maintenant » is kept;
//  3. the group rule's start of name ignores « Société civile immobilière », « S.C.I. », « SCI » (tests/group-rule-db.mjs).
import test from 'node:test';
import assert from 'node:assert/strict';
import {buildOpportunity,type NbaSignal} from '../src/nba/engine.ts';
import {PROFILE_CRITERIA} from '../src/autoverify/rules.ts';
import {cardOf,buildTodayModel,type TodayRow} from '../src/nba/today.ts';
import {v2CardOf,leadOf} from '../src/ui/v2/today/model.ts';
import {leadLines,leadText} from '../src/transfer-origin/lead.ts';
import {ADDRESS_FLAG_SENTENCE,CREATION_DOMICILIATION_SENTENCE,addressFlagSentence} from '../src/nba/address-flags.ts';
import {withAddressFlags} from '../src/digest/send.ts';
import {digestEmail,type DigestSignal} from '../src/digest/morning.ts';

const NOW=new Date('2026-12-12T12:00:00Z');
const URL1='https://www.bodacc.fr/pages/annonces-commerciales-detail/?q.id=id:B202602332358';
const ZONE={departments:['77'],communes:[],postal_codes:['75001']};
const ZONE_PROOF='Annonce officielle BODACC du 09/12/2026 — nouvelle adresse du siège : 75001 PARIS — dans la zone enregistrée du projet.';
const notice=(o:Partial<NbaSignal>={}):NbaSignal=>({id:'s1',signal_type:'new_site',status:'VERIFIED',title:'Modifications diverses — EXEMPLE',
 excerpt:'Modifications diverses — Transfert du siège social.',source_url:URL1,source_domain:'www.bodacc.fr',source_type:'legal_announcement',confidence:0.9,
 event_date:'2026-12-09',published_at:null,observed_at:NOW.toISOString(),matched_terms:[],provider:'bodacc',raw_metadata:{location:{departments:['75']}},...o} as NbaSignal);
const verified=PROFILE_CRITERIA.map((c,i)=>({id:`e${i}`,criterion:c.key,value:true,observed_at:'2026-12-09T20:00:00Z',status:'VERIFIED',verified_by:'system:OFFICIAL_NOTICE_V2',verification_method:'AUTO_OFFICIAL',
 source_url:c.key==='zone'?URL1:'https://annuaire-entreprises.data.gouv.fr/entreprise/123456789',excerpt:c.key==='zone'?ZONE_PROOF:'Registre national des entreprises',created_at:'2026-12-09T20:00:00Z'}));
const input=(o:Record<string,unknown>={})=>({prospect:{id:'p1',project_id:'pr1',name:'EXEMPLE',status:'Nouveau'},criteria:[...PROFILE_CRITERIA],evidence:verified,
 signals:[notice()],publicContent:[],profile:null,now:NOW,tradeEvents:['TRANSFERT'],profileZone:ZONE,...o}) as never;

test('engine — a contact on a move to a group\'s or a domiciliation\'s address becomes « à surveiller », never excluded',()=>{
 const plain=buildOpportunity(input());
 assert.equal(plain.recommended_action,'CONTACT');assert.equal(plain.rule,'CONTACT_SIGNAL');
 for(const flag of ['GROUP','DOMICILIATION'] as const){
  const o=buildOpportunity(input({addressFlags:{s1:flag}}));
  assert.equal(o.recommended_action,'WATCH',flag);assert.equal(o.rule,'ADMIN_MOVE');
  assert.equal(o.primary?.kind==='signal'&&o.primary.address_flag,flag);
  assert.equal(o.explanation.inferred[0].text,ADDRESS_FLAG_SENTENCE[flag]);
  // Owner request (27 Dec. 2026): the sentence no longer speaks of premises at all.
  assert.match(o.explanation.why_this_action[0].text,/probablement administratif \(domiciliation ou regroupement de groupe\)\. À surveiller/);assert.doesNotMatch(o.explanation.why_this_action[0].text,/loca(l|ux)\b/);
  assert.notEqual(o.fingerprint,plain.fingerprint,'re-stated');
 }
 // A flag on another signal, or no flag: nothing changes.
 assert.equal(buildOpportunity(input({addressFlags:{other:'GROUP'}})).fingerprint,plain.fingerprint);
 // An action below CONTACT keeps its rule (never lowered further, never excluded): only the explanation line is added.
 const watch=buildOpportunity(input({evidence:[],addressFlags:{s1:'DOMICILIATION'}}));
 assert.equal(watch.recommended_action,buildOpportunity(input({evidence:[]})).recommended_action);
 assert.notEqual(watch.rule,'ADMIN_MOVE');assert.equal(watch.explanation.inferred[0].text,ADDRESS_FLAG_SENTENCE.DOMICILIATION);
 assert.notEqual(watch.recommended_action,'DISMISS');
});

test('engine — without a watch profile the flags are not read: the v1.3 engine is unchanged',async()=>{
 const {PROFILE_ZONE_VERSION}=await import('../src/nba/profile-zone.ts');
 assert.equal(PROFILE_ZONE_VERSION,'nba-v1.6-2026-12');
 assert.equal(buildOpportunity(input({addressFlags:{s1:'GROUP'}})).config_version,'nba-v1.6-2026-12');
 const src=(await import('node:fs')).readFileSync(new URL('../src/nba/api.ts',import.meta.url),'utf8');
 assert.match(src,/const addressFlags=watch\?await readAddressFlags\(db,signals\):null;/,'read only with a watch profile');
});

const row=(o:Partial<TodayRow>={}):TodayRow=>({id:'r1',prospect_id:'p1',recommended_action:'CONTACT',rule:'CONTACT_SIGNAL',state:'PENDING',opportunity_score:80,fit_score:100,
 fit_basis:'verified',intent_score:40,timing_score:90,freshness_score:90,evidence_quality_score:90,primary_kind:'signal',primary_signal_type:'TRANSFERT_SIEGE',
 primary_evidence_status:'VERIFIED',signal_age_days:3,primary_detail:{signal_id:'s1',geo_relevance:'MATCH',place:'Paris 1er'},
 scores:{fit:{profile:{state:'SUFFICIENT',coverage:100,supporting:PROFILE_CRITERIA.map(c=>c.label),missing:[],verified_supporting:PROFILE_CRITERIA.map(c=>c.label)}}},target:null,
 explanation:{why_this_account:[],why_now:[{kind:'fact',text:'Transfert de siège : « modification survenue sur l’adresse du siège ».',refs:[{kind:'signal',id:'s1',source_url:URL1}]}],
  why_this_action:[],inferred:[],unknown:[]},computed_at:'2026-12-12T08:00:00Z',prospects:{name:'EXEMPLE'},
 transfer:{status:'FOUND',former:{commune:'Drancy',postal_code:'93700',department:'93'},new:{commune:'Paris',postal_code:'75001',department:'75'}},
 lead:{naf:'56.10A',trade_key:'securite-incendie',verified_at:'2026-12-09T20:00:00Z',place:'Paris 1er'},...o} as TodayRow);
const admin=(id:string,flag:'GROUP'|'DOMICILIATION',score=80)=>row({id,prospect_id:id,recommended_action:'WATCH',rule:'ADMIN_MOVE',opportunity_score:score,
 primary_detail:{signal_id:'s1',geo_relevance:'MATCH',place:'Paris 1er',address_flag:flag}});

test('Today — a flagged move is « à surveiller » with « Préparer le message » kept; the explanation replaces « pourquoi maintenant »',()=>{
 const c=cardOf(admin('a','GROUP'));
 assert.equal(c.section,'watch');assert.equal(c.primary.kind,'PREPARE_MESSAGE');
 const v=v2CardOf(c,admin('a','GROUP'),'fr');
 assert.equal(v.action.kind,'PREPARE_MESSAGE');
 assert.equal(v.lead?.whyNow,ADDRESS_FLAG_SENTENCE.GROUP);
 assert.doesNotMatch(v.lead?.whyNow??'',/locaux|déménag/);
 // The panel says it too, in place of « intéresse souvent votre métier ».
 assert.ok(v.level2.favourableItems.some(f=>f.text===ADDRESS_FLAG_SENTENCE.GROUP));
 assert.ok(!v.level2.favourableItems.some(f=>f.text==='Ce type d’événement intéresse souvent votre métier'));
 const m=buildTodayModel([row({id:'c',prospect_id:'c'}),admin('a','DOMICILIATION')]);
 assert.deepEqual(m.sections.contact.map(x=>x.id),['c']);assert.deepEqual(m.sections.watch.map(x=>x.id),['a']);
 // An unflagged move keeps the trade's sentence.
 assert.match(leadOf(row(),'fr')?.whyNow??'',/souvent/);
});

test('Today — a flagged creation keeps its section and its « pourquoi maintenant », at the end, with the line',()=>{
 const creation=(id:string,score:number,flag?:'DOMICILIATION')=>row({id,prospect_id:id,primary_signal_type:'NEW_LOCATION',opportunity_score:score,lead:undefined,transfer:undefined,
  primary_detail:{signal_id:id,geo_relevance:'MATCH',place:'Serris',...(flag?{address_flag:flag}:{})}});
 const m=buildTodayModel([creation('x',90,'DOMICILIATION'),creation('y',60),creation('z',70)]);
 assert.deepEqual(m.sections.contact.map(c=>c.id),['z','y','x'],'last of its section, whatever its score');
 const v=v2CardOf(cardOf(creation('x',90,'DOMICILIATION')),creation('x',90,'DOMICILIATION'),'fr');
 assert.equal(v.section,'contact');assert.match(v.note??'',/probablement une domiciliation/);
 assert.equal(v.note,CREATION_DOMICILIATION_SENTENCE);
 assert.equal(addressFlagSentence('GROUP',false),null,'the group rule is about moves only');
});

test('guard — the card and the email say the same lines, from the same formatter',async()=>{
 const card=leadOf(admin('a','DOMICILIATION'),'fr')!;
 const facts={name:'EXEMPLE',eventLabel:'Transfert de siège',naf:'56.10A',move:row().transfer!,ageDays:3,tradeKey:'securite-incendie',eventKey:'TRANSFERT',verifiedAt:'2026-12-09T20:00:00Z'};
 assert.deepEqual(leadLines({...facts,addressFlag:'DOMICILIATION'}),card);
 const sig=(id:string,url:string):DigestSignal=>({project_name:'Démo',prospect_name:id,signal_type:'new_site',title:'t',excerpt:'e',source_url:url,published_at:'2026-12-09T00:00:00Z',signal_id:id});
 const u=(n:string)=>`https://www.bodacc.fr/pages/annonces-commerciales-detail/?q.id=id:B2026023323${n}`;
 const rpc=async(name:string,args:Record<string,unknown>)=>{assert.equal(name,'address_flags');assert.deepEqual(args,{p_notice_ids:['B202602332301','B202602332302','B202602332303']});return {B202602332301:'GROUP',B202602332303:'nope'}};
 const out=await withAddressFlags(rpc,[sig('a',u('01')),sig('b',u('02')),sig('c',u('03'))]);
 assert.deepEqual(out.map(s=>[s.prospect_name,s.address_flag??null]),[['b',null],['c',null],['a','GROUP']],'flagged last, an unknown value ignored');
 const failing=await withAddressFlags(async()=>{throw new Error('down')},[sig('a',u('01'))]);
 assert.equal(failing[0].address_flag,undefined,'a failed read sends the recap as before');
 const mail=digestEmail([{...sig('a',u('01')),lead:card}],{siteUrl:'https://prospectos.fr',unsubscribe:'https://prospectos.fr/u',contact:'c'})!;
 // Owner decision (22 Dec. 2026): three lines per company in the recap — the event, why, the notice; the activity stays on the card.
 for(const l of [card.move!,card.whyNow!])assert.ok(mail.text.includes(l),l);
 assert.equal(leadText(card).length,5);
 assert.ok(mail.text.includes(ADDRESS_FLAG_SENTENCE.DOMICILIATION));
});
