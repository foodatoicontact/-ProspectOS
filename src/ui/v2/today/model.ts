// Today 2.0 (UI-3, docs/UI_V2.md) — presentation model only. Built on top of the ZF1 model (src/nba/today.ts:
// buildTodayModel / cardOf) from the same stored NBA rows: nothing here changes an action, a score, a threshold or the
// engine's order. It only splits what the card already says into the V2 hierarchy:
//   Level 1  company · signal (TYPE · place · age) · status · one short explanation · one action · "Voir pourquoi"
//   Level 2  signal, source, freshness (age), place, favourable elements, missing information — never a score
//   Level 3  scores, coverage, rule, evidence states, statements with their provenance, raw place
import {mapsSearchUrl} from '../../../contact/maps.ts';
import {buildTodayModel,cardOf,SECTION_ORDER,type TodayCard,type TodayRow,type TodaySection,type PrimaryAction} from '../../../nba/today.ts';
import {REGISTRY} from '../../../nba/registry.ts';
import {placeName} from '../../../ux/place-phrase.ts';
import {moveSentence} from '../../../transfer-origin/format.ts';
import {leadLines,type LeadLines} from '../../../transfer-origin/lead.ts';
import {nafLabel} from '../../../domain/naf-labels.ts';
import {activityWord} from '../../../domain/activity-words.ts';
import {PROFILE_CRITERIA} from '../../../autoverify/rules.ts';
import type {TKey} from '../../../i18n/index.ts';
import {translateServer as translate} from '../../../i18n/translate.ts';
import type {Statement} from '../../../nba/engine.ts';
import {statusForSection,type UiStatus} from '../status.ts';
import type {Locale} from '../../../i18n/locale.ts';
import {addressFlagSentence,isAddressFlag,type AddressFlag} from '../../../nba/address-flags.ts';
import {capital,movePlaces,saidEvent,type Fresh} from '../fresh.ts';
import {parisDay} from '../../../domain/paris-day.ts';

export type V2Signal={kind:'signal'|'conversation';type:string;place:string|null;age:string|null};
export type V2ActionTone='contact'|'primary';
export type V2Action={kind:PrimaryAction['kind']|'IDENTIFY';label:string|null;tone:V2ActionTone|null;signalId:string|null};
export type V2Card={
 id:string;prospectId:string;name:string;initial:string;section:TodaySection;status:UiStatus;
 signal:V2Signal|null;explanation:string;note:string|null;action:V2Action;
 // B (owner decision, 12 Dec. 2026): a head-office move's five elements, from the formatter shared with the morning email.
 // When present, they replace the signal line and the one-sentence explanation on the card.
 lead:LeadLines|null;
 // What has just changed and since when, then where (owner request, 27 Dec. 2026); null without a verifiable source.
 fresh:Fresh|null;
 // « Restaurant, Lyon 3e » (owner request, 27 Dec. 2026): the activity in everyday words, then the place, on their own line.
 detail:string|null;
 // The day (Paris) the automatic verification confirmed the event, that is the day the company arrived; null when unknown.
 arrived:string|null;
 // The official notice (or the page) the event was read on.
 noticeUrl:string|null;
 // « Trouver le numéro » (21 Dec. 2026): a Google Maps search link (company + commune) the person opens; null for a company
 // not identified yet. Nothing is fetched or stored.
 maps:string|null;
 // favourable / missing items carry how each is known (UI-4): verified with a source, declared by the person (no source),
 // estimated from a source not yet checked, or not documented. `legacy` = a row stored before UI-4 (no such detail).
 level2:{source:{label:string;url:string|null}|null;proof:string|null;freshness:string|null;place:string|null;favourable:string[];missing:string[];
  // text: what the panel says for the item, in the client's words (12 Dec. 2026); label stays the criterion's own (forms
  // compare it). basis 'note': a plain sentence, never « Vérifié » nor « Non documenté ».
  favourableItems:{label:string;basis:'verified'|'declared'|'estimated'|'legacy'|'note';text?:string}[];
  missingItems:{label:string;basis:'declared_false'|'undocumented'|'note';text?:string}[]};
 level3:{scores:{label:string;value:string}[];rule:string;evidence:{label:string;value:string}[];statements:Statement[]};
};
// watched: what the "en veille" chip counts (ZF1.1: WATCH with nothing to do + WAIT) — the cards that filter shows.
// counts.document: accounts "à documenter" (v1.3.x, hidden.document) — a plain count, never a card nor a filter.
// identify (owner decision, 6 Dec. 2026): the companies not identified yet (no SIREN) — never listed one by one among the
// cards, one folded block « N entreprises à identifier »; counts.identify is its size, never added to another count.
export type V2Today={cards:V2Card[];watched:V2Card[];identify:V2Card[];counts:{contact:number;verify:number;engage:number;watched:number;document:number;identify:number};total:number};

