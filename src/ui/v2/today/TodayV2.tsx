'use client';
// Today 2.0 (UI-3, docs/UI_V2.md) — the V2 presentation of "Aujourd'hui", rendered by the v2 shell only when
// UI_V2_ENABLED and ZERO_FRICTION_TODAY_ENABLED are both on. Same data and same calls as TodayPanel (ensure-fresh then
// home, recomputation only when stale or after a data change), same engine order, same ZF1.1 actions. Nothing here
// sends, posts or contacts anyone, and no information is ever recorded without its source (USER_DECLARED is UI-4).
import {FIND_PHONE_TEXT} from '../../../contact/maps.ts';
import {useEffect,useRef,useState} from 'react';
import './today.css';
import {translate,todaySummary,type TKey} from '../../../i18n/index.ts';
import type {TodayRow} from '../../../nba/today.ts';
import type {ZfKind} from '../../../server/ux-events.ts';
import type {Locale} from '../../../i18n/locale.ts';
import {Button,Chip,ChipGroup,Icon,StatusBadge} from '../primitives.tsx';
import {ContextPanel} from '../panels.tsx';
import {todayV2,IDENTIFY_TEXT,type V2Card,type V2Signal} from './model.ts';
import {PublicRecordsControl} from '../../../components/PublicRecordsControl.tsx';
import {MorningDigestToggle} from './MorningDigestToggle.tsx';
import {RecapOffer} from './RecapOffer.tsx';
import {takeTargetConfirmed} from './recap-offer.ts';
import {NoticesBlock} from './NoticesBlock.tsx';
import {TendersBlock} from './TendersBlock.tsx';
import {TrialBanner} from './TrialBanner.tsx';

type Api=(path:string,method?:string,body?:unknown)=>Promise<any>;
type Filter='contact'|'verify'|'watch';
type PanelMode='why'|'complete'|'verify'|'declare'|'identify';
// criteria: the project's ICP (key + label), for a declaration without a source (UI-4).
export type TodayV2Props={projectId:string;api:Api;locale:Locale;dirty:boolean;onCleaned:()=>void;onOpenProspect:(id:string)=>void;criteria:{key:string;label:string}[];
 track:(k:ZfKind)=>void;onSearch:()=>void;notice:string;onDismissNotice:()=>void;
 paywall:{text:string;action:string;onAction:()=>void;onDismiss:()=>void}|null;
 // « Votre cible » (owner decision, 6 Dec. 2026): where the empty day sends the person.
 onTarget?:()=>void;
 // Migration 093 (owner decision, 20 Dec. 2026): opens the offers dialog from the trial banner (Solo or Pro).
 onOffers?:()=>void};

