// Owner decisions (12 Dec. 2026) — audit of the « Pourquoi cette recommandation ? » panel (Q & P VOLTAIRE, demo 77):
//  1. « Ce qui manque pour décider » lists the FIT profile's missing criteria only — never an explanation's unknown
//     (« Pertinence géographique non établie… » next to « Dans votre zone · Vérifié »);
//  2. a project with a watch profile is judged on THE PROFILE'S zone, always over an older target's locations (icps);
//  3. the panel says the facts in the client's words, the hypothesis apart, and what stays to verify;
//  4. (table v3 — tests/onboarding-target-table.test.ts).
import test from 'node:test';
import assert from 'node:assert/strict';
import {buildOpportunity,type NbaSignal,type NbaInput} from '../src/nba/engine.ts';
import {profileGeoOf} from '../src/nba/profile-zone.ts';
import {PROFILE_CRITERIA,zoneProofPlace} from '../src/autoverify/rules.ts';
import {cardOf,type TodayRow} from '../src/nba/today.ts';
import {v2CardOf,PANEL_TEXT} from '../src/ui/v2/today/model.ts';

const NOW=new Date('2026-12-12T12:00:00Z');
const URL1='https://www.bodacc.fr/pages/annonces-commerciales-detail/?q.id=id:B202602332358';
const notice=(o:Partial<NbaSignal>={}):NbaSignal=>({id:'s1',signal_type:'new_site',status:'VERIFIED',title:'Modifications diverses — EXEMPLE',
 excerpt:'Modifications diverses — Transfert du siège social.',source_url:URL1,source_domain:'www.bodacc.fr',source_type:'legal_announcement',confidence:0.9,
 event_date:'2026-12-09',published_at:null,observed_at:NOW.toISOString(),matched_terms:[],provider:'bodacc',...o} as NbaSignal);
const dept=(d:string)=>({location:{departments:[d]}});
// The demo 77 profile, abridged: the 77, a few communes around, some Paris arrondissements.
const ZONE={departments:['77'],communes:['93|drancy','94|vincennes'],postal_codes:['75001','75011']};
const ZONE_PROOF='Annonce officielle BODACC du 09/12/2026 — nouvelle adresse du siège : 75001 PARIS — dans la zone enregistrée du projet.';
const proof=(url=URL1,excerpt=ZONE_PROOF)=>({id:'e1',criterion:'zone',supports:true,status:'VERIFIED',source_url:url,excerpt,verified_by:'system:OFFICIAL_NOTICE_V2'});

test('the zone proof says its address in plain words; anything else is not a zone proof',()=>{
 assert.equal(zoneProofPlace(ZONE_PROOF),'Paris 1er');
 assert.equal(zoneProofPlace('Annonce officielle BODACC du 01/12/2026 — adresse : 77700 SERRIS — dans la zone enregistrée du projet.'),'Serris');
 assert.equal(zoneProofPlace('Registre national des entreprises — SIREN 123456789 — activité principale (code NAF) : 56.10A'),null);
 assert.equal(zoneProofPlace(null),null);
});

test('profile zone — the notice\'s own zone proof decides; else the signal\'s place against the profile, never presumed',()=>{
 const {zone,geo}=profileGeoOf(ZONE,[proof()]);
 assert.deepEqual(zone.labels,['votre zone']);
 assert.deepEqual(geo(notice({raw_metadata:dept('75')})),{relevance:'MATCH',place:'Paris 1er',reason:'in_scope'},'the proof of THIS notice');
 const other=profileGeoOf(ZONE,[]).geo;
 assert.equal(other(notice({raw_metadata:dept('77')})).relevance,'MATCH','a department of the zone');
 assert.equal(other(notice({raw_metadata:dept('75')})).relevance,'UNKNOWN','Paris without its arrondissement: not precise enough');
 assert.equal(other(notice({raw_metadata:dept('75')})).reason,'insufficient_precision');
 assert.equal(other(notice({raw_metadata:dept('13')})).relevance,'MISMATCH','a department where the zone holds nothing');
 assert.equal(other(notice({raw_metadata:dept('93')})).relevance,'UNKNOWN','the zone holds a commune of the 93: the department alone does not say');
 assert.equal(other(notice({raw_metadata:{geo:{country:'FR',admin_area_level_2:'FR-93',locality:'Drancy'}}})).relevance,'MATCH');
 assert.equal(other(notice({raw_metadata:{geo:{country:'FR',admin_area_level_2:'FR-93',locality:'Bobigny'}}})).relevance,'MISMATCH');
 assert.equal(other(notice({raw_metadata:{}})).reason,'place_unknown');
 // A proof of ANOTHER notice, or a revoked one (not VERIFIED), proves nothing for this one.
 assert.equal(profileGeoOf(ZONE,[proof('https://www.bodacc.fr/x')]).geo(notice({raw_metadata:dept('75')})).relevance,'UNKNOWN');
 assert.equal(profileGeoOf(ZONE,[{...proof(),status:'REJECTED'}]).geo(notice({raw_metadata:dept('75')})).relevance,'UNKNOWN');
});