// Owner decision (6 Dec. 2026): the card of a company not identified yet — plain words, no jargon (tests/today-demo-fix.test.ts).
export const IDENTIFY_TEXT:Record<Locale,{body:string;action:string;block:(n:number)=>string;open:string;title:string}>={
 fr:{body:'On n’a pas encore identifié cette entreprise avec certitude. Confirmez-la en un clic pour débloquer le contact.',action:'Identifier l’entreprise',
  block:n=>n===1?'1 entreprise à identifier':`${n} entreprises à identifier`,open:'Identifier',title:'Identifier l’entreprise'},
 en:{body:'We have not identified this company with certainty yet. Confirm it in one click to unlock contact.',action:'Identify the company',
  block:n=>n===1?'1 company to identify':`${n} companies to identify`,open:'Identify',title:'Identify the company'},
};
// A company is « to identify » when its record is known to have no SIREN (a row read before the SIREN was selected — no
// siren key at all — keeps its card).
export const toIdentify=(r:TodayRow)=>!!r.prospects&&'siren' in r.prospects&&!r.prospects.siren;
// Owner rule (6 Dec. 2026): no type of event is ever shown without a verifiable source and a link to it — the https link
// of the statement that carries the signal (an official notice: BODACC, SIRENE…; or the page it was read on).
export function eventSourceUrl(r:TodayRow):string|null{
 for(const s of r.explanation.why_now)for(const ref of s.refs){
  if((ref.kind==='signal'||ref.kind==='public_content')&&ref.source_url){try{const u=new URL(ref.source_url);if(u.protocol==='https:'&&u.hostname.includes('.'))return u.href}catch{/* not a link */}}
 }
 return null;
}

const ACTION_KEY:Record<Exclude<PrimaryAction['kind'],'NONE'>,TKey>={PREPARE_MESSAGE:'today.action.prepare',OPEN_CONVERSATION:'today.action.conversation',
 VERIFY_SIGNAL:'today.action.verifySignal',VERIFY_INFORMATION:'today.action.completeInfo'};

export function ageText(days:number|null,locale:Locale):string|null{
 if(days===null)return null;
 if(locale==='fr')return days<=0?'aujourd’hui':days===1?'il y a 1 jour':`il y a ${days} jours`;
 return days<=0?'today':days===1?'1 day ago':`${days} days ago`;
}
// « 27 décembre à 4 h 38 », Paris time.
export function readOn(iso:string,locale:Locale):string|null{
 const d=new Date(iso);if(Number.isNaN(d.getTime()))return null;
 const p=Object.fromEntries(new Intl.DateTimeFormat(locale==='fr'?'fr-FR':'en-GB',{timeZone:'Europe/Paris',day:'numeric',month:'long',hour:'numeric',minute:'2-digit',hourCycle:'h23'}).formatToParts(d).map(x=>[x.type,x.value]));
 const day=locale==='fr'&&p.day==='1'?'1er':p.day;
 return locale==='fr'?`${day} ${p.month} à ${Number(p.hour)}\u00a0h\u00a0${p.minute}`:`${day} ${p.month} at ${p.hour}:${p.minute}`;
}
const safeUrl=(u:string|null|undefined)=>{if(!u)return null;try{const x=new URL(u);return x.protocol==='https:'||x.protocol==='http:'?x.href:null}catch{return null}};
export function sourceLabel(u:string|null):string|null{
 const h=safeUrl(u);if(!h)return null;
 return new URL(h).hostname.replace(/^www\./,'');
}

function signalOf(r:TodayRow,locale:Locale):V2Signal|null{
 if(!eventSourceUrl(r))return null;
 const age=ageText(r.signal_age_days,locale);
 const place=r.primary_detail?.place?placeName(r.primary_detail.place):null;
 if(r.primary_kind==='conversation')return {kind:'conversation',type:locale==='fr'?'Conversation publique':'Public conversation',place:null,age};
 if(r.primary_kind!=='signal')return null;
 const entry=r.primary_signal_type?REGISTRY.find(e=>e.type===r.primary_signal_type):undefined;
 // B: a head-office move says where from and where to, in the same sentence as the morning email (one formatter).
 const moved=r.primary_signal_type==='TRANSFERT_SIEGE'&&r.transfer&&locale==='fr'?moveSentence(r.transfer):null;
 return {kind:'signal',type:entry?.label[locale]??(locale==='fr'?'Signal':'Signal'),place:moved??place,age};
}