export const TODAY_TEXT:Record<Locale,{
 filters:string;contact:string;verify:string;watch:string;why:string;whyTitle:string;completeTitle:string;verifyTitle:string;
 source:string;freshness:string;place:string;sourceSays:string;favourable:string;missing:string;verified:string;undocumented:string;
 nothingVerified:string;nothingMissing:string;advanced:string;advancedNote:string;scores:string;rule:string;evidence:string;provenance:string;
 completeIntro:string;openRecord:string;declare:string;emptyTitle:string;emptyBody:string;search:string;
 declareTitle:string;declareCriterion:string;declareValue:string;declareMet:string;declareNotMet:string;declareNote:string;declareNoteHint:string;
 declareWarning:string;declareSave:string;declareSaved:string;declareError:string;declaredByYou:string;declaredNotMet:string;estimatedToCheck:string;
 filteredEmpty:Record<Filter,string>;showAll:string;signalPrefix:string;close:string;dismiss:string;toDocument:string;recompute:string;recomputing:string;recomputeFailed:string;preparing:string;
 noContactTitle:string;noContactBody:string;noContactAction:string;preview:(n:number,scope?:'department'|'zone')=>string;identifyHint:string;identifySearch:string}>={
 fr:{filters:'Filtrer les recommandations',contact:'à contacter',verify:'à confirmer',watch:'en veille',why:'Voir pourquoi',
  whyTitle:'Pourquoi cette recommandation ?',completeTitle:'Que manque-t-il pour décider ?',verifyTitle:'Vérifier le signal',
  source:'Source',freshness:'Fraîcheur',place:'Localisation',sourceSays:'Ce que dit la source',favourable:'Ce qui correspond déjà',
  missing:'Ce qui manque pour décider',verified:'Vérifié',undocumented:'Non documenté',nothingVerified:'Aucun critère vérifié pour l’instant.',
  nothingMissing:'Aucune information manquante.',advanced:'Détails avancés',advancedNote:'Données du moteur — pour auditer, jamais nécessaires pour décider.',
  scores:'Scores',rule:'Règle',evidence:'États des preuves',provenance:'Provenance',
  completeIntro:'Une information compte quand elle est documentée par une source (lien et extrait). Ajoutez-la depuis la fiche de l’entreprise ; la recommandation se met à jour ensuite.',
  openRecord:'Ouvrir la fiche pour ajouter une preuve',declare:'Déclarer une information sans source',
  declareTitle:'Déclarer une information',declareCriterion:'Critère de votre cible',declareValue:'Ce que vous savez',declareMet:'Ce critère est rempli',
  declareNotMet:'Ce critère n’est pas rempli',declareNote:'Note (facultative)',declareNoteHint:'280 caractères au plus.',
  declareWarning:'Cette information vient de vous. Elle n’est pas considérée comme une preuve vérifiée.',declareSave:'Enregistrer',
  declareSaved:'Information enregistrée. Elle vient de vous : elle n’est pas une preuve vérifiée.',declareError:'L’information n’a pas pu être enregistrée.',
  declaredByYou:'Déclaré par vous',declaredNotMet:'Déclaré non rempli par vous',estimatedToCheck:'Estimé, à vérifier',
  emptyTitle:'Aucune entreprise à contacter aujourd’hui.',emptyBody:'Une journée normale : rien n’est forcé. Une nouvelle recherche peut faire apparaître de nouveaux signaux.',
  search:'Lancer une recherche',filteredEmpty:{contact:'Aucune entreprise à contacter aujourd’hui.',verify:'Aucune entreprise à confirmer.',watch:'Aucune entreprise en veille à afficher.'},
  showAll:'Tout afficher',signalPrefix:'Signal : ',close:'Fermer',dismiss:'Fermer le message',toDocument:'À documenter',recompute:'Recalculer',recomputing:'Recalcul…',preparing:'Nous préparons votre liste, revenez dans quelques minutes.',recomputeFailed:'Le recalcul n’a pas abouti : les recommandations affichées sont les dernières calculées.',
  noContactTitle:'Collez l’adresse de votre site, on vous montre vos premières entreprises',
  noContactBody:'En quelques secondes : les entreprises qui viennent de transférer leur siège, d’être reprises ou créées autour de vous, et que vous pouvez contacter.',
  noContactAction:'Voir mes entreprises',preview:(n,scope)=>{const w=scope==='zone'?'votre zone':'votre département';return n===1?`1 entreprise contactable dans ${w} ce mois-ci`:`${n.toLocaleString('fr-FR')} entreprises contactables dans ${w} ce mois-ci`},
  identifyHint:'Choisissez la bonne entreprise parmi celles du registre. Rien n’est enregistré tant que vous n’avez pas choisi.',identifySearch:'Voir les entreprises du registre'},
 en:{filters:'Filter recommendations',contact:'to contact',verify:'to confirm',watch:'watching',why:'See why',
  whyTitle:'Why this recommendation?',completeTitle:'What is missing to decide?',verifyTitle:'Check the signal',
  source:'Source',freshness:'Freshness',place:'Location',sourceSays:'What the source says',favourable:'Already matching',
  missing:'Missing to decide',verified:'Verified',undocumented:'Not documented',nothingVerified:'No verified criterion yet.',
  nothingMissing:'Nothing missing.',advanced:'Advanced details',advancedNote:'Engine data — for auditing, never needed to decide.',
  scores:'Scores',rule:'Rule',evidence:'Evidence states',provenance:'Provenance',
  completeIntro:'A piece of information counts once a source documents it (link and excerpt). Add it from the company record; the recommendation is then updated.',
  openRecord:'Open the record to add evidence',declare:'Declare information without a source',
  declareTitle:'Declare information',declareCriterion:'Criterion of your target',declareValue:'What you know',declareMet:'This criterion is met',
  declareNotMet:'This criterion is not met',declareNote:'Note (optional)',declareNoteHint:'280 characters at most.',
  declareWarning:'This information comes from you. It is not considered verified evidence.',declareSave:'Save',
  declareSaved:'Information saved. It comes from you: it is not verified evidence.',declareError:'The information could not be saved.',
  declaredByYou:'Declared by you',declaredNotMet:'Declared not met by you',estimatedToCheck:'Estimated, to check',
  emptyTitle:'No company to contact today.',emptyBody:'A normal day: nothing is forced. A new search can bring new signals.',
  search:'Run a search',filteredEmpty:{contact:'No company to contact today.',verify:'No company to confirm.',watch:'No watched company to show.'},
  showAll:'Show all',signalPrefix:'Signal: ',close:'Close',dismiss:'Dismiss message',toDocument:'To document',recompute:'Recompute',recomputing:'Recomputing…',preparing:'We are preparing your list, come back in a few minutes.',recomputeFailed:'The recomputation did not finish: the recommendations shown are the last ones computed.',
  noContactTitle:'Paste your website address, we show you your first companies',
  noContactBody:'In a few seconds: the companies around you that have just moved their head office, been taken over or been created, and that you can contact.',
  noContactAction:'See my companies',preview:(n,scope)=>{const w=scope==='zone'?'your area':'your department';return n===1?`1 company you can contact in ${w} this month`:`${n.toLocaleString('en-GB')} companies you can contact in ${w} this month`},
  identifyHint:'Pick the right company among those of the register. Nothing is saved until you choose.',identifySearch:'See the companies of the register'},
};