const input=(o:Partial<NbaInput&{profileZone:unknown;tradeEvents:string[]}>={})=>({prospect:{id:'p1',project_id:'pr1',name:'Q & P VOLTAIRE',status:'Nouveau'},
 criteria:[...PROFILE_CRITERIA],evidence:[proof()],signals:[notice({raw_metadata:dept('75')})],publicContent:[],profile:null,now:NOW,
 tradeEvents:['TRANSFERT'],profileZone:ZONE,...o}) as never;

test('engine — with a profile, the place is « dans votre zone », never « non établie » next to the zone proof',()=>{
 const o=buildOpportunity(input());
 const texts=[...o.explanation.why_now,...o.explanation.unknown].map(s=>s.text);
 assert.ok(texts.includes('Lieu du signal : Paris 1er, dans votre zone.'),texts.join(' | '));
 assert.ok(!texts.some(t=>/Pertinence géographique non établie/.test(t)));
 assert.equal(o.primary?.kind==='signal'&&o.primary.geo_relevance,'MATCH');
 // Without the profile (as before this change), the same data says the zone is not defined.
 const before=buildOpportunity(input({profileZone:null}));
 assert.ok(before.explanation.unknown.some(s=>/votre cible ne définit pas de zone exploitable/.test(s.text)));
});

test('guard (owner, 12 Dec. 2026) — the profile\'s zone ALWAYS wins over an older target\'s locations',()=>{
 // An older target (icps) written by a person, in the Bouches-du-Rhône; the watch profile says the 77.
 const old=[{key:'target_fit',label:'Restaurants des Bouches-du-Rhône',weight:100,rules:{type:'target_fit',config:{locations:['Bouches-du-Rhône']}}}] as never;
 const in13=notice({raw_metadata:dept('13')}),in77=notice({raw_metadata:dept('77')});
 const legacy=(s:NbaSignal)=>buildOpportunity(input({criteria:old,evidence:[],signals:[s],profileZone:null}));
 const profiled=(s:NbaSignal)=>buildOpportunity(input({criteria:old,evidence:[],signals:[s]}));
 const geoOf=(o:ReturnType<typeof buildOpportunity>)=>o.primary?.kind==='signal'?o.primary.geo_relevance:null;
 assert.equal(geoOf(legacy(in13)),'MATCH','without a profile: the older target decides (unchanged)');
 // With a profile: the 13 is out of ITS zone, whatever icps says — the signal no longer counts, and the panel says why.
 const out=profiled(in13);
 assert.equal(out.primary,null,'an out-of-zone signal is never the reason to act');
 assert.ok(out.explanation.why_now.some(s=>/hors de votre zone : il ne compte pas pour votre cible/.test(s.text)),out.explanation.why_now.map(s=>s.text).join(' | '));
 assert.equal(geoOf(profiled(in77)),'MATCH');
});

// A stored row of the demo, as the Today screen reads it.
const row=(o:Partial<TodayRow>={}):TodayRow=>({id:'r1',prospect_id:'p1',recommended_action:'CONTACT',rule:'CONTACT_SIGNAL',state:'PENDING',opportunity_score:80,fit_score:100,
 fit_basis:'verified',intent_score:40,timing_score:90,freshness_score:90,evidence_quality_score:90,primary_kind:'signal',primary_signal_type:'TRANSFERT_SIEGE',
 primary_evidence_status:'VERIFIED',signal_age_days:3,primary_detail:{signal_id:'s1',geo_relevance:'UNKNOWN',place:'Paris'},
 scores:{fit:{profile:{state:'SUFFICIENT',coverage:100,supporting:PROFILE_CRITERIA.map(c=>c.label),missing:[],verified_supporting:PROFILE_CRITERIA.map(c=>c.label)}}},target:null,
 explanation:{why_this_account:[],why_now:[{kind:'fact',text:'Transfert de siège : « modification survenue sur l’adresse du siège ».',refs:[{kind:'signal',id:'s1',source_url:URL1}]}],
  why_this_action:[],inferred:[],unknown:[{kind:'unknown',text:'Pertinence géographique non établie : votre cible ne définit pas de zone exploitable.',refs:[]},
   {kind:'unknown',text:'Personne cible inconnue : aucune source fiable ne la nomme.',refs:[]}]},
 computed_at:'2026-12-12T08:00:00Z',prospects:{name:'Q & P VOLTAIRE'},
 lead:{naf:'56.10A',trade_key:'securite-incendie',verified_at:'2026-12-09T20:00:00Z',place:'Paris 1er'},...o} as TodayRow);

test('missing — a row with a FIT profile lists its missing criteria only (the 19 cards of demo 77); old rows keep their reading',()=>{
 assert.deepEqual(cardOf(row()).details.missing,[]);
 assert.deepEqual(cardOf(row({scores:{fit:{profile:{state:'INCOMPLETE',coverage:70,supporting:['Dans votre zone'],missing:['Activité dans vos cibles']}}}} as never)).details.missing,['Activité dans vos cibles']);
 // Before v1.3 (no profile): what the explanation says is unknown about the target, as before.
 assert.deepEqual(cardOf(row({scores:null})).details.missing,['Pertinence géographique non établie : votre cible ne définit pas de zone exploitable.']);
});

