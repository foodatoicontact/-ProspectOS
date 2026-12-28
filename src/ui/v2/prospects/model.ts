// Prospects 2.0 (UI-5A, docs/UI_V2.md) — presentation model only. It reads what app/page.tsx already computes for the
// legacy list and record (the visible prospects, scoreProspect, estimateFit, the ObservationsReview summary) and only
// re-says it in the v2 hierarchy: company → situation → signal / context → evidence → human action → details on demand.
// Nothing here scores, filters, saves or decides: no business rule changes.
//
// Three honesty rules carried by every label below:
//  - VERIFIED = a proof (a source a person checked);
//  - USER_DECLARED = what the person said, without a source: "Déclaré par vous", never "Vérifié", never green;
//  - INFERRED / NOT_VERIFIED = to check.
// A /100 never leads: the list says how the FIT is known (Vérifié / Estimé / À documenter), the numbers live in
// "Détails avancés" of the record.
import {type EstimateLine,type FitEstimate} from '../../../domain/fit-estimate.ts';
import {type FitDisplay} from '../../../domain/score-display.ts';
import {safeLink,type Criterion,type Evidence,type Prospect,type scoreProspect} from '../../../domain/core.ts';
import {hasVerifiedCopy,reviewSummaryReady,unreviewedContrary} from '../../../components/evidence-verification.ts';
import type {ReviewSummary} from '../../../components/evidence-presentation.ts';
import {statusLabel,evidenceStatusLabel,declaredValueLabel} from '../../../i18n/labels.ts';
import type {Locale} from '../../../i18n/locale.ts';
import {maskContacts} from '../../../domain/contact-mask.ts';
import {FICTIONAL,TO_IDENTIFY,isExampleUrl,isFictional} from '../../../domain/to-identify.ts';
import {FIND_PHONE_TEXT} from '../../../contact/maps.ts';
import {ANSWERED_STATUSES} from '../../../domain/feedback.ts';
import {isSystemVerifier} from '../../../autoverify/rules.ts';
import {capital,eventSince,movePlaces,reasonOf} from '../fresh.ts';

