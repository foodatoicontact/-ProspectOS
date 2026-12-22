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
import {estimateFit,type EstimateLine,type FitEstimate} from '../../../domain/fit-estimate.ts';
import {fitDisplay,type FitDisplay} from '../../../domain/score-display.ts';
import {safeLink,type Criterion,type Evidence,type Prospect,type scoreProspect} from '../../../domain/core.ts';
import {hasVerifiedCopy,reviewSummaryReady,unreviewedContrary} from '../../../components/evidence-verification.ts';
import type {ReviewSummary} from '../../../components/evidence-presentation.ts';
import {statusLabel,evidenceStatusLabel,declaredValueLabel} from '../../../i18n/labels.ts';
import type {Locale} from '../../../i18n/locale.ts';
import {maskContacts} from '../../../domain/contact-mask.ts';
import {isSystemVerifier} from '../../../autoverify/rules.ts';
import {MIN_SAMPLE} from '../../../domain/feedback.ts';

export type FitKind='verified'|'estimated'|'document';
export type FitBadge={kind:FitKind;label:string;hint:string|null};
// opposed: the register says the company refused prospecting (migration 063, prospects.registry_opposition_at) — the row
// stays for the team that added it, marked; its contact tools are off.
export type ProspectRow={id:string;name:string;initial:string;place:string|null;status:string;statusLabel:string;fit:FitBadge;opposed:boolean;next:RowNext};
// PR D1 (owner decision, 5 Dec. 2026): a record without a SIREN is a company nobody identified in the registers — its
// opposition to prospecting cannot be checked, so no message, letter or phone until it is identified (PR D2).
export const isUnidentified=(p:Prospect)=>!/^\d{9}$/.test(String((p as Prospect&{siren?:string|null}).siren??''));
export const isRegistryOpposed=(p:Prospect)=>!!(p as Prospect&{registry_opposition_at?:string|null}).registry_opposition_at;
// Migration 068 (owner decision, 6 Dec. 2026): the register's exclusion carries its reason; registry_opposition_at follows
// it for every reason, so the contact tools stay off whatever the reason. The label says which one.
export type RegistryExclusion='OPPOSED'|'SOLE_TRADER'|'CEASED'|'UNKNOWN_STATUS';
const EXCLUSION_LABEL:Record<Locale,Record<RegistryExclusion,[string,string]>>={
 fr:{OPPOSED:['Opposition au registre','Le registre indique que cette entreprise a refusé la prospection commerciale. Sa fiche reste visible pour vous, mais ProspectOS ne prépare aucun message et ne la surveille pas.'],
  SOLE_TRADER:['Entreprise individuelle','Le registre indique une entreprise individuelle : jamais un prospect. Sa fiche reste visible pour vous, mais ProspectOS ne prépare aucun message et ne la surveille pas.'],
  CEASED:['Entreprise cessée','Le registre indique que cette entreprise a cessé son activité. Sa fiche reste visible pour vous, mais ProspectOS ne prépare aucun message et ne la surveille pas.'],
  UNKNOWN_STATUS:['Statut inconnu au registre','Le registre ne confirme pas que cette entreprise est active. Sa fiche reste visible pour vous, mais ProspectOS ne prépare aucun message et ne la surveille pas.']},
 en:{OPPOSED:['Opposed to prospecting (register)','The register says this company refused commercial prospecting. Its record stays here for you, but ProspectOS prepares no message for it and does not monitor it.'],
  SOLE_TRADER:['Sole trader','The register lists a sole trader: never a prospect. Its record stays here for you, but ProspectOS prepares no message for it and does not monitor it.'],
  CEASED:['Ceased trading','The register says this company ceased trading. Its record stays here for you, but ProspectOS prepares no message for it and does not monitor it.'],
  UNKNOWN_STATUS:['Status unknown (register)','The register does not confirm this company is active. Its record stays here for you, but ProspectOS prepares no message for it and does not monitor it.']}};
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
// Owner decision (22 Dec. 2026): a row says one sentence and one action, instead of three labels (« À analyser »,
// « À documenter », « Aucune inf… ») that never said what to do. The sentence is a fact of the record, never a promise:
// the register's exclusion first, then what the person already did, then whether the company is identified, then how it
// matches the target. Display only: opening the record stays the one thing the row does.
export type RowNext={kind:'excluded'|'done'|'identify'|'off'|'call';text:string;action:string};
const NEXT:Record<Locale,{open:string;call:string;identify:string;excluded:string;unidentified:string;pageTitle:string;done:Record<string,string>}>={
 fr:{open:'Ouvrir',call:'Préparer l’appel',identify:'Confirmer l’entreprise',excluded:'à ne pas appeler.',unidentified:'À confirmer au registre avant d’appeler.',
  pageTitle:'Titre d’une page web : l’entreprise reste à confirmer.',
  done:{'Contacté':'Contactée, réponse attendue.','Réponse':'A répondu : à rappeler.','Intéressé':'Intéressée : rendez-vous à proposer.',RDV:'Rendez-vous pris.','Gagné':'Cliente.','Perdu':'Affaire perdue.','Ignoré':'Mise de côté.'}},
 en:{open:'Open',call:'Prepare the call',identify:'Confirm the company',excluded:'do not call.',unidentified:'To confirm in the register before calling.',
  pageTitle:'Title of a web page: the company is still to confirm.',
  done:{'Contacté':'Contacted, waiting for a reply.','Réponse':'Replied: call back.','Intéressé':'Interested: suggest a meeting.',RDV:'Meeting booked.','Gagné':'Customer.','Perdu':'Lost.','Ignoré':'Set aside.'}},
};
// How the company matches the target, in one sentence. « Correspond » needs verified facts; anything resting on sources to
// check or on the person's own declarations only « semble » to match; nothing known = to check. Never a figure.
export type Match={kind:'full'|'so_far'|'partial'|'off'|'seems'|'unknown';text:string};
const MATCH:Record<Locale,Record<Match['kind'],string>>={
 fr:{full:'Correspond à votre cible.',so_far:'Correspond à votre cible sur ce qui est vérifié.',partial:'Correspond en partie à votre cible.',off:'Ne correspond pas à votre cible.',
  seems:'Semble correspondre à votre cible.',unknown:'Correspondance avec votre cible à vérifier.'},
 en:{full:'Matches your target.',so_far:'Matches your target on what is verified.',partial:'Partly matches your target.',off:'Does not match your target.',
  seems:'Seems to match your target.',unknown:'Match with your target to check.'},
};
export function matchOf(f:FitDisplay,e:FitEstimate,locale:Locale):Match{
 const states=e.verified.breakdown.map(b=>b.state),is=(s:string)=>states.includes(s as never);
 const kind:Match['kind']=f.kind==='verified'
  ?!is('TRUE')?(is('FALSE')?'off':'unknown'):is('FALSE')||is('CONFLICT')?'partial':is('UNKNOWN')?'so_far':'full'
  :e.estimated.score>0?'seems':'unknown';
 return {kind,text:MATCH[locale][kind]};
}
// A name read from a page's title (« Commande en ligne … | Resto Drive »): said as such while the company is not confirmed.
// The stored name is shown as it is — never shortened into a company name nobody checked.
const looksLikePageTitle=(name:string)=>/\s\|\s/.test(name);
export function rowNext(p:Prospect,match:Match,locale:Locale):RowNext{
 const t=NEXT[locale];const out=registryExclusionOf(p,locale);
 if(out)return {kind:'excluded',text:`${out.label}${locale==='fr'?'\u00a0: ':': '}${t.excluded}`,action:t.open};
 const done=t.done[p.status];
 if(done)return {kind:'done',text:done,action:t.open};
 if(isUnidentified(p))return {kind:'identify',text:looksLikePageTitle(p.name)?t.pageTitle:t.unidentified,action:t.identify};
 return match.kind==='off'?{kind:'off',text:match.text,action:t.open}:{kind:'call',text:match.text,action:t.call};
}
// « Ce qui produit des réponses » needs MIN_SAMPLE contacts to say anything: under it, the panel is not shown at all
// (owner decision, 22 Dec. 2026: with two prospects it only took room). Every status reached after a contact counts.
const CONTACTED=['Contacté','Réponse','Intéressé','RDV','Gagné','Perdu'];
export const enoughContacts=(prospects:readonly {status:string}[]):boolean=>prospects.filter(p=>CONTACTED.includes(p.status)).length>=MIN_SAMPLE;

