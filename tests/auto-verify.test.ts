// Migration 076 / engine v1.4 (owner decisions of 6–7 Dec. 2026). Pure functions:
//  - the 30-day curve of an official event listed by the trade: 100 on day 0, 71 on day 15, 50 on day 30, 0 after;
//  - eligibility: a seller (cédant) or an absorbed company is never actionable for a trade that does not list it;
//  - without a watch profile nothing changes (v1.3, same fingerprint);
//  - the zone of a move is judged on the NEW head office; Paris by arrondissement;
//  - reading (b): a head office moved into the zone while the main activity is carried on outside it → « bureaux / siège
//    administratif », never the activity's target (the real case of notice B202602282469); no register list → no guess;
//  - the activity by exact code only;
//  - the journal overlay: a system confirmation reads VERIFIED, a revocation reads « to verify » again.
import test from 'node:test';
import assert from 'node:assert/strict';
import {classifySignal,buildOpportunity,tradeEventOf,TRADE_EVENT_V14,NBA_DEFAULT_CONFIG,type NbaSignal,type NbaInput} from '../src/nba/engine.ts';
import {inZone,placeLabel,categoryOf,activityTarget,autoCriteria,PROFILE_CRITERIA,AUTO_RULE,type Establishment} from '../src/autoverify/rules.ts';
import {withNoticeState} from '../src/notices/rules.ts';

const NOW=new Date('2026-12-07T12:00:00Z');
const daysAgo=(d:number)=>new Date(NOW.getTime()-d*86400000).toISOString().slice(0,10);
let n=0;
const notice=(o:Partial<NbaSignal>={}):NbaSignal=>({id:`s${++n}`,signal_type:'new_site',status:'VERIFIED',title:'Modifications diverses — SOCIETE EXEMPLE',
 excerpt:'Modifications diverses — Transfert du siège social.',source_url:'https://www.bodacc.fr/annonce/detail/A1',source_domain:'www.bodacc.fr',
 source_type:'legal_announcement',confidence:0.9,event_date:daysAgo(3),published_at:null,observed_at:new Date(NOW).toISOString(),matched_terms:[],provider:'bodacc',...o} as NbaSignal);
const ALL=['TRANSFERT','ETABLISSEMENT','REPRISE','CREATION','FUSION'];

test('30 DAYS: an event listed by the trade scores 100 / 71 / 50 on days 0 / 15 / 30, then 0 (29 and 31 around the edge)',()=>{
 const at=(d:number)=>classifySignal(notice({event_date:daysAgo(d)}),NOW,NBA_DEFAULT_CONFIG,null,ALL)!;
 assert.equal(Math.round(at(0).freshness*100),100);
 assert.equal(Math.round(at(15).freshness*100),71);
 assert.equal(Math.round(at(29).freshness*100),51);
 assert.equal(Math.round(at(30).freshness*100),50);
 assert.equal(at(31).freshness,0);
 for(const d of [0,15,29,30])assert.equal(at(d).affinity,'contact',`day ${d}`);
 assert.deepEqual(at(0).decay,TRADE_EVENT_V14.decay);
 assert.equal(at(0).timing,at(0).freshness,'timing weight 1');
});