function SignalLine({s,prefix,id}:{s:V2Signal;prefix:string;id?:string}){
 const meta=[s.place,s.age].filter(Boolean).join(' · ');
 return <div className="pos-signal" id={id}>
  <p className="pos-signal__type"><span className="pos-sigdot" aria-hidden="true"/><span><span className="pos-visually-hidden">{prefix}</span>{s.type}</span></p>
  {meta&&<p className="pos-signal__meta">{meta}</p>}
 </div>;
}

function ActionButton({card,busy,onAct,full}:{card:V2Card;busy:boolean;onAct:(c:V2Card)=>void;full?:boolean}){
 if(!card.action.label)return null;
 return <Button variant={card.action.tone==='contact'?'contact':'primary'} size="sm" fullWidth={full} disabled={busy} onClick={()=>onAct(card)}
  data-action={card.action.kind}>{card.action.label}</Button>;
}

// B (owner decision, 12 Dec. 2026): a move's five elements, in this order — the event (next to the name), the activity,
// the move, the trade's « pourquoi maintenant », the automatic verification's date. Same lines as the morning email.
function LeadBlock({lead}:{lead:NonNullable<V2Card['lead']>}){
 return <div className="pos-lead" data-testid="today-lead">
  <p className="pos-signal__type"><span className="pos-sigdot" aria-hidden="true"/><span data-lead="event">{lead.event}</span></p>
  {lead.activity&&<p className="pos-lead__activity" data-lead="activity">{lead.activity}</p>}
  {lead.move&&<p className="pos-lead__move" data-lead="move">{lead.move}</p>}
  {lead.whyNow&&<p className="pos-tcard__why" data-lead="why">{lead.whyNow}</p>}
  {lead.verified&&<p className="pos-lead__verified" data-lead="verified"><Icon name="check" size={14}/> {lead.verified}</p>}
 </div>;
}

function Card({card,locale,busy,onAct,onWhy,whyOpen}:{card:V2Card;locale:Locale;busy:boolean;onAct:(c:V2Card)=>void;onWhy:(c:V2Card)=>void;whyOpen:boolean}){
 const t=TODAY_TEXT[locale];
 const titleId=`pos-tcard-${card.id}`;
 return <li><article className={`pos-tcard pos-tcard--${card.section}`} aria-labelledby={titleId} data-testid="today-v2-card">
  <div className="pos-tcard__head"><span className="pos-tcard__initial" aria-hidden="true">{card.initial}</span><h3 id={titleId} className="pos-tcard__name">{card.name}</h3></div>
  {card.lead?<LeadBlock lead={card.lead}/>:card.signal&&<SignalLine s={card.signal} prefix={t.signalPrefix}/>}
  {/* Owner decision (13 Dec. 2026): « à confirmer », never « à vérifier », for a Today card — the card already says « Vérifiée dans les registres officiels ». */}
  <StatusBadge status={card.status} locale={locale} label={card.status==='verify'?(locale==='fr'?'À confirmer':'To confirm'):undefined} className="pos-tcard__status"/>
  {!card.lead&&<p className="pos-tcard__why">{card.explanation}{card.note&&<span className="pos-tcard__note"> {card.note}</span>}</p>}
  <div className="pos-tcard__actions">
   {card.action.label?<ActionButton card={card} busy={busy} onAct={onAct}/>:<p className="pos-tcard__none">{translate(locale,'today.noActionNeeded')}</p>}
   {card.maps&&<a className="pos-btn pos-btn--secondary pos-btn--sm" href={card.maps} target="_blank" rel="noreferrer" title={FIND_PHONE_TEXT[locale].hint} data-testid="today-find-phone">{FIND_PHONE_TEXT[locale].label}</a>}
   <Button variant="quiet" size="sm" iconEnd="chevron-right" aria-expanded={whyOpen} aria-haspopup="dialog" onClick={()=>onWhy(card)}>{t.why}</Button>
  </div>
 </article></li>;
}

// How each criterion is known (UI-4): verified (green, with a source), declared by the person (neutral person icon,
// never green), estimated from a source not yet checked, or not documented. Rows stored before UI-4 keep their display.
function Favourable({card,locale}:{card:V2Card;locale:Locale}){
 const t=TODAY_TEXT[locale];const items=card.level2.favourableItems;
 if(!items.length)return <p className="pos-l2__empty">{t.nothingVerified}</p>;
 return <ul className="pos-checks">{items.map((f,i)=>f.basis==='declared'
  ?<li key={i} data-basis="declared"><Icon name="declared" size={18} className="pos-checks__declared"/><span>{f.text??f.label}<small>{t.declaredByYou}</small></span></li>
  :f.basis==='note'?<li key={i} data-basis="note"><Icon name="info" size={18} className="pos-checks__todo"/><span>{f.text??f.label}</span></li>
  :f.basis==='estimated'?<li key={i} data-basis="estimated"><Icon name="info" size={18} className="pos-checks__todo"/><span>{f.text??f.label}<small>{t.estimatedToCheck}</small></span></li>
  :<li key={i} data-basis={f.basis}><Icon name="verified" size={18} className="pos-checks__ok"/><span>{f.text??f.label}<small>{t.verified}</small></span></li>)}</ul>;
}
function Missing({card,locale}:{card:V2Card;locale:Locale}){
 const t=TODAY_TEXT[locale];const items=card.level2.missingItems;
 if(!items.length)return <p className="pos-l2__empty">{t.nothingMissing}</p>;
 return <ul className="pos-checks">{items.map((m,i)=>m.basis==='declared_false'
  ?<li key={i} data-basis="declared_false"><Icon name="declared" size={18} className="pos-checks__declared"/><span>{m.text??m.label}<small>{t.declaredNotMet}</small></span></li>
  :m.basis==='note'?<li key={i} data-basis="note"><Icon name="verify" size={18} className="pos-checks__todo"/><span>{m.text??m.label}</span></li>
  :<li key={i} data-basis="undocumented"><Icon name="verify" size={18} className="pos-checks__todo"/><span>{m.text??m.label}<small>{t.undocumented}</small></span></li>)}</ul>;
}