const initialOf=(name:string)=>(name.trim()[0]??'?').toUpperCase();

// One row per prospect the legacy list shows (same `visible` array: same search, same status filter, same order).
export function prospectRows(visible:readonly Prospect[],criteria:Criterion[],locale:Locale,now:Date):ProspectRow[]{
 return visible.map(p=>{const e=estimateFit(criteria,p.evidence,now),fit=fitBadge(fitDisplay(e),e,locale);
  return {id:p.id,name:p.name,initial:initialOf(p.name),place:p.city?.trim()||null,status:p.status,statusLabel:statusLabel(p.status,locale),opposed:isRegistryOpposed(p),fit,next:rowNext(p,matchOf(fitDisplay(e),e,locale),locale)}});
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
  href:basis==='declared'?null:safeLink(e.source_url),date:e.observed_at.slice(0,10),statusLabel:isSystemVerifier(e.verified_by)&&e.status==='VERIFIED'?(locale==='fr'?'Vérifiée automatiquement':'Verified automatically'):evidenceStatusLabel(e.status,e.verified_by,locale),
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
 const fr=locale==='fr';
 return [
  ...(intent?[{label:fr?'Moment d’appeler, signaux vérifiés':'Time to call, verified signals',value:`${intent.score}/100`},
   {label:fr?'Moment d’appeler, estimé':'Time to call, estimated',value:intent.estimated.score>intent.score?`${intent.estimated.score}/100`:'—'}]:[]),
  {label:fr?'Correspondance vérifiée':'Verified match',value:fit.verified===null?(fr?'non établi':'not established'):`${fit.verified}/100`},
  {label:fr?'Correspondance estimée':'Estimated match',value:fit.kind==='estimated'?`${fit.main}/100`:'—'},
  {label:fr?'Sources à vérifier':'Sources to check',value:fit.toVerify?`${fit.toVerify} (${fit.toVerifyPoints} pt)`:'0'},
  {label:fr?'Couverture des preuves':'Evidence coverage',value:`${scored.coverage}%`},
  {label:fr?'Score vérifié':'Verified score',value:`${scored.score}/100`},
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

// The engine's own word for a criterion (scoreProspect), said in plain words in « Chiffres du moteur ».
const ENGINE_STATE:Record<Locale,Record<string,string>>={fr:{TRUE:'rempli',FALSE:'non rempli',CONFLICT:'contradictoire',UNKNOWN:'non documenté'},en:{TRUE:'met',FALSE:'not met',CONFLICT:'contradictory',UNKNOWN:'not documented'}};
export const engineStateLabel=(state:string,locale:Locale):string=>ENGINE_STATE[locale][state]??state;

// The evidence is folded on the sheet: its heading says how many proposals wait for a person. The summary of another
// prospect (the previous sheet, until its observations are loaded) counts for nothing.
export function pendingChecks(summary:ReviewSummary,prospectId:string):number{
 if(!reviewSummaryReady(summary,prospectId))return 0;
 return Object.values(summary.criteria).reduce((n,c)=>n+c.pending,0);
}