export type FitKind='verified'|'estimated'|'document';
export type FitBadge={kind:FitKind;label:string;hint:string|null};
// A company the register says refused prospecting (migration 063, prospects.registry_opposition_at) has no row: see setApart.
// Owner decisions (22-23 Dec. 2026): a card says who, why and what to do — the confirmed event and its date, the reason to
// call, or the one action really possible in the record. « À analyser » is only the value every record starts with: not shown.
// Owner request (27 Dec. 2026, one style): the event and its age as on Today, in the same words; the state only when it changes
// what there is to do next, in the words of the record (« Vous avez noté : contactée. »). No initial, no label in a box.
export type ProspectRow={id:string;name:string;place:string|null;status:string;noted:string|null;toIdentify:boolean;fictional:boolean;event:string|null;why:string|null;todo:string|null};
export type RowEvent={event:string;date:string|null;days?:number|null;move:string|null;why_now:string|null};
export type RowEvents=Record<string,RowEvent>;
// « Ce qui produit des réponses » (owner decision, 23 Dec. 2026): hidden as long as no company of the list has answered.
export const hasAnswers=(listed:readonly {status:string}[])=>listed.some(p=>(ANSWERED_STATUSES as readonly string[]).includes(p.status));
// The search of the list: the name on the screen, and the one the team typed when the register's name is shown instead
// (src/server/opposition.ts, shownNow) — « Pizzeria Exemple » still finds the company.
export const matchesName=(p:Prospect&{stored_name?:string},query:string):boolean=>{const q=query.trim().toLowerCase();return [p.name,p.stored_name??''].some(n=>n.toLowerCase().includes(q))};
// The label of a company without a name, in the language of the screen (the server says it in French).
export const nameOf=(p:Pick<Prospect,'name'>,locale:Locale):string=>p.name===TO_IDENTIFY.fr?TO_IDENTIFY[locale]:p.name;
export const DEFAULT_STATUS='À analyser';
export const chosenStatus=(status:string,locale:Locale):string|null=>status===DEFAULT_STATUS?null:statusLabel(status,locale);
export const CALLED='Contacté';
// What the person noted, in the words of the buttons of the record, ready for « Vous avez noté : … ».
// « entreprise » is feminine: « intéressée », « gagnée », « perdue ».
const NOTED_FR:Record<string,string>={[CALLED]:'contactée','Intéressé':'intéressée','Gagné':'gagnée','Perdu':'perdue'};
export function notedWord(status:string,locale:Locale):string{
 const word=locale==='fr'&&NOTED_FR[status]?NOTED_FR[status]!:status===IGNORED_STATUS?(locale==='fr'?'Pas pour moi':'Not for me'):status===DEFAULT_STATUS?(locale==='fr'?'Pas encore contactée':'Not contacted yet'):statusLabel(status,locale);
 return /^[A-ZÀ-Ý]{2}/.test(word)?word:word[0]!.toLowerCase()+word.slice(1);
}
// On the list: « À analyser », « Qualifié » and « À contacter » all mean « to call », like every line without a note.
const TO_CALL:readonly string[]=[DEFAULT_STATUS,'Qualifié','À contacter'];
// PR D1 (owner decision, 5 Dec. 2026): a record without a SIREN is a company nobody identified in the registers — its
// opposition to prospecting cannot be checked, so no message, letter or phone until it is identified (PR D2).
export const isUnidentified=(p:Prospect)=>!/^\d{9}$/.test(String((p as Prospect&{siren?:string|null}).siren??''));
export const isRegistryOpposed=(p:Prospect)=>!!(p as Prospect&{registry_opposition_at?:string|null}).registry_opposition_at;
// Migration 068 (owner decision, 6 Dec. 2026): the register's exclusion carries its reason; registry_opposition_at follows
// it for every reason, so the contact tools stay off whatever the reason. The label says which one.
export type RegistryExclusion='OPPOSED'|'SOLE_TRADER'|'CEASED'|'UNKNOWN_STATUS';
const EXCLUSION_LABEL:Record<Locale,Record<RegistryExclusion,[string,string]>>={
 fr:{OPPOSED:['Opposition au registre','Cette entreprise ne souhaite pas être prospectée.'],
  SOLE_TRADER:['Entreprise individuelle','C’est une entreprise individuelle : ProspectOS ne la propose pas.'],
  CEASED:['Entreprise cessée','Cette entreprise a cessé son activité.'],
  UNKNOWN_STATUS:['Statut inconnu au registre','Le registre ne confirme pas que cette entreprise est active.']},
 en:{OPPOSED:['Opposed to prospecting (register)','This company does not wish to be contacted for sales.'],
  SOLE_TRADER:['Sole trader','This is a sole trader: ProspectOS does not suggest it.'],
  CEASED:['Ceased trading','This company has ceased trading.'],
  UNKNOWN_STATUS:['Status unknown (register)','The register does not confirm this company is active.']}};
// Owner request (25 Dec. 2026): a company that refused prospecting leaves every list. One the team had added or worked on
// keeps its history, apart, with this one sentence and nothing to contact it with.
export const setApart=<T extends Prospect>(all:readonly T[]):{listed:T[];apart:T[]}=>({listed:all.filter(p=>!isRegistryOpposed(p)),apart:all.filter(isRegistryOpposed)});
// The statuses still offered for it: what follows the work already done, never a new contact.
export const apartStatuses=(statuses:readonly string[],current:string):string[]=>statuses.filter(s=>s===current||!['À contacter','Contacté'].includes(s));
// The CSV of the screen: the same columns as before, without the companies set apart.
export function prospectsCsv(all:readonly Prospect[],criteria:Criterion[],locale:Locale,score:typeof scoreProspect,toCsv:(rows:unknown[][])=>string):string{
 const head=locale==='fr'?['Nom','Ville','Statut','Score','Couverture','URL','Sources','À savoir']:['Name','City','Status','Score','Coverage','URL','Sources','Note'];
 return toCsv([head,...setApart(all).listed.map(p=>{const s=score(criteria,p.evidence);return [nameOf(p,locale),p.city,statusLabel(p.status,locale),s.score,s.coverage,p.website,p.evidence.map(e=>e.source_url).join(' | '),isFictional(p)?FICTIONAL[locale]:isUnidentified(p)?TO_IDENTIFY[locale]:'']})]);
}
export function registryExclusionOf(p:Prospect,locale:Locale):{label:string;note:string}|null{
 if(!isRegistryOpposed(p))return null;
 const r=(p as Prospect&{registry_exclusion?:string|null}).registry_exclusion;
 const [label,note]=EXCLUSION_LABEL[locale][(r&&r in EXCLUSION_LABEL[locale]?r:'OPPOSED') as RegistryExclusion];
 return {label,note};
}