// B: a move's card (French): name + event, activity, « A transféré son siège … · il y a N jours », the trade's « pourquoi
// maintenant », the date of the automatic verification — the same formatter as the morning email (src/transfer-origin/lead.ts).
// Owner decision (20 Dec. 2026, trial PR): a repreneur's purchase and a creation get the same card once the automatic
// verification CONFIRMED that very event (r.lead.event) — a seller, an absorbed company or an unverified notice keep the
// generic card; the event is never guessed from the signal's label.
// Owner decision (27 Dec. 2026): an official creation notice (type CREATION, src/domain/creation-notice.ts) gets this card as soon
// as it arrives, like a move: « Création annoncée il y a N jours » and the trade's reason. « Vérifiée… » still needs the
// verification of that very event (r.lead.event), as before.
const LEAD_EVENT:Record<string,{event:string;label:string}>={REPRISE_FONDS:{event:'REPRISE',label:'Reprise d’un fonds (repreneur)'},NEW_LOCATION:{event:'CREATION',label:'Création d’entreprise'}};
export function leadOf(r:TodayRow,locale:Locale):LeadLines|null{
 if(locale!=='fr'||r.primary_kind!=='signal'||!eventSourceUrl(r))return null;
 if(r.primary_signal_type==='TRANSFERT_SIEGE'){
  const label=REGISTRY.find(e=>e.type==='TRANSFERT_SIEGE')?.label.fr??'Transfert de siège';
  return leadLines({name:r.prospects?.name??'—',eventLabel:label,naf:r.lead?.naf??null,move:r.transfer??null,ageDays:r.signal_age_days,
   tradeKey:r.lead?.trade_key??null,eventKey:'TRANSFERT',verifiedAt:r.lead?.verified_at??null,addressFlag:r.primary_detail?.address_flag??null});
 }
 if(r.primary_signal_type==='CREATION')return leadLines({name:r.prospects?.name??'—',eventLabel:'Création d’entreprise',naf:r.lead?.naf??null,move:null,ageDays:r.signal_age_days,
  tradeKey:r.lead?.trade_key??null,eventKey:'CREATION',verifiedAt:r.lead?.event==='CREATION'?r.lead.verified_at??null:null,addressFlag:r.primary_detail?.address_flag??null});
 const other=LEAD_EVENT[r.primary_signal_type??''];
 if(!other||r.lead?.event!==other.event||!r.lead.verified_at)return null;
 return leadLines({name:r.prospects?.name??'—',eventLabel:other.label,naf:r.lead.naf??null,move:null,ageDays:r.signal_age_days,
  tradeKey:r.lead.trade_key??null,eventKey:other.event,verifiedAt:r.lead.verified_at,addressFlag:r.primary_detail?.address_flag??null});
}

// « Reprise annoncée il y a 4 jours », Lyon 3e. The short words only for an event the verification confirmed (leadOf);
// a move says where from and where to. The company's own town stands for the place of a creation only: elsewhere it could be
// another town than the event's, so an unknown place is not said.
function freshOf(r:TodayRow,locale:Locale,s:V2Signal|null,lead:LeadLines|null):Fresh|null{
 if(!s)return null;
 const key=!lead?null:r.primary_signal_type==='TRANSFERT_SIEGE'?'TRANSFERT':r.primary_signal_type==='REPRISE_FONDS'?'REPRISE':'CREATION',said=key&&saidEvent(key);
 const where=(r.primary_detail?.place?placeName(r.primary_detail.place):null)||(key==='CREATION'&&r.prospects?.city?.trim())||null;
 return {event:said?[said,s.age].filter(Boolean).join(' '):[s.type,s.age].filter(Boolean).join(', '),
  place:s.kind==='conversation'?null:movePlaces(lead?.move??null)??where};
}

const arrivedOn=(iso:string|null|undefined)=>{const d=new Date(iso??'');return Number.isNaN(d.getTime())?null:parisDay(d)};