test('ELIGIBILITY: a seller and an absorbed company are never actionable for a trade that does not list them',()=>{
 const sale=(side?:string)=>notice({signal_type:'acquisition',title:'Ventes et cessions — SOCIETE EXEMPLE',excerpt:'Achat d’un fonds de commerce de restauration',raw_metadata:side?{side}:{}} as Partial<NbaSignal>);
 assert.equal(tradeEventOf('REPRISE_FONDS',{raw_metadata:{side:'seller'}}),'CEDANT');
 assert.equal(tradeEventOf('REPRISE_FONDS',{raw_metadata:{side:'absorbed'}}),null);
 assert.equal(tradeEventOf('REPRISE_FONDS',{raw_metadata:{}}),'REPRISE');
 assert.equal(classifySignal(sale('seller'),NOW,NBA_DEFAULT_CONFIG,null,ALL)!.affinity,'watch','a seller for a trade without CEDANT');
 assert.equal(classifySignal(sale('seller'),NOW,NBA_DEFAULT_CONFIG,null,[...ALL,'CEDANT'])!.affinity,'contact','a seller for a trade listing it');
 for(const events of [ALL,[...ALL,'CEDANT']])assert.equal(classifySignal(sale('absorbed'),NOW,NBA_DEFAULT_CONFIG,null,events)!.affinity,'watch','an absorbed company, never');
 // Owner decision (19 Dec. 2026): same for the « Agence digitale et IA » trade, which lists FUSION (absorbing side only).
 assert.equal(classifySignal(sale('absorbed'),NOW,NBA_DEFAULT_CONFIG,null,['CREATION','REPRISE','TRANSFERT','ETABLISSEMENT','FUSION'])!.affinity,'watch','agence-ia: an absorbed company, never');
 assert.equal(classifySignal(sale(),NOW,NBA_DEFAULT_CONFIG,null,['TRANSFERT'])!.affinity,'watch','a takeover for a trade that does not list it');
 assert.equal(classifySignal(notice(),NOW,NBA_DEFAULT_CONFIG,null,['REPRISE'])!.affinity,'watch','a move for a trade that does not list it');
});

test('NO PROFILE: every entry keeps its v1.3 behaviour; the opportunity, its version and fingerprint are unchanged',()=>{
 for(const s of [notice(),notice({signal_type:'acquisition',excerpt:'Achat d’un fonds de commerce'})])
  assert.deepEqual(classifySignal(s,NOW,NBA_DEFAULT_CONFIG,null,null),classifySignal(s,NOW));
 const input:NbaInput={prospect:{id:'p1',project_id:'pr1',name:'Exemple',status:'Nouveau'},criteria:[...PROFILE_CRITERIA],evidence:[],signals:[notice()],publicContent:[],
  profile:null,now:NOW};
 const v13=buildOpportunity(input),same=buildOpportunity({...input,tradeEvents:null});
 assert.equal(v13.config_version,'nba-v1.3-2026-10');assert.deepEqual(same,v13);
 const v14=buildOpportunity({...input,tradeEvents:ALL});
 assert.equal(v14.config_version,'nba-v1.4-2026-12');assert.notEqual(v14.fingerprint,v13.fingerprint,'a new version re-states its reasons');
});

const ZONE={departments:['77'],communes:['94|vincennes'],postal_codes:['75001','75008','75017']};
test('ZONE: department, postal code, commune; Paris only by arrondissement',()=>{
 assert.equal(inZone(ZONE,{department:'77',commune:'Meaux',postal_code:'77100'}),true);
 assert.equal(inZone(ZONE,{department:'94',commune:'Vincennes',postal_code:'94300'}),true);
 assert.equal(inZone(ZONE,{department:'94',commune:'Créteil',postal_code:'94000'}),false);
 assert.equal(inZone(ZONE,{department:'75',commune:'Paris 8e Arrondissement',postal_code:'75008'}),true);
 assert.equal(inZone(ZONE,{department:'75',commune:'Paris 16e Arrondissement',postal_code:'75016'}),false);
 assert.equal(inZone({communes:['75|paris']},{department:'75',commune:'Paris',postal_code:'75016'}),false,'never Paris as a whole');
 assert.equal(placeLabel({department:'75',commune:'PARIS 8',postal_code:'75008'}),'Paris 8e');
 assert.equal(placeLabel({department:'75',commune:'PARIS 1',postal_code:'75001'}),'Paris 1er');
 assert.equal(placeLabel({department:'13',commune:'VAUVENARGUES',postal_code:'13126'}),'Vauvenargues');
});