const FIT_LABEL:Record<Locale,Record<FitKind,string>>={
 fr:{verified:'Vérifié',estimated:'Estimé',document:'À documenter'},
 en:{verified:'Verified',estimated:'Estimated',document:'To document'},
};
function plural(n:number,locale:Locale,fr:[string,string],en:[string,string]):string{
 const [one,many]=locale==='fr'?fr:en;return `${n} ${n===1?one:many}`;
}
// How the FIT is known, from the same display rule as the legacy badge (fitDisplay): nothing documented → "À documenter";
// sources still to check → "Estimé"; every counted source checked → "Vérifié". fitDisplay does not count a declaration
// (it has no source to check): when the person's own declarations are what make the estimate, the FIT is "Estimé —
// déclaré par vous", as Today says it (UI-4) — never "Vérifié". The hint says what is left in words, never as a score.
export function fitBadge(f:FitDisplay,e:FitEstimate,locale:Locale):FitBadge{
 const declared=e.estimated.breakdown.some(l=>l.declared===true&&l.points>0);
 const kind:FitKind=f.kind==='none'?(declared?'estimated':'document'):f.kind;
 const parts=[f.kind==='estimated'&&f.toVerify>0?plural(f.toVerify,locale,['source à vérifier','sources à vérifier'],['source to check','sources to check']):'',
  declared&&f.kind!=='verified'?(locale==='fr'?'déclaré par vous':'declared by you'):''].filter(Boolean);
 const hint=kind==='document'?(locale==='fr'?'Aucune information documentée':'Nothing documented yet'):parts.length?parts.join(' · '):null;
 return {kind,label:FIT_LABEL[locale][kind],hint};
}
const IDENTIFY:Record<Locale,string>={fr:'Identifier l’entreprise',en:'Identify the company'};
// A company nobody identified, found on a directory: its page is not the company's site, so it has no name to show yet
// (src/domain/shown-name.ts). Where it was found tells two of them apart.
const foundOn=(p:Prospect,locale:Locale):string|null=>{
 if(p.name!==TO_IDENTIFY.fr)return null;
 try{const host=new URL(p.website).hostname.replace(/^www\./,'');return locale==='fr'?`trouvée sur ${host}`:`found on ${host}`}catch{return null}
};
export const placeOf=(p:Prospect,locale:Locale):string|null=>[p.city?.trim(),foundOn(p,locale)].filter(Boolean).join(', ')||null;

// One row per prospect the legacy list shows (same `visible` array: same search, same status filter, same order).
// events: the confirmed events of the project (GET projects/:id/why-calls); null while they are read, when they cannot be,
// in the demo without an account and in English — the card then says nothing about them.
export function prospectRows(visible:readonly Prospect[],locale:Locale,events:RowEvents|null):ProspectRow[]{
 return visible.map(p=>{
  const e=events?.[p.id]??null,fictional=isFictional(p),toIdentify=isUnidentified(p)&&!fictional;
  const name=nameOf(p,locale);
  const places=e?movePlaces(e.move):null;
  return {id:p.id,name,place:places?capital(places):placeOf(p,locale),status:p.status,noted:TO_CALL.includes(p.status)?null:notedWord(p.status,locale),toIdentify,fictional,
   event:e?eventSince(e.event,e.days??null):null,why:reasonOf(e?.why_now??null),// An action only where there is one: not for an example, nor for a company the person already answered about.
   todo:events&&!e&&!fictional&&TO_CALL.includes(p.status)?(toIdentify?IDENTIFY[locale]:FIND_PHONE_TEXT[locale].label):null};
 });
}