// Owner decision (12 Dec. 2026, audit of the « Pourquoi cette recommandation ? » panel) — on a lead (an official event of
// a project with a watch profile), the three criteria are said in the client's words, the observed FACT apart from the
// HYPOTHESIS: the address and the event are verified facts of the official notice, the activity a verified fact of the
// register; that this kind of event interests the trade is a frequent pattern, never « Vérifié »; and what stays to verify
// is always said. Each item keeps its criterion label (forms compare it): only the words shown change.
export const PANEL_TEXT={
 zone:(place:string|null)=>`Adresse du siège (annonce officielle) : ${place??'adresse de l’annonce'}, dans votre zone`,
 event:(label:string)=>`Événement officiel : ${label}`,
 eventNote:'Ce type d’événement intéresse souvent votre métier',
 // A trade outside our list (OTHER_TRADE): nothing is known of what interests it, so nothing is said.
 activity:(label:string|null)=>label?`Activité (registre officiel) : ${label}, dans vos cibles`:'Activité (registre officiel) : dans vos cibles',
 toVerify:'Reste à vérifier : le besoin réel et le bon interlocuteur',
} as const;
type FavItem=V2Card['level2']['favourableItems'][number];type MissItem=V2Card['level2']['missingItems'][number];
const [ZONE,EVENT,ACTIVITY]=PROFILE_CRITERIA.map(c=>c.label);
function panelItems(r:TodayRow,lead:boolean,fav:FavItem[],miss:MissItem[]):{favourableItems:FavItem[];missingItems:MissItem[]}{
 if(!lead)return {favourableItems:fav,missingItems:miss};
 const event=(REGISTRY.find(e=>e.type===r.primary_signal_type)?.label.fr??'événement officiel').toLowerCase();
 const out:FavItem[]=[];
 for(const f of fav){
  if(f.label===ZONE)out.push({...f,text:PANEL_TEXT.zone(r.lead?.place??null)});
  // A: a move to a group's or a domiciliation's address says so, in place of « intéresse souvent votre métier ».
  else if(f.label===EVENT){const flagged=isAddressFlag(r.primary_detail?.address_flag)?addressFlagSentence(r.primary_detail!.address_flag as AddressFlag,true):null;
   const note=flagged??(r.lead?.trade_key==='autre'?null:PANEL_TEXT.eventNote);
   out.push({...f,text:PANEL_TEXT.event(event)});if(note)out.push({label:EVENT,basis:'note',text:note})}
  else if(f.label===ACTIVITY)out.push({...f,text:PANEL_TEXT.activity(nafLabel(r.lead?.naf??null))});
  else out.push(f);
 }
 return {favourableItems:out,missingItems:[{label:'to_verify',basis:'note',text:PANEL_TEXT.toVerify},...miss]};
}

// The short line under the explanation: what is missing, in one sentence, never a list (the list is level 2).
function noteOf(c:TodayCard,locale:Locale):string|null{
 if(c.primary.kind==='VERIFY_SIGNAL')return c.missingSummary;
 // A criterion the person declared not met is answered, not "to document" (UI-4).
 const fitMissing=c.details.missing.filter(m=>!c.details.declaredFalse.includes(m)).length;
 if(c.primary.kind!=='VERIFY_INFORMATION'||fitMissing===0)return null;
 if(locale==='fr')return fitMissing===1?'1 information à documenter.':`${fitMissing} informations à documenter.`;
 return fitMissing===1?'1 piece of information to document.':`${fitMissing} pieces of information to document.`;
}