// UI-4 — a declaration without a source, in the same panel. The person picks the criterion and what they know; the
// warning is always visible; one request at a time (in-flight ref + loading button); an error keeps the form open.
function DeclareForm({card,criteria,locale,busy,error,onSubmit}:{card:V2Card;criteria:{key:string;label:string}[];locale:Locale;busy:boolean;error:string;
 onSubmit:(v:{criterion:string;value:boolean;note:string})=>void}){
 const t=TODAY_TEXT[locale];const id=`pos-declare-${card.id}`;
 const answered=new Set([...card.level2.favourableItems.filter(f=>f.basis!=='estimated').map(f=>f.label)]);
 const first=criteria.find(c=>card.level2.missing.includes(c.label))??criteria.find(c=>!answered.has(c.label))??criteria[0];
 const [criterion,setCriterion]=useState(first?.key??'');const [value,setValue]=useState<boolean|null>(null);const [note,setNote]=useState('');
 const ready=!!criterion&&value!==null&&!busy;
 return <form className="pos-declare" data-testid="today-declare" aria-describedby={`${id}-warning`}
  onSubmit={e=>{e.preventDefault();if(ready)onSubmit({criterion,value:value!,note:note.trim()})}}>
  <p className="pos-panel__name">{card.name}</p>
  <p id={`${id}-warning`} className="pos-declare__warning"><Icon name="declared" size={18}/><span>{t.declareWarning}</span></p>
  <label className="pos-field" htmlFor={`${id}-criterion`}><span className="pos-field__label">{t.declareCriterion}</span>
   <select id={`${id}-criterion`} value={criterion} disabled={busy} onChange={e=>setCriterion(e.target.value)}>
    {criteria.map(c=><option key={c.key} value={c.key}>{c.label}</option>)}</select></label>
  <fieldset className="pos-field" disabled={busy}><legend className="pos-field__label">{t.declareValue}</legend>
   <label className="pos-radio"><input type="radio" name={`${id}-value`} checked={value===true} onChange={()=>setValue(true)}/><span>{t.declareMet}</span></label>
   <label className="pos-radio"><input type="radio" name={`${id}-value`} checked={value===false} onChange={()=>setValue(false)}/><span>{t.declareNotMet}</span></label>
  </fieldset>
  <label className="pos-field" htmlFor={`${id}-note`}><span className="pos-field__label">{t.declareNote}</span>
   <textarea id={`${id}-note`} rows={3} maxLength={280} value={note} disabled={busy} aria-describedby={`${id}-note-hint`} onChange={e=>setNote(e.target.value)}/>
   <small id={`${id}-note-hint`} className="pos-field__hint">{t.declareNoteHint}</small></label>
  {error&&<p className="pos-declare__error" role="alert">{error}</p>}
  <div className="pos-panel__actions"><Button type="submit" variant="primary" size="md" fullWidth loading={busy} disabled={!ready}>{t.declareSave}</Button></div>
 </form>;
}

// Level 2 — never a score.
function Level2({card,locale}:{card:V2Card;locale:Locale}){
 const t=TODAY_TEXT[locale];const l=card.level2;
 return <div className="pos-l2" data-testid="today-level2">
  <p className="pos-panel__name">{card.name}</p>
  {card.signal&&<SignalLine s={card.signal} prefix={t.signalPrefix}/>}
  <dl className="pos-facts">
   {l.source&&<><dt>{t.source}</dt><dd>{l.source.url?<a href={l.source.url} target="_blank" rel="noreferrer">{l.source.label} <Icon name="external" size={14}/></a>:l.source.label}</dd></>}
   {l.freshness&&<><dt>{t.freshness}</dt><dd>{l.freshness}</dd></>}
   {l.place&&<><dt>{t.place}</dt><dd>{l.place}</dd></>}
  </dl>
  {card.lead?.whyNow&&<p className="pos-tcard__why" data-lead="why-panel">{card.lead.whyNow}</p>}
  {l.proof&&<><h3 className="pos-l2__h">{t.sourceSays}</h3><p className="pos-l2__quote">{l.proof}</p></>}
  <h3 className="pos-l2__h">{t.favourable}</h3>
  <Favourable card={card} locale={locale}/>
  <h3 className="pos-l2__h">{t.missing}</h3>
  <Missing card={card} locale={locale}/>
 </div>;
}