// ── The record ─────────────────────────────────────────────────────────────────────────────────────────────────────
// How one ICP criterion is known. `verified`, `verified_false` and `contradicted` come from verified evidence only
// (scoreProspect); `declared` / `declared_false` from the person's own declarations; `to_verify` from sources found but
// not checked yet; `unknown` = nothing documented.
export type CriterionState='verified'|'verified_false'|'contradicted'|'declared'|'declared_false'|'to_verify'|'unknown';
export type EvidenceBasis='verified'|'declared'|'to_verify';
export type EvidenceItem={id:string;basis:EvidenceBasis;text:string;note:string|null;href:string|null;date:string;statusLabel:string;verifiable:boolean;evidence:Evidence};
export type CriterionView={key:string;label:string;weight:number;state:CriterionState;stateLabel:string;
 // The observations block of this criterion (ObservationsReview), when there is one: "Revoir les preuves" scrolls to it.
 reviewAnchor:string|null;pending:number;items:EvidenceItem[];
 // A proof pointing the other way that nobody reviewed yet, while the criterion already reads as settled: said on the
 // line (display only — the score counts verified proofs and is unchanged). Null when there is none.
 contraryLabel:string|null};
const CONTRARY_LABEL:Record<Locale,string>={fr:'Preuve contraire à relire',en:'Contrary evidence to review'};

const STATE_LABEL:Record<Locale,Record<CriterionState,string>>={
 fr:{verified:'Vérifié',verified_false:'Vérifié non rempli',contradicted:'Contradiction à revoir',declared:'Déclaré par vous',declared_false:'Déclaré non rempli par vous',
  to_verify:'À vérifier',unknown:'Non documenté'},
 en:{verified:'Verified',verified_false:'Verified not met',contradicted:'Contradiction to review',declared:'Declared by you',declared_false:'Declared not met by you',
  to_verify:'To check',unknown:'Not documented'},
};
export function criterionStateLabel(s:CriterionState,locale:Locale):string{return STATE_LABEL[locale][s]}

type Breakdown=ReturnType<typeof scoreProspect>['breakdown'][number];
function stateOf(b:Breakdown,line:EstimateLine|undefined,pending:boolean):CriterionState{
 if(b.state==='TRUE')return 'verified';
 if(b.state==='FALSE')return 'verified_false';
 if(b.state==='CONFLICT')return 'contradicted';
 if(line?.declared===true)return 'declared';
 if(line?.declared===false)return 'declared_false';
 if(pending||line?.state==='ESTIMATED'||line?.state==='TO_REVIEW'||line?.state==='FALSE')return 'to_verify';
 return 'unknown';
}
function itemOf(e:Evidence,locale:Locale,all:Evidence[]):EvidenceItem{
 const note=(e as Evidence&{note?:string|null}).note??null;
 const basis:EvidenceBasis=e.status==='VERIFIED'?'verified':e.status==='USER_DECLARED'?'declared':'to_verify';
 return {id:e.id,basis,text:basis==='declared'?declaredValueLabel(e.value,locale):maskContacts(e.excerpt),note:basis==='declared'&&note?note:null,
  href:basis==='declared'||isExampleUrl(e.source_url)?null:safeLink(e.source_url),date:e.observed_at.slice(0,10),statusLabel:isSystemVerifier(e.verified_by)&&e.status==='VERIFIED'?(locale==='fr'?'Vérifiée automatiquement':'Verified automatically'):evidenceStatusLabel(e.status,e.verified_by,locale),
  // Same rule as the legacy button: a source not verified yet, and not already verified elsewhere. A declaration has no source.
  verifiable:basis==='to_verify'&&!hasVerifiedCopy(e,all),evidence:e};
}
// One entry per ICP criterion, in the ICP order, with the same evidence the legacy "Pourquoi ce prospect ?" lists under
// it: once ObservationsReview has loaded, the rows it already shows (linked, or context not verified) are not repeated.
export function criteriaView(breakdown:Breakdown[],estimate:FitEstimate,summary:ReviewSummary,prospect:Prospect,locale:Locale):CriterionView[]{
 const ready=reviewSummaryReady(summary,prospect.id);
 return breakdown.map(b=>{
  const g=summary.criteria[b.key];
  const manual=ready?prospect.evidence.filter(e=>e.criterion===b.key&&!summary.linkedEvidenceIds.includes(e.id)&&(e.status==='VERIFIED'||!summary.contextEvidenceIds.includes(e.id))&&!hasVerifiedCopy(e,prospect.evidence)):[];
  const pending=b.state!=='TRUE'&&!!g&&g.pending>0;
  const state=stateOf(b,estimate.estimated.breakdown.find(l=>l.key===b.key),pending);
  return {key:b.key,label:b.label,weight:b.weight,state,stateLabel:STATE_LABEL[locale][state],reviewAnchor:g?.anchorId??null,pending:g?.pending??0,
   items:manual.map(e=>itemOf(e,locale,prospect.evidence)),contraryLabel:unreviewedContrary(b.state,b.key,prospect.evidence).length?CONTRARY_LABEL[locale]:null};
 });
}

