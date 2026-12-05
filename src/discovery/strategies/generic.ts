import type {Observation} from '../types.ts';
import type {Criterion} from '../../domain/core.ts';
import type {ObservationContext} from './restaurant.ts';
import {findContactChannelCriterion} from './contact-channel.ts';
import {findCommercialSignalCriterion,matchCommercialSignal} from './commercial-signal.ts';
import {findTargetFitCriterion,evaluateTargetFit,TARGET_FIT_DIMENSION_LABELS} from './target-fit.ts';
import {findNeedFitCriterion,matchNeedFitSignal,evaluateNeedFit} from './need-fit.ts';
import {lineKind,rejectionReason} from './match-context.ts';
import {extractIcpConceptProposals} from './icp-concepts.ts';
import {extractIntentObservation,intentLayerUnderstands} from './icp-intents.ts';
import {officialAddressIn} from './address.ts';
import {PHONE_PUBLISHED,PHONE_PUBLISHED_CLAIM,WHATSAPP_RE} from '../../domain/contact-mask.ts';
import {eventDateIn,isHistorical,isResolved,negatedBefore,eventDateLabel} from './event-time.ts';
// Sector-agnostic extraction: works from the project's own ICP labels instead of any hardcoded vertical.
// A criterion never seen at compile time can still receive a proposal as long as it exists in the ICP passed in.
const STOPWORDS=new Set(['dans','pour','avec','sans','plus','votre','vos','vous','notre','nos','nous','cette','ces','sont','être','avoir','leur','leurs','qui','que','dont','tout','tous','toute','toutes','fait','faire','très','bien','aussi','donc','ainsi','comme','the','and','for','with','this','that','from','your','have']);
function significantWords(label:string):string[]{return label.normalize('NFD').replace(/[̀-ͯ]/g,'').toLowerCase().replace(/[^a-z0-9\s]/g,' ').split(/\s+/).filter(w=>w.length>=4&&!STOPWORDS.has(w))}
const PHONE_PATTERN=/(?:\+33\s*(?:\(0\)\s*)?|0)[1-9](?:[ .-]?\d{2}){4}/;
export function extractGenericObservations(ctx:ObservationContext,criteria:Criterion[],covered:Set<string>):Observation[]{
 const {lines,text,make}=ctx;const out:Observation[]=[];
 // Cross-sector raw contact signal — a phone number is not tied to any vertical. It is only ever
 // attached to a real criterion for the one concept it deterministically proves: a documented contact
 // channel (see findContactChannelCriterion). Any other criterion never receives a value from a bare
 // phone number — that would be exactly the hazardous "any phone -> any criterion" shortcut this
 // module must avoid. When the ICP defines no such criterion, the phone stays a contextual note.
 // A WhatsApp link with a number shown on the page is a phone number too (owner decision, 5 Dec. 2026, migration 066).
 const phone=text.match(PHONE_PATTERN)?.[0]??text.match(new RegExp(WHATSAPP_RE.source,'i'))?.[0];
 const contactCriterion=phone?findContactChannelCriterion(criteria):null;
 const attachPhoneTo=contactCriterion&&!covered.has(contactCriterion.key)?contactCriterion:null;
 // The postal address the analyzed site publishes: a sourced observation (no criterion, no value). The analysis
 // service may fill the prospect's still-empty city from it — only for the organization's own site (services.ts).
 const address=officialAddressIn(lines);
 if(address)out.push(make(null,'OFFICIAL_ADDRESS',address.line,null,'OBSERVED',`Adresse publiée par le site : ${address.postalCode} ${address.city}${address.department?` (${address.department}, ${address.region})`:''}`,.8));
 // PR D1 (owner decision, 5 Dec. 2026): the number itself is never stored. The observation says that the page publishes
 // one — the excerpt is the page's line with the number masked — and « Afficher le téléphone » (PR B2) is the only way
 // to see it, with its checks (opposition, sole trader, daily cap).
 if(phone){
  const line=lines.find(l=>l.includes(phone))??phone;
  if(attachPhoneTo)out.push(make(attachPhoneTo.key,PHONE_PUBLISHED,line,true,'OBSERVED',PHONE_PUBLISHED_CLAIM,.8));
  else out.push(make(null,PHONE_PUBLISHED,line,null,'OBSERVED',PHONE_PUBLISHED_CLAIM,.95));
 }
 // Same closed-vocabulary + explicit-phrase discipline as the phone rule above, for the other
 // self-contained, cross-sector concept this engine can prove deterministically: an explicit
 // commercial/growth event (recruiting, opening, launch, tender, expansion). Existence of a website,
 // a phone number, or the company itself is never enough — only a concrete, named event is.
 // An EVENT is a current signal only when the sentence neither dates it more than a year before the collection
 // nor says it is over or did not happen (event-time.ts). Otherwise it stays a dated, historical note (value
 // null: never proposed, never scored). collected_at is never used as the date of the event: an undated event
 // stays a proposal whose claim says the date is not published.
 // The reference moment is this extraction's own collected_at (the one every observation of the page carries).
 const now=new Date(make(null,'UNKNOWN','',null,'UNKNOWN','',0).collected_at);
 const current=lines.filter(l=>{const d=eventDateIn(l);return !isResolved(l)&&!(d&&isHistorical(d,now))});
 const pastNote=(key:string,type:string,line:string,what:string,negated=false)=>{const d=eventDateIn(line);
  out.push(make(key,`${type}_HISTORICAL`,line,null,'INFERRED',isResolved(line)||negated?`${what} : événement présenté comme terminé, résolu ou absent — pas un signal actuel (${eventDateLabel(d)})`:`${what} : information historique (${eventDateLabel(d)}) — pas un signal actuel`,.3))};
 const signalCriterion=findCommercialSignalCriterion(criteria);
 const signalMatch=signalCriterion&&!covered.has(signalCriterion.key)?matchCommercialSignal({lines:current},signalCriterion.label):null;
 const attachSignalTo=signalMatch?signalCriterion:null;
 if(attachSignalTo&&signalMatch)out.push(make(attachSignalTo.key,signalMatch.type,signalMatch.line,true,'OBSERVED',`${signalMatch.claim} (${eventDateLabel(eventDateIn(signalMatch.line))}) — extrait à vérifier`,.75));
 const pastSignal=signalCriterion&&!covered.has(signalCriterion.key)&&!signalMatch?matchCommercialSignal(ctx,signalCriterion.label):null;
 if(signalCriterion&&pastSignal)pastNote(signalCriterion.key,pastSignal.type,pastSignal.line,pastSignal.claim);
 // target_fit: the ICP's OWN user-authored rules are the sole vocabulary — never the label, never a
 // per-sector guess. Unsatisfied rules never produce value:false; the criterion simply falls through
 // to the ordinary loop below (INFERRED/UNKNOWN), exactly as an ICP without any rules always has.
 const targetFitCriterion=findTargetFitCriterion(criteria);
 const targetFitEvaluation=targetFitCriterion&&!covered.has(targetFitCriterion.key)&&targetFitCriterion.rules?.type==='target_fit'?evaluateTargetFit(ctx,targetFitCriterion.rules.config):null;
 const attachTargetFitTo=targetFitEvaluation?.satisfied?targetFitCriterion:null;
 if(attachTargetFitTo&&targetFitEvaluation){
  const claim=targetFitEvaluation.matches.map(m=>`${TARGET_FIT_DIMENSION_LABELS[m.dimension]} correspond à « ${m.matchedValue} »`).join(' ; ');
  // Supported by an identity statement (title, h1, header tagline) rather than a sentence: a weaker, INFERRED proposal
  // whose excerpt is that statement — never scored until a human confirms it (INFERRED_UNCONFIRMED).
  const fromIdentity=targetFitEvaluation.matches.find(m=>m.identity);
  if(fromIdentity)out.push(make(attachTargetFitTo.key,'TARGET_FIT_RULE_MATCH',fromIdentity.line,true,'INFERRED',`Le site se présente ainsi dans son titre ou son en-tête : ${claim} — à confirmer par un humain`,.6));
  else out.push(make(attachTargetFitTo.key,'TARGET_FIT_RULE_MATCH',targetFitEvaluation.matches[0].line,true,'OBSERVED',`Correspondance proposée avec une règle de votre cible : ${claim} — extrait à vérifier`,.85));
 }
 // Matches refused for their context (a sentence about the sector or the clients, a menu, legal text…): one note
 // with the reason, value null — never a proposal, never a score; the criterion stays to confirm.
 const contextNote=(key:string,type:string,value:string,line:string,code:Parameters<typeof rejectionReason>[1])=>
  out.push(make(key,type,line,null,'INFERRED',rejectionReason(value,code),.2));
 const targetRefusal=targetFitCriterion&&!attachTargetFitTo?targetFitEvaluation?.rejected[0]:undefined;
 if(targetFitCriterion&&targetRefusal)contextNote(targetFitCriterion.key,'TARGET_FIT_OUT_OF_CONTEXT',targetRefusal.value,targetRefusal.line,targetRefusal.code);
 // need_fit: same discipline — the vocabulary is exclusively the user's own rules.config.signals.
 const needFitCriterion=findNeedFitCriterion(criteria);
 const needFitRules=needFitCriterion&&!covered.has(needFitCriterion.key)&&needFitCriterion.rules?.type==='need_fit'?needFitCriterion.rules.config.signals:null;
 // A signal the sentence negates right before it ("jamais subi d'incident cyber") is not a need either.
 const signalsOf=(rules:unknown)=>Array.isArray(rules)?rules.filter((x):x is string=>typeof x==='string'):[];
 const negatedLine=(l:string)=>signalsOf(needFitRules).some(sig=>matchNeedFitSignal({lines:[l]},[sig])&&negatedBefore(l,sig));
 const needFitMatch=needFitRules?matchNeedFitSignal({lines:current.filter(l=>!negatedLine(l))},needFitRules):null;
 const attachNeedFitTo=needFitMatch?needFitCriterion:null;
 if(attachNeedFitTo&&needFitMatch)out.push(make(attachNeedFitTo.key,'NEED_FIT_SIGNAL_MATCH',needFitMatch.line,true,'OBSERVED',`Signal de besoin potentiel détecté : « ${needFitMatch.signal} » (${eventDateLabel(eventDateIn(needFitMatch.line))}) — extrait à vérifier`,.8));
 const pastNeed=needFitCriterion&&needFitRules&&!needFitMatch?matchNeedFitSignal(ctx,needFitRules):null;
 const needRefusal=needFitCriterion&&needFitRules&&!needFitMatch&&!pastNeed?evaluateNeedFit({lines:current},needFitRules).rejected[0]:undefined;
 if(needFitCriterion&&needRefusal)contextNote(needFitCriterion.key,'NEED_FIT_OUT_OF_CONTEXT',needRefusal.signal,needRefusal.line,needRefusal.code);
 if(needFitCriterion&&pastNeed)pastNote(needFitCriterion.key,'NEED_FIT_SIGNAL_MATCH',pastNeed.line,`Signal de besoin « ${pastNeed.signal} »`,negatedBefore(pastNeed.line,pastNeed.signal));
 // A criterion whose only match is historical or resolved is not handed to the weaker matchers below: they
 // would re-propose the same sentence without its date.
 const pastOnly=new Set([...(pastSignal&&signalCriterion?[signalCriterion.key]:[]),...(pastNeed&&needFitCriterion?[needFitCriterion.key]:[]),
  ...(targetRefusal&&targetFitCriterion?[targetFitCriterion.key]:[]),...(needRefusal&&needFitCriterion?[needFitCriterion.key]:[])]);
 for(const criterion of criteria){
  if(covered.has(criterion.key))continue; // already handled by a specialized preset for this ICP
  if(attachPhoneTo&&criterion.key===attachPhoneTo.key)continue; // already given a stronger, deterministic signal above — no redundant/weaker guess
  if(attachSignalTo&&criterion.key===attachSignalTo.key)continue; // idem, for the explicit commercial-signal rule above
  if(attachTargetFitTo&&criterion.key===attachTargetFitTo.key)continue; // idem, for the explicit target_fit rule above
  if(attachNeedFitTo&&criterion.key===attachNeedFitTo.key)continue; // idem, for the explicit need_fit rule above
  if(pastOnly.has(criterion.key))continue; // idem: only a historical or resolved mention, kept as a note above
  // ICP evidence mapping: an explicit sentence matching a concept the criterion's own label names
  // becomes an INFERRED proposal (value true, evidence INFERRED_UNCONFIRMED: never scored until a human
  // confirms it). It replaces the weaker keyword guess below for that criterion only.
  const proposal=extractIcpConceptProposals(ctx,[criterion]);
  if(proposal.length){out.push(...proposal);continue}
  // Semantic ICP mapping (icp-intents.ts), when no concept proposed anything: an explicit sentence matching
  // what the label asks for becomes the same kind of INFERRED proposal; a negated, tentative, past or
  // price-only one becomes a contextual note explaining why nothing is proposed. Either replaces the
  // weaker keyword guess below for that criterion.
  const intent=extractIntentObservation(ctx,criterion,undefined,criteria);
  if(intent){out.push(intent.observation);continue}
  // Understood by the intent layer but no evidence on this page: the criterion stays "À confirmer" (UNKNOWN)
  // rather than receiving a lexical guess from one of its words ("physique" of "Lieu physique"…).
  if(intentLayerUnderstands(criterion,criteria))continue;
  const words=significantWords(criterion.label);if(!words.length)continue;
  // A hint needs real content (never a menu, a heading, legal or cookie text) and, for a label of several words, at
 // least two of them in the same sentence: one shared word out of context is not even worth showing.
 const needed=Math.min(2,words.length);
 const line=lines.find(l=>{if(lineKind(l)!=='CONTENT'||l.split(/\s+/).length<=3)return false;const normalized=' '+l.normalize('NFD').replace(/[̀-ͯ]/g,'').toLowerCase()+' ';return words.filter(w=>normalized.includes(' '+w)).length>=needed});
  // A bare keyword overlap is a candidate excerpt, never a determination: no deterministic rule
  // established that the criterion is actually satisfied, so this can never resolve to TRUE/FALSE
  // on its own — status INFERRED with value null keeps it out of EvidenceProposalService until a
  // human confirms it (value===null is filtered out there).
  if(line){const matched=words.filter(w=>(' '+line.normalize('NFD').replace(/[̀-ͯ]/g,'').toLowerCase()+' ').includes(' '+w)).length;const confidence=Math.min(.4,.15+.05*matched);
  out.push(make(criterion.key,'GENERIC_KEYWORD_MATCH',line,null,'INFERRED','Extrait potentiellement pertinent — correspondance avec le critère à confirmer',confidence))}
 }
 return out;
}