// Level 3 — the only place where engine scores, rule, evidence states and provenance appear.
function Level3({card,locale}:{card:V2Card;locale:Locale}){
 const t=TODAY_TEXT[locale];const l=card.level3;
 const safe=(u:string|null)=>{if(!u)return null;try{const x=new URL(u);return x.protocol==='https:'||x.protocol==='http:'?x.href:null}catch{return null}};
 return <div className="pos-l3" data-testid="today-level3">
  <p className="pos-l3__note">{t.advancedNote}</p>
  <h3 className="pos-l2__h">{t.scores}</h3>
  <dl className="pos-facts pos-facts--mono">{l.scores.map(s=><div key={s.label} className="pos-facts__row"><dt>{s.label}</dt><dd>{s.value}</dd></div>)}
   <div className="pos-facts__row"><dt>{t.rule}</dt><dd>{l.rule}</dd></div></dl>
  <h3 className="pos-l2__h">{t.evidence}</h3>
  <dl className="pos-facts pos-facts--mono">{l.evidence.map(e=><div key={e.label} className="pos-facts__row"><dt>{e.label}</dt><dd>{e.value}</dd></div>)}</dl>
  {l.statements.length>0&&<><h3 className="pos-l2__h">{t.provenance}</h3>
   <ul className="pos-statements">{l.statements.map((s,i)=><li key={i}><span className="pos-statements__kind">{translate(locale,`nba.kind.${s.kind}` as TKey)}</span> {s.text}
    {s.refs.map(r=>{const h=safe(r.source_url);return h?<a key={r.id} href={h} target="_blank" rel="noreferrer"> {translate(locale,'nba.openSource')} <Icon name="external" size={13}/></a>:null})}</li>)}</ul></>}
 </div>;
}

// Owner decision (6 Dec. 2026): the companies not identified yet are never listed one by one — one folded block, its count,
// and for each one the same plain sentence and « Identifier l'entreprise », which opens the register's candidates.
function IdentifyBlock({cards,locale,busy,onIdentify}:{cards:V2Card[];locale:Locale;busy:boolean;onIdentify:(c:V2Card)=>void}){
 const [open,setOpen]=useState(false);const x=IDENTIFY_TEXT[locale];
 if(!cards.length)return null;
 return <section className="pos-identify pos-card" data-testid="today-identify">
  <button type="button" className="pos-disclosure" aria-expanded={open} aria-controls="pos-identify-list" onClick={()=>setOpen(!open)}>
   <span>{x.block(cards.length)}</span><Icon name="chevron-down" size={18} className={open?'pos-disclosure__open':undefined}/></button>
  <ul id="pos-identify-list" className="pos-identify__list" hidden={!open}>{open&&cards.map(c=><li key={c.id} className="pos-identify__item">
   <p className="pos-identify__name">{c.name}</p>
   <p className="pos-identify__body">{c.explanation}</p>
   <Button variant="primary" size="sm" disabled={busy} onClick={()=>onIdentify(c)} data-action="IDENTIFY">{c.action.label}</Button>
  </li>)}</ul>
 </section>;
}