// A (owner decision, 12 Dec. 2026): a creation whose address is a probable domiciliation keeps its « pourquoi maintenant »
// and says it in one line (a move says it in its lead, in place of the « pourquoi maintenant »).
function flagNoteOf(r:TodayRow,locale:Locale):string|null{
 const f=r.primary_detail?.address_flag;
 if(locale!=='fr'||!isAddressFlag(f)||r.primary_signal_type==='TRANSFERT_SIEGE')return null;
 return addressFlagSentence(f,false);
}
export function v2CardOf(c:TodayCard,r:TodayRow,locale:Locale):V2Card{
 const profile=r.scores?.fit?.profile;
 const kind=c.primary.kind;
 const identify=toIdentify(r);
 const action:V2Action=identify?{kind:'IDENTIFY',label:IDENTIFY_TEXT[locale].action,tone:'primary',signalId:null}
  :{kind,label:kind==='NONE'?null:translate(locale,ACTION_KEY[kind]),tone:kind==='NONE'?null:kind==='PREPARE_MESSAGE'?'contact':'primary',signalId:c.primary.signalId??null};
 const src=c.proof?.url??null;const signal=signalOf(r,locale),lead=identify?null:leadOf(r,locale),fresh=freshOf(r,locale,signal,lead);
 return {
  id:c.id,prospectId:c.prospectId,name:c.name,initial:(c.name.trim()[0]??'?').toUpperCase(),section:c.section,status:statusForSection(c.section),
  signal,lead,fresh,detail:capital([lead&&activityWord(r.lead?.naf),fresh?.place].filter(Boolean).join(', '))||null,arrived:lead?arrivedOn(r.lead?.verified_at):null,noticeUrl:eventSourceUrl(r),maps:identify?null:mapsSearchUrl(c.name,r.prospects?.city??null),explanation:identify?IDENTIFY_TEXT[locale].body:c.whyCompany,note:identify?null:[flagNoteOf(r,locale),noteOf(c,locale)].filter(Boolean).join(' ')||null,action,
  level2:{source:src||c.proof?{label:sourceLabel(src)??(locale==='fr'?'source non liée':'no linked source'),url:safeUrl(src)}:null,proof:c.proof?.text??null,
   freshness:c.details.timing,place:c.details.place,favourable:c.details.favourable,missing:c.details.missing,
   ...panelItems(r,!!lead,
    c.details.favourable.map(label=>({label,basis:c.details.declared.includes(label)?'declared':c.details.verified===null?'legacy':c.details.verified.includes(label)?'verified':'estimated'})),
    c.details.missing.map(label=>({label,basis:c.details.declaredFalse.includes(label)?'declared_false':'undocumented'})))},
  level3:{scores:c.advanced.scores,rule:c.advanced.rule,
   // UI-4: the raw USER_DECLARED status, for audit (what the person declared, without a source).
   evidence:[['Signal',r.primary_evidence_status??'—'],['FIT',profile?.state??'—'],['Base FIT',r.fit_basis||'—'],
    ...(c.details.declared.length?[['USER_DECLARED true',c.details.declared.join(', ')]]:[]),
    ...(c.details.declaredFalse.length?[['USER_DECLARED false',c.details.declaredFalse.join(', ')]]:[])].map(([label,value])=>({label:label!,value:value!})),
   statements:c.advanced.statements},
 };
}

// Engine order kept: sections in ZF1 order, each in the engine's own ranking (buildTodayModel).
// Owner request (27 Dec. 2026): « encore à appeler ». A company the client noted as called (« Je l'ai contactée »), or further on, has
// nothing left to do here: it leaves the list and the count, and stays in « Prospects » with its state.
const CALLED:readonly string[]=['Contacté','Réponse','Intéressé'];
const toCallStill=(r:TodayRow):boolean=>!(r.recommended_action==='CONTACT'&&CALLED.includes((r.prospects as {status?:string}|null|undefined)?.status??''));
export function todayV2(all_:TodayRow[],locale:Locale):V2Today{
 const rows=all_.filter(toCallStill),m=buildTodayModel(rows);
 const byId=new Map(rows.map(r=>[r.id,r]));
 const all=SECTION_ORDER.flatMap(s=>m.sections[s].map(c=>v2CardOf(c,byId.get(c.id)!,locale)));
 // The companies to identify leave the list (one folded block); the cards « à contacter » always come first (SECTION_ORDER).
 const identify=all.filter(c=>c.action.kind==='IDENTIFY');
 const cards=all.filter(c=>c.action.kind!=='IDENTIFY');
 // WAIT never takes space in the default view (ZF1), but the "en veille" filter must show every company its chip counts:
 // the WATCH cards with nothing to do, then the PENDING WAIT rows in the engine's own ranking (same order as buildTodayModel).
 const waiting=rows.filter(r=>r.state==='PENDING'&&r.recommended_action==='WAIT')
  .sort((a,b)=>b.opportunity_score-a.opportunity_score||a.prospect_id.localeCompare(b.prospect_id)).map(r=>v2CardOf(cardOf(r),r,locale))
  .filter(c=>c.action.kind!=='IDENTIFY');
 const watched=[...cards.filter(c=>c.section==='watch'),...waiting];
 const n=(s:TodaySection)=>cards.filter(c=>c.section===s).length;
 return {cards,watched,identify,counts:{contact:n('contact'),verify:n('verify'),engage:n('engage'),watched:watched.length,document:m.hidden.document,identify:identify.length},total:cards.length};
}
