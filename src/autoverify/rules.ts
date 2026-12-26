// Vérification automatique officielle (migration 076, owner decisions of 7 Dec. 2026). Verifying a fact ≠ deciding to
// contact: the decision to contact stays human (nothing is ever sent). An official notice matched without ambiguity is
// verified by the system when ALL of these hold — the database checks them again (auto_verify_official_notice):
//  1. a BODACC notice carrying exactly the record's SIREN (the public event of that notice names the same company);
//  2. the register read live less than 24 h ago: active, a legal person;
//  3. rule 068: no opposition, not a sole trader, not ceased, status known;
//  4. the event is eligible for the client's trade (table v1, the events saved with its watch profile);
//  5. the head office (the NEW address for a move) lies in the zone saved with the project.
// Uncertain cases (a name-only match, a number read on a website, an observation without an official source) keep the
// one-click « Confirmer l'entreprise » (075).
//
// Pure functions only: the zone test, the real category of a moved head office, and which of the project's criteria each
// fact documents. No network, no database.
import type {Criterion} from '../domain/core.ts';
import {TABLE_RECLASS} from '../onboarding/target-table.ts';

// V2 (owner decision, 7 Dec. 2026): the table v2 reclassifications (bakeries → shops, distance selling → secondary) and the
// head office declared 70.10Z. A proof verified under V1 keeps its rule.
export const AUTO_RULE='OFFICIAL_NOTICE_V2';
export type EventKey='REPRISE'|'CEDANT'|'FUSION'|'TRANSFERT'|'ETABLISSEMENT'|'CREATION';
export type ProfileZone={departments?:readonly string[];communes?:readonly string[];postal_codes?:readonly string[]};
export type Place={department:string|null;commune:string|null;postal_code:string|null};
export type ProfileTarget={key:string;naf:readonly string[]};

// A commune as the zone stores it (same rule as src/onboarding/zone.ts foldCommune and prospectos_private.fold_commune).
export const foldCommune=(s:string)=>s.normalize('NFD').replace(/[̀-ͯ]/g,'').toLowerCase().replace(/[^a-z0-9]+/g,' ').trim();
// Paris, Lyon and Marseille are compared by arrondissement (postal code), like watch_preview (073).
const SPLIT=/^(75|69|13)$/;
const splitCity=(p:Place)=>!!p.department&&SPLIT.test(p.department)&&!!p.commune&&/^(paris|lyon|marseille)( \d+.*)?$/.test(foldCommune(p.commune));
export function inZone(zone:ProfileZone,p:Place):boolean{
 const deps=zone.departments??[],communes=zone.communes??[],cps=zone.postal_codes??[];
 if(p.department&&deps.includes(p.department))return true;
 if(p.postal_code&&cps.includes(p.postal_code))return true;
 if(splitCity(p))return false;
 return !!p.department&&!!p.commune&&communes.includes(`${p.department}|${foldCommune(p.commune)}`);
}