test('guard (owner, 12 Dec. 2026) — the panel says the facts in the client\'s words, the hypothesis apart, and what stays to verify',()=>{
 const card=v2CardOf(cardOf(row()),row(),'fr');
 const fav=card.level2.favourableItems.map(f=>({text:f.text??f.label,basis:f.basis}));
 assert.deepEqual(fav,[
  {text:'Adresse du siège (annonce officielle) : Paris 1er — dans votre zone',basis:'verified'},
  {text:'Événement officiel : transfert de siège',basis:'verified'},
  {text:'Ce type d’événement intéresse souvent votre métier',basis:'note'},
  {text:'Activité (registre officiel) : Restauration traditionnelle — dans vos cibles',basis:'verified'},
 ]);
 assert.deepEqual(card.level2.missingItems.map(m=>({text:m.text??m.label,basis:m.basis})),[{text:'Reste à vérifier : le besoin réel et le bon interlocuteur',basis:'note'}]);
 // Criterion labels are kept underneath (the declaration form compares them); the words shown carry no internal jargon.
 assert.deepEqual([...new Set(card.level2.favourableItems.map(f=>f.label))],PROFILE_CRITERIA.map(c=>c.label));
 const shown=[...card.level2.favourableItems,...card.level2.missingItems].map(f=>f.text??f.label).join(' | ');
 assert.doesNotMatch(shown,/hypoth|table métier|BODACC|NAF|INSEE|Pertinence géographique|non établie/i);
 assert.equal(PANEL_TEXT.eventNote,'Ce type d’événement intéresse souvent votre métier');
 // Without a lead (no profile, or not a move), the panel is unchanged.
 const plain=v2CardOf(cardOf(row({lead:undefined,primary_signal_type:'NEW_LOCATION'})),row({lead:undefined,primary_signal_type:'NEW_LOCATION'}),'fr');
 assert.deepEqual(plain.level2.favourableItems.map(f=>f.text),[undefined,undefined,undefined]);
 assert.deepEqual(plain.level2.missingItems,[]);
});

// The two shapes of the 26 recommendations of demo 77 (12 Dec. 2026, read in production): 19 « à contacter », each with the
// zone proof of its own notice (Paris by arrondissement, Serris, Alfortville…); 7 « à surveiller », Paris without its
// arrondissement and no proof yet. Neither changes action with the profile's zone; only the place sentence changes.
test('measure shapes — a proven lead keeps CONTACT, an unproven Paris notice keeps its WATCH rule',()=>{
 const verified=PROFILE_CRITERIA.map((c,i)=>({id:`e${i}`,criterion:c.key,value:true,observed_at:'2026-12-09T20:00:00Z',status:'VERIFIED',verified_by:'system:OFFICIAL_NOTICE_V2',verification_method:'AUTO_OFFICIAL',
  source_url:c.key==='zone'?URL1:'https://annuaire-entreprises.data.gouv.fr/entreprise/123456789',excerpt:c.key==='zone'?ZONE_PROOF:'Registre national des entreprises',created_at:'2026-12-09T20:00:00Z'}));
 const lead=input({evidence:verified as never});
 const [before,after]=[buildOpportunity({...lead,profileZone:null}),buildOpportunity(lead)];
 assert.equal(before.recommended_action,'CONTACT');assert.equal(after.recommended_action,'CONTACT');assert.equal(after.rule,before.rule);
 const watch=input({evidence:[]});
 const [wb,wa]=[buildOpportunity({...watch,profileZone:null}),buildOpportunity(watch)];
 assert.equal(wa.recommended_action,wb.recommended_action);assert.equal(wa.rule,wb.rule);assert.equal(wa.rule,'UNKNOWN_FIT_FRESH_SIGNAL');
 assert.ok(wa.explanation.unknown.some(s=>/n’est pas assez précis pour votre zone/.test(s.text)),'Paris without arrondissement: said not precise enough');
});

// Owner decision (12 Dec. 2026): with a watch profile the engine is v1.5, so the rows written before the profile zone was
// read are re-stated (the fingerprint starts with the version) — same action, new reasons.
test('profile zone: its own version re-states the reasons; projects without a profile keep theirs',async()=>{
 const {PROFILE_ZONE_VERSION}=await import('../src/nba/profile-zone.ts');
 const {TRADE_EVENT_V14}=await import('../src/nba/engine.ts');
 // Owner decision (12 Dec. 2026, A): domiciliation and the group rule re-state the same projects under v1.6.
 assert.equal(PROFILE_ZONE_VERSION,'nba-v1.6-2026-12');assert.notEqual(PROFILE_ZONE_VERSION,TRADE_EVENT_V14.version);
 const src=(await import('node:fs')).readFileSync(new URL('../src/nba/engine.ts',import.meta.url),'utf8');
 assert.match(src,/const config:NbaConfig=pz\?\{\.\.\.base,version:PROFILE_ZONE_VERSION\}:input\.tradeEvents\?\{\.\.\.base,version:TRADE_EVENT_V14\.version\}:base;/);
});