// The proofs of a company set apart: every one kept on its record, read only. Not criteriaView: that one waits for the review
// blocks of the full record, which this record does not show.
export const keptEvidence=(prospect:Prospect,locale:Locale):EvidenceItem[]=>
 prospect.evidence.filter(e=>!hasVerifiedCopy(e,prospect.evidence)).map(e=>({...itemOf(e,locale,prospect.evidence),verifiable:false}));

// The situation in one sentence: how many criteria are verified, declared by the person, still to check or undocumented.
export function situationOf(view:CriterionView[],locale:Locale):string{
 const n=(s:CriterionState[])=>view.filter(v=>s.includes(v.state)).length;
 const verified=n(['verified','verified_false']),declared=n(['declared','declared_false']),check=n(['to_verify','contradicted']),unknown=n(['unknown']);
 const total=view.length;
 const parts=locale==='fr'
  ?[`${verified} critère${verified>1?'s':''} sur ${total} vérifié${verified>1?'s':''}`,declared?`${declared} déclaré${declared>1?'s':''} par vous`:'',check?`${check} à vérifier`:'',unknown?`${unknown} à documenter`:'']
  :[`${verified} of ${total} criteria verified`,declared?`${declared} declared by you`:'',check?`${check} to check`:'',unknown?`${unknown} to document`:''];
 return parts.filter(Boolean).join(' · ')+'.';
}

// Level 3 (on demand): the numbers the legacy record shows in its hero, for audit only.
// `intent`: the INTENT score SignalsPanel computes (legacy pill), moved here — no score sits in the context section.
export function advancedOf(scored:{score:number;coverage:number},fit:FitDisplay,locale:Locale,intent:{score:number;estimated:{score:number}}|null=null):{label:string;value:string}[]{
 const fr=locale==='fr',none=fr?'non établi':'not established';
 return [
  ...(intent?[{label:fr?'INTENT (signaux vérifiés)':'INTENT (verified signals)',value:`${intent.score}/100`},
   {label:fr?'INTENT estimé':'Estimated INTENT',value:intent.estimated.score>intent.score?`${intent.estimated.score}/100`:none}]:[]),
  {label:fr?'FIT vérifié':'Verified FIT',value:fit.verified===null?none:`${fit.verified}/100`},
  {label:fr?'FIT estimé':'Estimated FIT',value:fit.kind==='estimated'?`${fit.main}/100`:none},
  {label:fr?'Sources à vérifier':'Sources to check',value:fit.toVerify?`${fit.toVerify} (${fit.toVerifyPoints} pt)`:'0'},
  {label:fr?'Couverture des preuves':'Evidence coverage',value:`${scored.coverage}%`},
  {label:fr?'Score vérifié (scoreProspect)':'Verified score (scoreProspect)',value:`${scored.score}/100`},
 ];
}

// "Tous les statuts" is the working list: an ignored prospect leaves it (it stays in the project's memory, so Discovery
// never brings it back as new, and its history is kept). Choosing the "Ignoré" status shows them. Display only: the
// same `visible` array, never a write, never a status change.
export const IGNORED_STATUS='Ignoré';
export function workingList<T extends {status:string}>(visible:readonly T[],filter:string):{shown:T[];hiddenIgnored:number}{
 if(filter!=='Tous')return {shown:[...visible],hiddenIgnored:0};
 const shown=visible.filter(p=>p.status!==IGNORED_STATUS);
 return {shown,hiddenIgnored:visible.length-shown.length};
}

// The sentence above a draft. A draft built on a verified signal, public content or evidence is not « générique » even
// when it cites no evidence row (a signal is not an evidence row): the angle says what it relies on (demo video, 3 Dec. 2026).
export type OutreachDescriptionKey='outreach.noDraftDesc'|'outreach.withEvidenceDesc'|'outreach.genericDesc';
export function outreachDescriptionKey(draft:string,evidenceIds:readonly string[],angleType:string|null|undefined):OutreachDescriptionKey{
 if(!draft)return 'outreach.noDraftDesc';
 return evidenceIds.length||(angleType&&angleType!=='generic')?'outreach.withEvidenceDesc':'outreach.genericDesc';
}