// « Paris 8e », « Lyon 3e », « Marseille 1er », else the commune as written.
const ord=(n:number)=>n===1?'1er':`${n}e`;
export function placeLabel(p:Place):string{
 const cp=p.postal_code??'';
 if(/^750\d\d$/.test(cp)&&+cp.slice(3)>=1&&+cp.slice(3)<=20)return `Paris ${ord(+cp.slice(3))}`;
 if(/^6900\d$/.test(cp)&&+cp.slice(4)>=1)return `Lyon ${ord(+cp.slice(4))}`;
 if(/^130(0[1-9]|1[0-6])$/.test(cp))return `Marseille ${ord(+cp.slice(3))}`;
 const name=(p.commune??'').trim();
 return name?name.toLowerCase().replace(/(^|[\s'’-])([a-zà-ÿ])/g,(_,a:string,b:string)=>a+b.toUpperCase()).replace(/-(Sur|Sous|Le|La|Les|En|De|Du|Des|Aux|Au|Lès|Lez|Et)-/g,s=>s.toLowerCase()):(p.department??'');
}

// The address a zone proof quotes (migrations 076, 080: « … — nouvelle adresse du siège : 75001 PARIS — dans la zone
// enregistrée du projet. »), said as a place (« Paris 1er »); null when the excerpt is not a zone proof.
const ZONE_PROOF=/(?:nouvelle adresse du siège|adresse) : (?:(\d{5}) )?(.*?) — dans la zone enregistrée du projet\.$/;
export function zoneProofPlace(excerpt:string|null|undefined):string|null{
 const m=ZONE_PROOF.exec((excerpt??'').trim());if(!m)return null;
 const cp=m[1]??null,commune=m[2]?.trim()||null;
 if(!cp&&!commune)return null;
 return placeLabel({department:cp?(cp.startsWith('97')?cp.slice(0,3):cp.slice(0,2)):null,commune,postal_code:cp});
}
// An establishment as the register gives it (only open ones count).
export type Establishment={head_office:boolean;open:boolean;activity:string|null}&Place;
// The real category of the company at its (new) head office (owner decision, 7 Dec. 2026 — reading (b), the zone rule
// unchanged): for a head-office move, when the company's main activity is carried on in an open establishment OUTSIDE the
// zone and the new address is only the head office (no other open establishment in the zone), the company is classed
// « bureaux / siège administratif » (a secondary target), not in its activity's category. The register's list of
// establishments decides; when it is missing or incomplete, the main activity's category is kept — never a guess.
//
// Fix (owner decision, 7 Dec. 2026, demo 77 — Q & P VOLTAIRE and Q & P SUFFREN): the register's search by SIREN gives NO
// list of establishments (matching_etablissements is always empty), so the rule above never fired (0 « bureaux » on 18).
// The register does give, for the head office itself, its declared activity: « 70.10Z — activités des sièges sociaux ».
// A moved head office declared 70.10Z while the company's main activity is another one is an administrative head office:
// the main activity is not carried on there. That is a register fact, not a guess. Where it is carried on is then unknown
// (main: null) — never invented.
export const HEAD_OFFICE_NAF='70.10Z';
export type Category={kind:'ACTIVITY'}|{kind:'HEAD_OFFICE';sentence:string;main:Place|null}|{kind:'DISTANCE_SELLING';label:string};
export function categoryOf(o:{event:EventKey;head_office:Place;zone:ProfileZone;main_activity:string|null;establishments:readonly Establishment[]|null;complete:boolean;head_office_activity?:string|null}):Category{
 const byList=categoryByEstablishments(o);
 if(byList.kind==='HEAD_OFFICE')return byList;
 if(o.event==='TRANSFERT'&&o.head_office_activity===HEAD_OFFICE_NAF&&!!o.main_activity&&o.main_activity!==HEAD_OFFICE_NAF)
  return {kind:'HEAD_OFFICE',main:null,sentence:`Siège administratif transféré à ${placeLabel(o.head_office)} (déclaré au registre en « activités des sièges sociaux » : l’activité principale n’y est pas exercée)`};
 // Table v2: distance selling is never a priority target.
 if(o.main_activity&&TABLE_RECLASS.secondary.naf.includes(o.main_activity))return {kind:'DISTANCE_SELLING',label:TABLE_RECLASS.secondary.label};
 return {kind:'ACTIVITY'};
}
function categoryByEstablishments(o:{event:EventKey;head_office:Place;zone:ProfileZone;main_activity:string|null;establishments:readonly Establishment[]|null;complete:boolean}):Category{
 if(o.event!=='TRANSFERT'||!o.establishments||!o.complete||!o.main_activity)return {kind:'ACTIVITY'};
 const open=o.establishments.filter(e=>e.open);
 const others=open.filter(e=>!e.head_office);
 if(others.some(e=>inZone(o.zone,e)))return {kind:'ACTIVITY'};
 const main=others.find(e=>e.activity===o.main_activity&&!inZone(o.zone,e));
 if(!main)return {kind:'ACTIVITY'};
 const where=main.department?`${placeLabel(main)}, ${main.department}`:placeLabel(main);
 return {kind:'HEAD_OFFICE',main:{department:main.department,commune:main.commune,postal_code:main.postal_code},
  sentence:`Siège administratif transféré à ${placeLabel(o.head_office)} (activité principale exercée à ${where})`};
}
// The office target of the trade table v1 (« bureaux et activités tertiaires »).
export const OFFICE_TARGET='tertiaire';
// « Toutes les sociétés »: saved without any code, or with the list of every activity (src/onboarding/preview-naf.ts).
const isOpen=(t:ProfileTarget)=>!t.naf.length||t.key==='toutes';
// Which of the client's targets the company belongs to — by its exact activity code only (owner decision: no code
// matching a target → no proof, never an approximate match). A head office only → the office target, when chosen.
export function activityTarget(naf:string|null,targets:readonly ProfileTarget[],category:Category):string|null{
 if(category.kind==='HEAD_OFFICE')return targets.some(t=>t.key===OFFICE_TARGET)?OFFICE_TARGET:null;
 if(!naf||!/^\d{2}\.\d{2}[A-Z]$/.test(naf))return null;
 // Table v2 (owner decision, 7 Dec. 2026), for every trade: only the listed targets, in the table's order, else « toutes ».
 const reclass=category.kind==='DISTANCE_SELLING'?TABLE_RECLASS.secondary:TABLE_RECLASS.shop.naf.includes(naf)?TABLE_RECLASS.shop:null;
 if(reclass)return reclass.targets.find(k=>targets.some(t=>t.key===k))??targets.find(isOpen)?.key??null;
 const hit=targets.find(t=>t.naf.length?t.naf.some(p=>naf.startsWith(p)):false)??targets.find(t=>!t.naf.length);
 return hit?.key??null;
}

// The criteria of a watch profile, confirmed ONCE by the client when it validates its target (C1): the zone, the event
// useful to its trade, the activity among its targets — 40 / 30 / 30 (owner decision, 6 Dec. 2026, demo A).
export const PROFILE_CRITERIA:readonly Criterion[]=Object.freeze([
 {key:'zone',label:'Dans votre zone',weight:40},
 {key:'event',label:'Événement utile à votre métier',weight:30},
 {key:'activity',label:'Activité dans vos cibles',weight:30},
] as Criterion[]);

// Which of the project's criteria each fact documents. Deterministic, never a guess:
//  - the profile's own criteria (zone / event / activity);
//  - otherwise a « need » criterion listing the signal's type, or the default « commercial signal » → the event;
//    a location-only criterion → the zone; a category-only criterion → the activity; both → zone AND activity;
//    the default « target fit » → zone AND activity.
export function autoCriteria(criteria:readonly Criterion[],f:{signalType:string;activity:boolean}):{event:string[];zone:string[];activity:string[]}{
 const out={event:[] as string[],zone:[] as string[],activity:[] as string[]};
 for(const c of criteria){
  const r=c.rules;
  if(c.key==='event'&&!r){out.event.push(c.key);continue}
  if(c.key==='zone'&&!r){out.zone.push(c.key);continue}
  if(c.key==='activity'&&!r){if(f.activity)out.activity.push(c.key);continue}
  if(!r){if(c.key==='commercial_signal')out.event.push(c.key);else if(c.key==='target_fit'&&f.activity)out.activity.push(c.key);continue}
  if(r.type==='need_fit'){if(r.config.signals.includes(f.signalType))out.event.push(c.key);continue}
  const loc=r.config.locations?.length??0,cat=r.config.categories?.length??0;
  if(loc&&!cat)out.zone.push(c.key);
  else if(cat&&f.activity)out.activity.push(c.key);
 }
 return out;
}

// An automatic proof has no person in verified_by (the database forbids it). The score (src/domain/core.ts, unchanged)
// counts a VERIFIED proof only with a verifier: the reader names the system's rule as the verifier, « system:<rule> »,
// so the proof counts exactly like a person's — and the screen says « vérifiée automatiquement ». Nothing else changes;
// the same array is returned when there is no automatic proof.
export const SYSTEM_VERIFIER_PREFIX='system:';
type Ev={status:string;verified_by?:string|null;verification_method?:string|null;verification_rule?:string|null};
export function withSystemVerifier<P extends {evidence?:readonly unknown[]|null}>(prospects:P[]):P[]{
 const auto=(e:Ev)=>e.verification_method==='AUTO_OFFICIAL'&&e.status==='VERIFIED'&&!e.verified_by&&/^[A-Z0-9_]{1,40}$/.test(e.verification_rule??'');
 if(!prospects.some(p=>(p.evidence??[]).some(e=>auto(e as Ev))))return prospects;
 return prospects.map(p=>({...p,evidence:(p.evidence??[]).map(e=>auto(e as Ev)?{...(e as Ev),verified_by:SYSTEM_VERIFIER_PREFIX+(e as Ev).verification_rule}:e)}));
}
export const isSystemVerifier=(v:string|null|undefined)=>!!v&&v.startsWith(SYSTEM_VERIFIER_PREFIX);