// The real case (BODACC B202602282469, SIREN 524906369): head office moved to 23 rue de Miromesnil, Paris 8e (in the zone);
// its hotel, the main activity (55.10Z), carried on in Vauvenargues (13). Establishments as the register gives them.
const HQ={department:'75',commune:'PARIS 8',postal_code:'75008'};
const HOTEL:Establishment={head_office:false,open:true,activity:'55.10Z',department:'13',commune:'VAUVENARGUES',postal_code:'13126'};
const SEAT:Establishment={head_office:true,open:true,activity:'55.10Z',...HQ};
const TARGETS=[{key:'restaurants',naf:['56.10']},{key:'hotels',naf:['55.10Z']},{key:'tertiaire',naf:['70.10Z']}];
test('READING (b), the real case B202602282469: in the zone, classed « bureaux », never the priority target « hôtels »',()=>{
 const c=categoryOf({event:'TRANSFERT',head_office:HQ,zone:ZONE,main_activity:'55.10Z',establishments:[SEAT,HOTEL],complete:true});
 assert.equal(inZone(ZONE,HQ),true,'the zone is judged on the new head office: the hotel stays in the zone');
 assert.equal(c.kind,'HEAD_OFFICE');
 assert.equal(c.kind==='HEAD_OFFICE'&&c.sentence,'Siège administratif transféré à Paris 8e (activité principale exercée à Vauvenargues, 13)');
 assert.equal(activityTarget('55.10Z',TARGETS,c),'tertiaire');
 assert.notEqual(activityTarget('55.10Z',TARGETS,c),'hotels');
 assert.equal(activityTarget('55.10Z',TARGETS.filter(t=>t.key!=='tertiaire'),c),null,'no office target chosen → no activity proof');
});

test('READING (b) never guesses: no list, an incomplete list, an establishment in the zone, another event → the main activity',()=>{
 const base={event:'TRANSFERT' as const,head_office:HQ,zone:ZONE,main_activity:'55.10Z'};
 assert.equal(categoryOf({...base,establishments:null,complete:false}).kind,'ACTIVITY');
 assert.equal(categoryOf({...base,establishments:[SEAT,HOTEL],complete:false}).kind,'ACTIVITY');
 assert.equal(categoryOf({...base,establishments:[SEAT,HOTEL,{...HOTEL,department:'77',commune:'MEAUX',postal_code:'77100'}],complete:true}).kind,'ACTIVITY');
 assert.equal(categoryOf({...base,establishments:[SEAT,{...HOTEL,open:false}],complete:true}).kind,'ACTIVITY','a closed establishment');
 assert.equal(categoryOf({...base,establishments:[SEAT,{...HOTEL,activity:'56.10A'}],complete:true}).kind,'ACTIVITY','another activity outside');
 assert.equal(categoryOf({...base,event:'CREATION',establishments:[SEAT,HOTEL],complete:true}).kind,'ACTIVITY');
 assert.equal(activityTarget('55.10Z',TARGETS,{kind:'ACTIVITY'}),'hotels');
});

test('ACTIVITY BY EXACT CODE: a prefix of a target, never an approximation; no code → no proof',()=>{
 assert.equal(activityTarget('56.10A',TARGETS,{kind:'ACTIVITY'}),'restaurants');
 assert.equal(activityTarget('56.30Z',TARGETS,{kind:'ACTIVITY'}),null,'a bar is not a restaurant target');
 assert.equal(activityTarget('47.11F',TARGETS,{kind:'ACTIVITY'}),null);
 assert.equal(activityTarget(null,TARGETS,{kind:'ACTIVITY'}),null);
 assert.equal(activityTarget('5610A',TARGETS,{kind:'ACTIVITY'}),null,'a malformed code');
});

test('CRITERIA: the profile\'s 40 / 30 / 30, each fact its criterion; the activity only with a target',()=>{
 assert.deepEqual(PROFILE_CRITERIA.map(c=>[c.key,c.weight]),[['zone',40],['event',30],['activity',30]]);
 assert.deepEqual(autoCriteria(PROFILE_CRITERIA,{signalType:'new_site',activity:true}),{event:['event'],zone:['zone'],activity:['activity']});
 assert.deepEqual(autoCriteria(PROFILE_CRITERIA,{signalType:'new_site',activity:false}),{event:['event'],zone:['zone'],activity:[]});
 // Owner decision (7 Dec. 2026, table v2 + 70.10Z): new automatic proofs carry the rule V2; a V1 proof keeps its rule.
 assert.equal(AUTO_RULE,'OFFICIAL_NOTICE_V2');
});