export function TodayV2({projectId,api,locale,dirty,onCleaned,onOpenProspect,criteria,track,onSearch,notice,onDismissNotice,paywall,onTarget,onOffers}:TodayV2Props){
 const t=TODAY_TEXT[locale];const tr=(k:TKey)=>translate(locale,k);
 const [rows,setRows]=useState<TodayRow[]|null>(null);const [status,setStatus]=useState<'loading'|'ready'|'error'>('loading');
 const [filter,setFilter]=useState<Filter|null>(null);
 const [panel,setPanel]=useState<{id:string;mode:PanelMode}|null>(null);const [advanced,setAdvanced]=useState(false);
 const [busy,setBusy]=useState(false);const [note,setNote]=useState('');const [declareError,setDeclareError]=useState('');
 const mounted=useRef(false);const declaring=useRef(false);
 // Owner decision (7 Dec. 2026): right after « C'est bon », the morning recap is offered once (it says « Votre cible est
 // enregistrée » itself, so the plain notice is not repeated while the offer is shown).
 const [offer,setOffer]=useState(()=>takeTargetConfirmed(projectId));
 // The confirmed target (watch_profiles, migration 072) and the empty day's count: read once per project, never blocking.
 // 094: each time the trial's verification moved, Today and its blocks are read again.
 const [verifiedTick,setVerifiedTick]=useState(0);
 const [hasTarget,setHasTarget]=useState<boolean|null>(null);const [preview,setPreview]=useState<number|null>(null);const [previewScope,setPreviewScope]=useState<'department'|'zone'>('department');
 useEffect(()=>{let live=true;setHasTarget(null);setPreview(null);
  api(`projects/${projectId}/watch-profile`).then(r=>{if(live)setHasTarget(!!r?.profile)}).catch(()=>{});
  api(`projects/${projectId}/home-preview`).then(r=>{if(live&&typeof r?.contactable==='number'&&(r?.department||r?.scope==='zone')){setPreviewScope(r.scope==='zone'?'zone':'department');setPreview(r.contactable)}}).catch(()=>{});
  return()=>{live=false}// Read once per project: the page's api wrapper is a new function at every render.
  // eslint-disable-next-line react-hooks/exhaustive-deps
 },[projectId]);
 // Same sequence as TodayPanel: recompute when the server says it is needed (TTL / data change), then read. A failed
 // recomputation never hides the last recommendations.
 // Owner request (27 Dec. 2026): when the list could not be saved and nothing can be contacted, the screen says so — never an
 // empty screen (without a target, it already asks for one). The owner is told by the server (src/server/ops-alert.ts).
 const [notSaved,setNotSaved]=useState(false);
 const load=async(reason:'open'|'data_changed')=>{
  setStatus(s=>s==='ready'?'ready':'loading');
  try{
   let refused=false;
   try{const f=await api(`projects/${projectId}/next-best-actions/ensure-fresh`,'POST',{reason});refused=f?.preparing===true;if(reason==='data_changed')onCleaned()}catch{refused=true/* keep last state */}
   const r=await api(`projects/${projectId}/next-best-actions/home`);
   setRows((r?.items??[]) as TodayRow[]);setNotSaved(refused);setStatus('ready');
  }catch{setStatus('error')}
 };
 // Owner decision (12 Dec. 2026): « Recalculer » on Aujourd'hui, on every screen size — the same action and rule as the
 // button of « À faire » (POST …/compute: entitlement checked by the server), then the same read as the screen.
 const [trial,setTrial]=useState<boolean|null>(null);
 const [recomputing,setRecomputing]=useState(false);const [recomputeError,setRecomputeError]=useState(false);
 const recompute=async()=>{
  setRecomputing(true);setRecomputeError(false);
  try{const f=await api(`projects/${projectId}/next-best-actions/compute`,'POST',{});const r=await api(`projects/${projectId}/next-best-actions/home`);setRows((r?.items??[]) as TodayRow[]);setNotSaved(f?.preparing===true);setStatus('ready')}
  catch{setRecomputeError(true);setNotSaved(true)}finally{setRecomputing(false)}
 };
 useEffect(()=>{if(mounted.current&&!dirty)return;if(!mounted.current)track('ZF_TODAY_VIEWED');mounted.current=true;void load(dirty?'data_changed':'open')},[projectId,dirty]);// eslint-disable-line react-hooks/exhaustive-deps
 const model=rows?todayV2(rows,locale):null;const preparing=notSaved&&!!model&&model.counts.contact===0&&hasTarget!==false;
 useEffect(()=>{if(model&&model.total>0)track('ZF_FIRST_RECOMMENDATION_VISIBLE')},[rows]);// eslint-disable-line react-hooks/exhaustive-deps
 const current=panel&&model?[...model.cards,...model.watched,...model.identify].find(c=>c.id===panel.id)??null:null;
 useEffect(()=>{if(panel&&model&&!current)setPanel(null)},[panel,model,current]);

 const openPanel=(c:V2Card,mode:PanelMode)=>{setAdvanced(false);setDeclareError('');setPanel({id:c.id,mode});if(mode==='why')track('ZF_WHY_OPENED')};
 // ZF1.1 actions: CONTACT / ENGAGE open the record; a signal to check and missing information open the panel.
 const act=(c:V2Card)=>{
  if(c.action.kind==='VERIFY_SIGNAL'&&c.action.signalId){openPanel(c,'verify');return}
  if(c.action.kind==='VERIFY_INFORMATION'){openPanel(c,'complete');return}
  if(c.action.kind==='IDENTIFY'){openPanel(c,'identify');return}
  track('ZF_FIRST_MEANINGFUL_ACTION');onOpenProspect(c.prospectId);
 };
 const review=async(c:V2Card,decision:'verify'|'reject')=>{
  if(!c.action.signalId)return;setBusy(true);setNote('');
  // The review marks the data as changed (page api wrapper): the dirty effect recomputes once.
  try{await api(`signals/${c.action.signalId}/review`,'POST',{decision});track('ZF_FIRST_MEANINGFUL_ACTION');setPanel(null);setNote(tr(decision==='verify'?'today.verified':'today.rejected'))}
  catch(e){setNote(String((e as Error).message))}finally{setBusy(false)}
 };
 // UI-4: POST /evidence USER_DECLARED. The page api wrapper marks the data as changed: the dirty effect recomputes once
 // (ensure-fresh, data_changed) — no other recomputation here. The author is the session, never sent from here.
 const declare=async(c:V2Card,v:{criterion:string;value:boolean;note:string})=>{
  if(declaring.current)return;declaring.current=true;setBusy(true);setDeclareError('');
  try{await api('evidence','POST',{prospect_id:c.prospectId,criterion:v.criterion,value:v.value,status:'USER_DECLARED',...(v.note?{note:v.note}:{})});
   track('ZF_FIRST_MEANINGFUL_ACTION');setPanel(null);setNote(t.declareSaved)}
  catch(e){setDeclareError(`${t.declareError} ${String((e as Error)?.message??'')}`.trim())}
  finally{declaring.current=false;setBusy(false)}
 };
 const toggle=(f:Filter)=>(on:boolean)=>setFilter(on?f:null);
 const visible=!model?[]:filter==='watch'?model.watched:model.cards.filter(c=>!filter||c.section===filter);
 const panelTitle=panel?.mode==='identify'?IDENTIFY_TEXT[locale].title:panel?.mode==='complete'?t.completeTitle:panel?.mode==='verify'?t.verifyTitle:panel?.mode==='declare'?t.declareTitle:t.whyTitle;

 return <div className="pos-today">
  <div className="pos-today__main">
   <header className="pos-today__head">
    <h2 className="pos-today__title">{tr('today.title')}</h2>
    {model&&model.counts.contact>0&&<ChipGroup label={t.filters} variant="segmented">
     <Chip tone="contact" count={model.counts.contact} pressed={filter==='contact'} onPressedChange={toggle('contact')}>{t.contact}</Chip>
     <Chip tone="verify" count={model.counts.verify} pressed={filter==='verify'} onPressedChange={toggle('verify')}>{t.verify}</Chip>
     <Chip tone="watch" count={model.counts.watched} pressed={filter==='watch'} onPressedChange={toggle('watch')}>{t.watch}</Chip>
    </ChipGroup>}
    {/* v1.3.x: accounts whose FIT is not documented yet — counted apart from the ones set aside; no card, so no filter. */}
    {model&&model.counts.document>0&&<p className="pos-today__document" data-testid="today-document">{t.toDocument} · {model.counts.document}</p>}
    {/* Owner decision (22 Dec. 2026): not during a trial (its companies are verified by themselves); shown once the server said there is none. */}
    {trial===false&&<Button size="sm" variant="secondary" className="pos-today__recompute" data-testid="today-recompute" loading={recomputing} onClick={()=>void recompute()}>{recomputing?t.recomputing:t.recompute}</Button>}
   </header>
   {recomputeError&&!preparing&&<p className="pos-banner pos-banner--verify" role="status" data-testid="today-recompute-error">{t.recomputeFailed}</p>}
   {preparing&&<div className="pos-banner" role="status" data-testid="today-preparing"><p>{t.preparing}</p></div>}
   {model&&!preparing&&<p className="pos-visually-hidden" role="status">{todaySummary(locale,{contact:model.counts.contact,verify:model.counts.verify,watched:model.counts.watched}).join(' ')}</p>}
   {paywall&&<div className="pos-banner pos-banner--verify" role="status"><p>{paywall.text}</p><Button size="sm" variant="primary" onClick={paywall.onAction}>{paywall.action}</Button>
    <button type="button" className="pos-iconbtn" aria-label={t.dismiss} onClick={paywall.onDismiss}><Icon name="close" size={18}/></button></div>}
   {/* Migration 093: the trial of the watch (title, the watch first, then Solo or Pro). Nothing outside a trial. */}
   <TrialBanner projectId={projectId} api={api} onOffers={onOffers} onTrial={setTrial} onVerified={()=>{setVerifiedTick(n=>n+1);void load('data_changed')}}/>
   {offer&&<RecapOffer api={api} locale={locale} onClose={()=>setOffer(false)}/>}
   {(note||(!offer&&notice))&&<div className="pos-banner" role="status"><p>{note||notice}</p><button type="button" className="pos-iconbtn" aria-label={t.dismiss} onClick={()=>{setNote('');onDismissNotice()}}><Icon name="close" size={18}/></button></div>}
   {status==='loading'&&!model&&<div className="pos-today__skeleton" role="status" aria-label={tr('today.loading')}><span/><span/></div>}
   {status==='error'&&<div className="pos-banner pos-banner--error" role="alert"><p>{tr('today.error')}</p><Button size="sm" variant="secondary" onClick={()=>void load('open')}>{tr('today.retry')}</Button></div>}
   {/* Owner decision (6 Dec. 2026): no company to contact = a useful empty day, never a list of companies waiting. */}
   {/* Owner decision (6 Dec. 2026, after the Today fix): the empty day stays inside the app — no external link. Its button opens
       « Votre cible » on the website field; the count comes from watch_preview for the organization's own department, and
       only when that department is known (nothing otherwise, never a guess). */}
   {/* Owner decision (20 Dec. 2026): this invitation to paste the site disappears once the target is saved (a watch profile). */}
   {model&&model.counts.contact===0&&hasTarget===false&&<div className="pos-empty pos-card" data-testid="today-no-contact"><p className="pos-empty__title">{t.noContactTitle}</p>
    <p className="pos-empty__body">{t.noContactBody}</p>
    {preview!==null&&preview>0&&<p className="pos-empty__preview" data-testid="today-home-preview">{t.preview(preview,previewScope)}</p>}
    {onTarget?<Button size="sm" variant="primary" onClick={onTarget}>{t.noContactAction}</Button>
     :<Button size="sm" variant="secondary" iconStart="search" onClick={onSearch}>{t.search}</Button>}</div>}
   {model&&model.counts.contact>0&&visible.length===0&&filter&&<div className="pos-empty pos-card"><p className="pos-empty__title">{t.filteredEmpty[filter]}</p>
    <Button size="sm" variant="secondary" onClick={()=>setFilter(null)}>{t.showAll}</Button></div>}
   {model&&model.counts.contact>0&&visible.length>0&&<ol className="pos-today__list">
    {visible.map(c=><Card key={c.id} card={c} locale={locale} busy={busy} onAct={act} onWhy={x=>openPanel(x,'why')} whyOpen={panel?.id===c.id&&panel.mode==='why'}/>)}
   </ol>}
   {model&&<IdentifyBlock cards={model.identify} locale={locale} busy={busy} onIdentify={c=>openPanel(c,'identify')}/>}
   {/* Migration 075: the official notices waiting for a person's one-click confirmation (each opens its record). */}
   <NoticesBlock key={`notices-${verifiedTick}`} projectId={projectId} api={api} locale={locale} onOpen={onOpenProspect}/>
   {/* Migration 081: the open public tenders (BOAMP) of the project's trade and zone, sorted by deadline. */}
   <TendersBlock projectId={projectId} api={api} locale={locale} onTarget={onTarget}/>
   {/* Morning recap (migration 040): the member's own opt-in, shown only where the server can send it. Owner decision
       (6 Dec. 2026): hidden here until the target is confirmed (a watch profile exists); always in the settings. */}
   {hasTarget&&<MorningDigestToggle api={api} locale={locale}/>}
  </div>
  <ContextPanel open={!!current} onClose={()=>setPanel(null)} title={panelTitle} locale={locale}>
   {current&&panel?.mode==='why'&&<>
    <Level2 card={current} locale={locale}/>
    <div className="pos-panel__actions"><ActionButton card={current} busy={busy} onAct={act} full/></div>
    <button type="button" className="pos-disclosure" aria-expanded={advanced} aria-controls={`pos-l3-${current.id}`}
     onClick={()=>{const next=!advanced;setAdvanced(next);if(next)track('ZF_ADVANCED_DETAILS_OPENED')}}>
     <span>{t.advanced}</span><Icon name="chevron-down" size={18} className={advanced?'pos-disclosure__open':undefined}/></button>
    <div id={`pos-l3-${current.id}`} hidden={!advanced}>{advanced&&<Level3 card={current} locale={locale}/>}</div>
   </>}
   {current&&panel?.mode==='complete'&&<div className="pos-complete" data-testid="today-complete">
    <p className="pos-panel__name">{current.name}</p>
    {current.signal&&<SignalLine s={current.signal} prefix={t.signalPrefix}/>}
    <p className="pos-complete__intro">{t.completeIntro}</p>
    <h3 className="pos-l2__h">{t.favourable}</h3>
    <Favourable card={current} locale={locale}/>
    <h3 className="pos-l2__h">{t.missing}</h3>
    <Missing card={current} locale={locale}/>
    <div className="pos-panel__actions">
     <Button variant="primary" size="md" fullWidth disabled={busy} onClick={()=>{track('ZF_FIRST_MEANINGFUL_ACTION');setPanel(null);onOpenProspect(current.prospectId)}}>{t.openRecord}</Button>
     <Button variant="secondary" size="md" fullWidth iconStart="declared" disabled={busy||!criteria.length} onClick={()=>openPanel(current,'declare')}>{t.declare}</Button>
    </div>
   </div>}
   {current&&panel?.mode==='declare'&&<DeclareForm key={current.id} card={current} criteria={criteria} locale={locale} busy={busy} error={declareError}
    onSubmit={v=>void declare(current,v)}/>}
   {current&&panel?.mode==='identify'&&<div className="pos-complete" data-testid="today-identify-panel">
    <p className="pos-panel__name">{current.name}</p>
    <p className="pos-complete__intro">{t.identifyHint}</p>
    <PublicRecordsControl prospectId={current.prospectId} api={api} locale={locale} disabled={busy} onBusyChange={setBusy} buttonLabel={t.identifySearch} hideHint
     onSaved={async()=>{track('ZF_FIRST_MEANINGFUL_ACTION');setPanel(null);await load('data_changed')}}/>
   </div>}
   {current&&panel?.mode==='verify'&&<div className="pos-verify" data-testid="today-verify">
    <p className="pos-panel__name">{current.name}</p>
    {current.signal&&<SignalLine s={current.signal} prefix={t.signalPrefix}/>}
    {current.level2.proof&&<p className="pos-l2__quote">{current.level2.proof}</p>}
    {current.level2.source?.url&&<p><a href={current.level2.source.url} target="_blank" rel="noreferrer">{tr('nba.openSource')} — {current.level2.source.label} <Icon name="external" size={14}/></a></p>}
    <p className="pos-complete__intro">{tr('today.verifyHint')}</p>
    <div className="pos-panel__actions">
     <Button variant="primary" size="md" fullWidth disabled={busy} loading={busy} onClick={()=>void review(current,'verify')}>{tr('today.verifyConfirm')}</Button>
     <Button variant="secondary" size="md" fullWidth disabled={busy} onClick={()=>void review(current,'reject')}>{tr('today.verifyReject')}</Button>
    </div>
   </div>}
  </ContextPanel>
 </div>;
}