test('JOURNAL: a system confirmation reads VERIFIED; « Pas pertinent » reads « to verify » again; no journal → the row as is',()=>{
 const sig={id:'s1',status:'PENDING_REVIEW'};
 assert.equal(withNoticeState([sig],[{signal_id:'s1',seq:1,action:'CONFIRMED',actor_kind:'SYSTEM',rule:AUTO_RULE}] as never)[0].status,'VERIFIED');
 assert.equal(withNoticeState([sig],[{signal_id:'s1',seq:1,action:'CONFIRMED',actor_kind:'SYSTEM'},{signal_id:'s1',seq:2,action:'REVOKED'}] as never)[0].status,'PENDING_REVIEW');
 assert.equal(withNoticeState([sig],[] as never)[0].status,'PENDING_REVIEW');
});

import {withSystemVerifier,isSystemVerifier} from '../src/autoverify/rules.ts';
import {departmentOf,establishmentsOf} from '../src/autoverify/run.ts';
import {scoreProspect} from '../src/domain/core.ts';
import {readFileSync} from 'node:fs';

test('SCORE: an automatic proof counts like a person\'s, read with the system\'s rule as verifier; anything else unchanged',()=>{
 const ev=(criterion:string,o:Record<string,unknown>={})=>({id:criterion,criterion,value:true,status:'VERIFIED',source_url:'https://www.bodacc.fr/x',excerpt:'Annonce officielle.',
  observed_at:'2026-12-04T00:00:00Z',verified_by:null,verification_method:'AUTO_OFFICIAL',verification_rule:AUTO_RULE,...o});
 const rows=[{id:'p',evidence:[ev('zone'),ev('event'),ev('activity')]}];
 const [p]=withSystemVerifier(rows);
 assert.ok(p.evidence.every(e=>(e as {verified_by:string}).verified_by==='system:OFFICIAL_NOTICE_V2'));// Owner decision (7 Dec. 2026): rule V2
 assert.equal(scoreProspect([...PROFILE_CRITERIA],p.evidence as never,NOW).score,100);
 assert.equal(scoreProspect([...PROFILE_CRITERIA],rows[0].evidence as never,NOW).score,0,'without the reader: not counted (core unchanged)');
 const none=[{id:'q',evidence:[ev('zone',{verification_method:'PERSON',verification_rule:null})]}];
 assert.equal(withSystemVerifier(none),none,'same array when no automatic proof');
 const forged=[{id:'r',evidence:[ev('zone',{status:'NOT_VERIFIED'}),ev('event',{verification_rule:'bad rule'})]}];
 assert.ok(withSystemVerifier(forged)[0].evidence.every(e=>!(e as {verified_by:string|null}).verified_by),'only a VERIFIED automatic proof with a valid rule');
 assert.equal(isSystemVerifier('system:OFFICIAL_NOTICE_V1'),true);assert.equal(isSystemVerifier('fc671477-63f7-46c6-b0ea-527916458e12'),false);
 assert.match(readFileSync(new URL('../src/ui/v2/prospects/model.ts',import.meta.url),'utf8'),/isSystemVerifier\(e\.verified_by\)&&e\.status==='VERIFIED'\?\(locale==='fr'\?'Vérifiée automatiquement'/);
});

test('REGISTER: establishments as the API gives them; complete only when every open one is listed; department from INSEE code',()=>{
 assert.equal(departmentOf('13001',null),'13');assert.equal(departmentOf('2A004','20000'),'2A');assert.equal(departmentOf('97411',null),'974');
 assert.equal(departmentOf(null,'75008'),'75');assert.equal(departmentOf(null,'20000'),null,'Corsica is never guessed from a postal code');
 const etab=(o:Record<string,unknown>)=>({est_siege:false,etat_administratif:'A',activite_principale:'55.10Z',code_postal:'13126',commune:'13111',libelle_commune:'VAUVENARGUES',...o});
 const two={matching_etablissements:[etab({est_siege:true,code_postal:'75008',commune:'75108',libelle_commune:'PARIS 8'}),etab({})],nombre_etablissements_ouverts:2};
 const r=establishmentsOf(two);
 assert.equal(r.complete,true);
 assert.deepEqual(r.establishments![1],{head_office:false,open:true,activity:'55.10Z',department:'13',commune:'VAUVENARGUES',postal_code:'13126'});
 assert.equal(establishmentsOf({...two,nombre_etablissements_ouverts:3}).complete,false,'one open establishment missing from the list');
 assert.equal(establishmentsOf({...two,nombre_etablissements_ouverts:undefined}).complete,false);
 assert.deepEqual(establishmentsOf({}),{establishments:null,complete:false});
 const c=categoryOf({event:'TRANSFERT',head_office:{department:'75',commune:'PARIS 8',postal_code:'75008'},zone:ZONE,main_activity:'55.10Z',...r});
 assert.equal(c.kind,'HEAD_OFFICE');
});

// Owner decision (7 Dec. 2026, demo 77): the real cases Q & P VOLTAIRE (851246116, BODACC B202602332358) and Q & P SUFFREN
// (893396119, B202602332357). The register's search by SIREN gives no list of establishments (matching_etablissements
// empty), so the list rule never fired; the head office itself is declared « 70.10Z — activités des sièges sociaux »
// while the main activity is 56.10A. → « bureaux / siège administratif », never the priority target « restaurants ».
test('HEAD OFFICE DECLARED 70.10Z, the real cases Q & P VOLTAIRE / SUFFREN: classed « bureaux », where the restaurant is never guessed',()=>{
 const P1={department:'75',commune:'PARIS',postal_code:'75001'};
 const real={event:'TRANSFERT' as const,head_office:P1,zone:{postal_codes:['75001']},main_activity:'56.10A',establishments:[] as Establishment[],complete:false};
 const c=categoryOf({...real,head_office_activity:'70.10Z'});
 assert.equal(c.kind,'HEAD_OFFICE');
 assert.equal(c.kind==='HEAD_OFFICE'&&c.main,null,'where the activity is carried on is not invented');
 assert.equal(c.kind==='HEAD_OFFICE'&&c.sentence,'Siège administratif transféré à Paris 1er (déclaré au registre en « activités des sièges sociaux » : l’activité principale n’y est pas exercée)');
 assert.ok(c.kind==='HEAD_OFFICE'&&c.sentence.length>=20&&c.sentence.length<=200,'the database accepts 20 to 200 characters');
 assert.equal(activityTarget('56.10A',TARGETS,c),'tertiaire');
 // Before the fix: the same register answer, without the head office's activity → the restaurant category (the bug).
 assert.equal(categoryOf(real).kind,'ACTIVITY');
});

test('HEAD OFFICE DECLARED 70.10Z never over-reaches: same activity, a holding, another event, another seat activity',()=>{
 const P1={department:'75',commune:'PARIS',postal_code:'75001'};
 const base={event:'TRANSFERT' as const,head_office:P1,zone:{postal_codes:['75001']},establishments:[] as Establishment[],complete:false};
 assert.equal(categoryOf({...base,main_activity:'70.10Z',head_office_activity:'70.10Z'}).kind,'ACTIVITY','a holding: its own activity (→ bureaux by its code)');
 assert.equal(categoryOf({...base,main_activity:'56.10A',head_office_activity:'56.10A'}).kind,'ACTIVITY','the restaurant is at the head office');
 assert.equal(categoryOf({...base,main_activity:'18.12Z',head_office_activity:'17.23Z'}).kind,'ACTIVITY','a production seat (paper), not an office');
 assert.equal(categoryOf({...base,event:'CREATION',main_activity:'56.10A',head_office_activity:'70.10Z'}).kind,'ACTIVITY');
 assert.equal(categoryOf({...base,main_activity:null,head_office_activity:'70.10Z'}).kind,'ACTIVITY','no main activity → never a guess');
 assert.equal(categoryOf({...base,main_activity:'56.10A',head_office_activity:null}).kind,'ACTIVITY');
 // The list rule, when the register gives a complete list, still names where the activity is carried on.
 const c=categoryOf({event:'TRANSFERT',head_office:HQ,zone:ZONE,main_activity:'55.10Z',establishments:[SEAT,HOTEL],complete:true,head_office_activity:'70.10Z'});
 assert.equal(c.kind==='HEAD_OFFICE'&&c.sentence,'Siège administratif transféré à Paris 8e (activité principale exercée à Vauvenargues, 13)');
});
