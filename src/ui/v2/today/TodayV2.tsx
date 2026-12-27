'use client';
// Today 2.0 (UI-3, docs/UI_V2.md) — the V2 presentation of "Aujourd'hui", rendered by the v2 shell only when
// UI_V2_ENABLED and ZERO_FRICTION_TODAY_ENABLED are both on. Same data and same calls as TodayPanel (ensure-fresh then
// home, recomputation only when stale or after a data change), same engine order, same ZF1.1 actions. Nothing here
// sends, posts or contacts anyone, and no information is ever recorded without its source (USER_DECLARED is UI-4).
// Owner request (27 Dec. 2026, one style for ProspectOS): how many companies to call this week, then ONE card, the first
// company to call, with the only main button; the others are lines. The event and its date come before anything else, the
// pink marks it once. A state is written only where it changes what the client has to do: the companies to confirm are
// one folded line under the list, those with nothing to do are not said. The phone number and the reasons are in the record.
import {useEffect,useRef,useState} from 'react';
import './today.css';
import {translate,todaySummary,type TKey} from '../../../i18n/index.ts';
import type {TodayRow} from '../../../nba/today.ts';
import type {ZfKind} from '../../../server/ux-events.ts';
import type {Locale} from '../../../i18n/locale.ts';
import {Button,Icon} from '../primitives.tsx';
import {ContextPanel} from '../panels.tsx';
import {reasonOf} from '../fresh.ts';
import {todayV2,readOn,IDENTIFY_TEXT,type V2Card} from './model.ts';
import {parisDay} from '../../../domain/paris-day.ts';
import type {LastReading} from '../../../nba/last-reading.ts';
import {PublicRecordsControl} from '../../../components/PublicRecordsControl.tsx';
import {MorningDigestToggle} from './MorningDigestToggle.tsx';
import {RecapOffer} from './RecapOffer.tsx';
import {takeTargetConfirmed} from './recap-offer.ts';
import {NoticesBlock} from './NoticesBlock.tsx';
import {TendersBlock} from './TendersBlock.tsx';
import {TrialBanner} from './TrialBanner.tsx';

type Api=(path:string,method?:string,body?:unknown)=>Promise<any>;
type PanelMode='complete'|'verify'|'declare'|'identify';
// criteria: the project's ICP (key + label), for a declaration without a source (UI-4).
export type TodayV2Props={projectId:string;api:Api;locale:Locale;dirty:boolean;onCleaned:()=>void;onOpenProspect:(id:string)=>void;criteria:{key:string;label:string}[];
 track:(k:ZfKind)=>void;onSearch:()=>void;notice:string;onDismissNotice:()=>void;
 paywall:{text:string;action:string;onAction:()=>void;onDismiss:()=>void}|null;
 // « Votre cible » (owner decision, 6 Dec. 2026): where the empty day sends the person.
 onTarget?:()=>void;
 // Migration 093 (owner decision, 20 Dec. 2026): opens the offers dialog from the trial banner (Solo or Pro).
 onOffers?:()=>void};

export const TODAY_TEXT:Record<Locale,{
 toCall:(n:number)=>string;stillToCall:(n:number)=>string;nothingToCall:string;nothingNew:string;everyNight:string;lastRead:(d:string)=>string;widen:string;reach:string;notice:string;page:string;toConfirm:(n:number)=>string;talking:(n:number)=>string;
 completeTitle:string;verifyTitle:string;favourable:string;missing:string;verified:string;undocumented:string;nothingVerified:string;nothingMissing:string;
 completeIntro:string;openRecord:string;declare:string;search:string;
 declareTitle:string;declareCriterion:string;declareValue:string;declareMet:string;declareNotMet:string;declareNote:string;declareNoteHint:string;
 declareWarning:string;declareSave:string;declareSaved:string;declareError:string;declaredByYou:string;declaredNotMet:string;estimatedToCheck:string;
 dismiss:string;recompute:string;recomputing:string;recomputeFailed:string;preparing:string;
 noContactTitle:string;noContactBody:string;noContactAction:string;preview:(n:number,scope?:'department'|'zone')=>string;identifyHint:string;identifySearch:string}>={
 fr:{toCall:n=>n===1?'1 entreprise à\u00a0appeler cette semaine':`${n} entreprises à\u00a0appeler cette semaine`,stillToCall:n=>n===1?'1 entreprise encore à\u00a0appeler':`${n} entreprises encore à\u00a0appeler`,
  nothingToCall:'Aucune entreprise à\u00a0appeler pour le moment',nothingNew:'Rien de nouveau aujourd’hui.',everyNight:'Nous relisons les annonces chaque nuit.',
  lastRead:d=>`Dernière relecture : ${d}.`,widen:'Agrandir ma zone',reach:'Voir comment la joindre',notice:'Annonce officielle',page:'Voir la page',
  toConfirm:n=>n===1?'1 entreprise à confirmer':`${n} entreprises à confirmer`,talking:n=>n===1?'1 conversation en cours':`${n} conversations en cours`,
  completeTitle:'Que manque-t-il pour décider ?',verifyTitle:'Vérifier le signal',favourable:'Ce qui correspond déjà',
  missing:'Ce qui manque pour décider',verified:'Vérifié',undocumented:'Non documenté',nothingVerified:'Aucun critère vérifié pour l’instant.',
  nothingMissing:'Aucune information manquante.',
  completeIntro:'Une information compte quand elle est documentée par une source (lien et extrait). Ajoutez-la depuis la fiche de l’entreprise ; la recommandation se met à jour ensuite.',
  openRecord:'Ouvrir la fiche pour ajouter une preuve',declare:'Déclarer une information sans source',
  declareTitle:'Déclarer une information',declareCriterion:'Critère de votre cible',declareValue:'Ce que vous savez',declareMet:'Ce critère est rempli',
  declareNotMet:'Ce critère n’est pas rempli',declareNote:'Note (facultative)',declareNoteHint:'280 caractères au plus.',
  declareWarning:'Cette information vient de vous. Elle n’est pas considérée comme une preuve vérifiée.',declareSave:'Enregistrer',
  declareSaved:'Information enregistrée. Elle vient de vous : elle n’est pas une preuve vérifiée.',declareError:'L’information n’a pas pu être enregistrée.',
  declaredByYou:'Déclaré par vous',declaredNotMet:'Déclaré non rempli par vous',estimatedToCheck:'Estimé, à vérifier',
  search:'Lancer une recherche',dismiss:'Fermer le message',recompute:'Recalculer',recomputing:'Recalcul…',preparing:'Nous préparons votre liste, revenez dans quelques minutes.',recomputeFailed:'Le recalcul n’a pas abouti : les recommandations affichées sont les dernières calculées.',
  noContactTitle:'Collez l’adresse de votre site, on vous montre vos premières entreprises',
  noContactBody:'En quelques secondes : les entreprises qui viennent de transférer leur siège, d’être reprises ou créées autour de vous, et que vous pouvez contacter.',
  noContactAction:'Voir mes entreprises',preview:(n,scope)=>{const w=scope==='zone'?'votre zone':'votre département';return n===1?`1 entreprise contactable dans ${w} ce mois-ci`:`${n.toLocaleString('fr-FR')} entreprises contactables dans ${w} ce mois-ci`},
  identifyHint:'Choisissez la bonne entreprise parmi celles du registre. Rien n’est enregistré tant que vous n’avez pas choisi.',identifySearch:'Voir les entreprises du registre'},
 en:{toCall:n=>n===1?'1 company to call this week':`${n} companies to call this week`,stillToCall:n=>n===1?'1 company still to call':`${n} companies still to call`,
  nothingToCall:'No company to call for now',nothingNew:'Nothing new today.',everyNight:'We read the notices again every night.',
  lastRead:d=>`Last reading: ${d}.`,widen:'Widen my area',reach:'See how to reach them',notice:'Official notice',page:'See the page',
  toConfirm:n=>n===1?'1 company to confirm':`${n} companies to confirm`,talking:n=>n===1?'1 conversation in progress':`${n} conversations in progress`,
  completeTitle:'What is missing to decide?',verifyTitle:'Check the signal',favourable:'Already matching',
  missing:'Missing to decide',verified:'Verified',undocumented:'Not documented',nothingVerified:'No verified criterion yet.',
  nothingMissing:'Nothing missing.',
  completeIntro:'A piece of information counts once a source documents it (link and excerpt). Add it from the company record; the recommendation is then updated.',
  openRecord:'Open the record to add evidence',declare:'Declare information without a source',
  declareTitle:'Declare information',declareCriterion:'Criterion of your target',declareValue:'What you know',declareMet:'This criterion is met',
  declareNotMet:'This criterion is not met',declareNote:'Note (optional)',declareNoteHint:'280 characters at most.',
  declareWarning:'This information comes from you. It is not considered verified evidence.',declareSave:'Save',
  declareSaved:'Information saved. It comes from you: it is not verified evidence.',declareError:'The information could not be saved.',
  declaredByYou:'Declared by you',declaredNotMet:'Declared not met by you',estimatedToCheck:'Estimated, to check',
  search:'Run a search',dismiss:'Dismiss message',recompute:'Recompute',recomputing:'Recomputing…',preparing:'We are preparing your list, come back in a few minutes.',recomputeFailed:'The recomputation did not finish: the recommendations shown are the last ones computed.',
  noContactTitle:'Paste your website address, we show you your first companies',
  noContactBody:'In a few seconds: the companies around you that have just moved their head office, been taken over or been created, and that you can contact.',
  noContactAction:'See my companies',preview:(n,scope)=>{const w=scope==='zone'?'your area':'your department';return n===1?`1 company you can contact in ${w} this month`:`${n.toLocaleString('en-GB')} companies you can contact in ${w} this month`},
  identifyHint:'Pick the right company among those of the register. Nothing is saved until you choose.',identifySearch:'See the companies of the register'},
};

// « Reprise annoncée il y a 4 jours », then « Restaurant, Lyon 3e » on its own line. The pink only on the first company.
function Event({c,first}:{c:V2Card;first?:boolean}){
 return <>{c.fresh&&<p className="pos-fresh" data-lead="event">{first?<mark>{c.fresh.event}</mark>:c.fresh.event}</p>}
  {c.detail&&<p className="pos-tcard__activity" data-lead="activity">{c.detail}</p>}</>;
}

// The first company to call, the only card and the only main button of the screen.
// panelOpen: the panel beside it has the main button for now, so that there is never two of them on the screen.
function FirstCard({card,locale,busy,panelOpen,onAct}:{card:V2Card;locale:Locale;busy:boolean;panelOpen:boolean;onAct:(c:V2Card)=>void}){
 const t=TODAY_TEXT[locale];const titleId=`pos-tcard-${card.id}`;const why=card.lead?reasonOf(card.lead.whyNow):card.explanation;
 return <article className="pos-tcard" aria-labelledby={titleId} data-testid="today-v2-card">
  <h3 id={titleId} className="pos-tcard__name">{card.name}</h3>
  <Event c={card} first/>
  {why&&<p className="pos-tcard__why" data-lead="why">{why}</p>}
  {card.note&&<p className="pos-tcard__note">{card.note}</p>}
  <Button variant={panelOpen?'secondary':'primary'} size="lg" fullWidth disabled={busy} onClick={()=>onAct(card)} data-action={card.action.kind}>{t.reach}</Button>
  {card.noticeUrl&&<a className="pos-textlink" href={card.noticeUrl} target="_blank" rel="noreferrer">{card.lead?t.notice:t.page}</a>}
 </article>;
}

// Every other company: one line of the list, the whole line opens it. `action`: what there is to do, when it is not « call ».
function Row({card,locale,busy,onAct}:{card:V2Card;locale:Locale;busy:boolean;onAct:(c:V2Card)=>void}){
 const titleId=`pos-tcard-${card.id}`;const todo=card.action.kind==='PREPARE_MESSAGE'?null:card.action.label;
 return <li className="pos-trow" data-testid="today-v2-row">
  <h4 id={titleId} className="pos-trow__name"><button type="button" className="pos-trow__open" disabled={busy} data-action={card.action.kind} aria-describedby={todo?`${titleId}-todo`:undefined} onClick={()=>onAct(card)}>{card.name}</button></h4>
  <Event c={card}/>
  {todo&&<p id={`${titleId}-todo`} className="pos-trow__todo">{todo}</p>}
 </li>;
}
const Rows=({cards,...p}:{cards:V2Card[];locale:Locale;busy:boolean;onAct:(c:V2Card)=>void})=><ol className="pos-trows">{cards.map(c=><Row key={c.id} card={c} {...p}/>)}</ol>;

// How each criterion is known (UI-4): verified (green, with a source), declared by the person (neutral person icon,
// never green), estimated from a source not yet checked, or not documented. Rows stored before UI-4 keep their display.
function Favourable({card,locale}:{card:V2Card;locale:Locale}){
 const t=TODAY_TEXT[locale];const items=card.level2.favourableItems;
 if(!items.length)return <p className="pos-l2__empty">{t.nothingVerified}</p>;
 return <ul className="pos-checks">{items.map((f,i)=>f.basis==='declared'
  ?<li key={i} data-basis="declared"><span>{f.text??f.label}<small>{t.declaredByYou}</small></span></li>
  :f.basis==='note'?<li key={i} data-basis="note"><span>{f.text??f.label}</span></li>
  :f.basis==='estimated'?<li key={i} data-basis="estimated"><span>{f.text??f.label}<small>{t.estimatedToCheck}</small></span></li>
  :<li key={i} data-basis={f.basis}><span>{f.text??f.label}<small>{t.verified}</small></span></li>)}</ul>;
}
function Missing({card,locale}:{card:V2Card;locale:Locale}){
 const t=TODAY_TEXT[locale];const items=card.level2.missingItems;
 if(!items.length)return <p className="pos-l2__empty">{t.nothingMissing}</p>;
 return <ul className="pos-checks">{items.map((m,i)=>m.basis==='declared_false'
  ?<li key={i} data-basis="declared_false"><span>{m.text??m.label}<small>{t.declaredNotMet}</small></span></li>
  :m.basis==='note'?<li key={i} data-basis="note"><span>{m.text??m.label}</span></li>
  :<li key={i} data-basis="undocumented"><span>{m.text??m.label}<small>{t.undocumented}</small></span></li>)}</ul>;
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
  <p id={`${id}-warning`} className="pos-declare__warning">{t.declareWarning}</p>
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

// The company a panel speaks about: its name, then what has just changed.
function PanelTop({card}:{card:V2Card}){return <><p className="pos-panel__name">{card.name}</p><Event c={card}/></>}

// Owner decision (6 Dec. 2026): the companies not identified yet are never listed one by one — one folded block, its count,
// and for each one the same plain sentence and « Identifier l'entreprise », which opens the register's candidates.
function IdentifyBlock({cards,locale,busy,onIdentify}:{cards:V2Card[];locale:Locale;busy:boolean;onIdentify:(c:V2Card)=>void}){
 const [open,setOpen]=useState(false);const x=IDENTIFY_TEXT[locale];
 if(!cards.length)return null;
 return <section className="pos-identify" data-testid="today-identify">
  <button type="button" className="pos-disclosure" aria-expanded={open} aria-controls="pos-identify-list" onClick={()=>setOpen(!open)}>
   <span>{x.block(cards.length)}</span><Icon name="chevron-down" size={18} className={open?'pos-disclosure__open':undefined}/></button>
  <ul id="pos-identify-list" className="pos-identify__list" hidden={!open}>{open&&cards.map(c=><li key={c.id} className="pos-identify__item">
   <p className="pos-identify__name">{c.name}</p>
   <p className="pos-identify__body">{c.explanation}</p>
   <Button variant="secondary" size="sm" disabled={busy} onClick={()=>onIdentify(c)} data-action="IDENTIFY">{c.action.label}</Button>
  </li>)}</ul>
 </section>;
}

export function TodayV2({projectId,api,locale,dirty,onCleaned,onOpenProspect,criteria,track,onSearch,notice,onDismissNotice,paywall,onTarget,onOffers}:TodayV2Props){
 const t=TODAY_TEXT[locale];const tr=(k:TKey)=>translate(locale,k);
 const [rows,setRows]=useState<TodayRow[]|null>(null);const [status,setStatus]=useState<'loading'|'ready'|'error'>('loading');
 const [panel,setPanel]=useState<{id:string;mode:PanelMode}|null>(null);const [confirmOpen,setConfirmOpen]=useState(false);
 const [busy,setBusy]=useState(false);const [note,setNote]=useState('');const [declareError,setDeclareError]=useState('');
 const mounted=useRef(false);const declaring=useRef(false);
 // Owner decision (7 Dec. 2026): right after « C'est bon », the morning recap is offered once (it says « Votre cible est
 // enregistrée » itself, so the plain notice is not repeated while the offer is shown).
 const [offer,setOffer]=useState(()=>takeTargetConfirmed(projectId));
 // The confirmed target (watch_profiles, migration 072) and the empty day's count: read once per project, never blocking.
 // 094: each time the trial's verification moved, Today and its blocks are read again.
 const [verifiedTick,setVerifiedTick]=useState(0);
 const [hasTarget,setHasTarget]=useState<boolean|null|undefined>(null);const [preview,setPreview]=useState<number|null>(null);const [previewScope,setPreviewScope]=useState<'department'|'zone'>('department');// undefined: could not be read
 // When the notices were last read, and whether a company arrived today (src/nba/last-reading.ts). undefined: being read; null: not known.
 const [reading,setReading]=useState<LastReading|null|undefined>(undefined);
 useEffect(()=>{let live=true;
  api(`projects/${projectId}/last-reading`).then(r=>{if(live)setReading(r&&'new_today' in r?r as LastReading:null)}).catch(()=>{if(live)setReading(null)});
  return()=>{live=false}// Read again only when the trial's verification moved: the page's api wrapper is a new function at every render.
  // eslint-disable-next-line react-hooks/exhaustive-deps
 },[projectId,verifiedTick]);
 useEffect(()=>{let live=true;setHasTarget(null);setPreview(null);
  api(`projects/${projectId}/watch-profile`).then(r=>{if(live)setHasTarget(!!r?.profile)}).catch(()=>{if(live)setHasTarget(undefined)});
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
 // explains: the trial's banner already says why the list is empty (being verified, area not read yet…): nothing is added to it.
 const [trial,setTrial]=useState<boolean|null>(null);const [explains,setExplains]=useState(false);
 const [recomputing,setRecomputing]=useState(false);const [recomputeError,setRecomputeError]=useState(false);
 const recompute=async()=>{
  setRecomputing(true);setRecomputeError(false);
  try{const f=await api(`projects/${projectId}/next-best-actions/compute`,'POST',{});const r=await api(`projects/${projectId}/next-best-actions/home`);setRows((r?.items??[]) as TodayRow[]);setNotSaved(f?.preparing===true);setStatus('ready')}
  catch{setRecomputeError(true);setNotSaved(true)}finally{setRecomputing(false)}
 };
 useEffect(()=>{if(mounted.current&&!dirty)return;if(!mounted.current)track('ZF_TODAY_VIEWED');mounted.current=true;void load(dirty?'data_changed':'open')},[projectId,dirty]);// eslint-disable-line react-hooks/exhaustive-deps
 const model=rows?todayV2(rows,locale):null;const preparing=notSaved&&!!model&&model.counts.contact===0&&hasTarget!==false;
 useEffect(()=>{if(model&&model.total>0)track('ZF_FIRST_RECOMMENDATION_VISIBLE')},[rows]);// eslint-disable-line react-hooks/exhaustive-deps
 const current=panel&&model?[...model.cards,...model.identify].find(c=>c.id===panel.id)??null:null;
 useEffect(()=>{if(panel&&model&&!current)setPanel(null)},[panel,model,current]);

 const openPanel=(c:V2Card,mode:PanelMode)=>{setDeclareError('');setPanel({id:c.id,mode})};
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
 const of=(section:V2Card['section'])=>model?model.cards.filter(c=>c.section===section):[];
 const [first,...others]=of('contact');const toConfirm=of('verify'),talking=of('engage');const list={locale,busy,onAct:act};
 // No company to call = a useful empty day, never a list of companies waiting (owner decision, 6 Dec. 2026).
 const noTarget=!!model&&!first&&hasTarget===false,calm=!!model&&!first&&!preparing&&hasTarget!==false&&hasTarget!==null&&trial!==null&&reading!==undefined&&!explains;
 // Owner request (27 Dec. 2026): a day without a new company says so, with the date of the last reading, then the companies of the
 // previous days still to call. Said only when it is known: nothing arrived today, not even a company already called, and every
 // company shown arrived before today.
 const nothingNew=reading?.new_today===false&&!explains&&(calm||of('contact').every(c=>c.arrived!==null&&c.arrived<parisDay(new Date())));
 const title=first?(nothingNew?t.nothingNew:t.toCall(model!.counts.contact)):calm?(nothingNew?t.nothingNew:t.nothingToCall):tr('today.title');
 const read=reading?.read_at?readOn(reading.read_at,locale):null;
 const panelTitle=panel?.mode==='identify'?IDENTIFY_TEXT[locale].title:panel?.mode==='complete'?t.completeTitle:panel?.mode==='verify'?t.verifyTitle:t.declareTitle;

 return <div className="pos-today">
  <div className="pos-today__main">
   {!noTarget&&<h2 className="pos-today__title">{title}</h2>}
   {recomputeError&&!preparing&&<p className="pos-banner" role="status" data-testid="today-recompute-error">{t.recomputeFailed}</p>}
   {preparing&&<div className="pos-banner" role="status" data-testid="today-preparing"><p>{t.preparing}</p></div>}
   {model&&!preparing&&<p className="pos-visually-hidden" role="status">{todaySummary(locale,{contact:model.counts.contact,verify:model.counts.verify,watched:model.counts.watched}).join(' ')}</p>}
   {paywall&&<div className="pos-banner" role="status"><p>{paywall.text}</p><Button size="sm" variant="secondary" onClick={paywall.onAction}>{paywall.action}</Button>
    <button type="button" className="pos-iconbtn" aria-label={t.dismiss} onClick={paywall.onDismiss}><Icon name="close" size={18}/></button></div>}
   {/* Migration 093: the trial of the watch (title, the watch first, then Solo or Pro). Nothing outside a trial. */}
   <TrialBanner projectId={projectId} api={api} onOffers={onOffers} onTrial={(on,said)=>{setTrial(on);setExplains(!!said)}} onVerified={()=>{setVerifiedTick(n=>n+1);void load('data_changed')}}/>
   {offer&&<RecapOffer api={api} locale={locale} onClose={()=>setOffer(false)}/>}
   {(note||(!offer&&notice))&&<div className="pos-banner" role="status"><p>{note||notice}</p><button type="button" className="pos-iconbtn" aria-label={t.dismiss} onClick={()=>{setNote('');onDismissNotice()}}><Icon name="close" size={18}/></button></div>}
   {status==='loading'&&!model&&<div className="pos-today__skeleton" role="status" aria-label={tr('today.loading')}><span/><span/></div>}
   {status==='error'&&<div className="pos-banner pos-banner--error" role="alert"><p>{tr('today.error')}</p><Button size="sm" variant="secondary" onClick={()=>void load('open')}>{tr('today.retry')}</Button></div>}
   {/* Owner decision (6 Dec. 2026, after the Today fix): the empty day stays inside the app, no external link. Its button opens
       « Votre cible » on the website field; the count comes from watch_preview for the organization's own department, and
       only when that department is known (nothing otherwise, never a guess). */}
   {/* Owner decision (20 Dec. 2026): this invitation to paste the site disappears once the target is saved (a watch profile). */}
   {noTarget&&<div className="pos-empty" data-testid="today-no-contact"><h2 className="pos-today__title">{t.noContactTitle}</h2>
    <p className="pos-empty__body">{t.noContactBody}</p>
    {preview!==null&&preview>0&&<p className="pos-empty__preview" data-testid="today-home-preview">{t.preview(preview,previewScope)}</p>}
    {onTarget?<Button size="lg" variant="primary" onClick={onTarget}>{t.noContactAction}</Button>
     :<Button size="lg" variant="secondary" onClick={onSearch}>{t.search}</Button>}</div>}
   {(calm||(first&&nothingNew))&&<p className="pos-empty__body" data-testid="today-nothing">{t.everyNight}{read&&` ${t.lastRead(read)}`}</p>}
   {calm&&onTarget&&<p className="pos-today__widen"><Button size="lg" variant="primary" onClick={onTarget} data-testid="today-widen">{t.widen}</Button></p>}
   {first&&nothingNew&&<h3 className="pos-today__still">{t.stillToCall(model!.counts.contact)}</h3>}
   {first&&<FirstCard card={first} panelOpen={!!current} {...list}/>}
   {others.length>0&&<Rows cards={others} {...list}/>}
   {first&&talking.length>0&&<section className="pos-today__part"><h3>{t.talking(talking.length)}</h3><Rows cards={talking} {...list}/></section>}
   {/* Owner request (27 Dec. 2026): « Si le client doit agir, mets une ligne simple en bas de la liste. Sinon, rien. » The companies
       to confirm are that line; the watched ones, with nothing to do, are not said here (they stay in « Prospects »). */}
   {!noTarget&&toConfirm.length>0&&<section className="pos-identify" data-testid="today-confirm">
    <button type="button" className="pos-disclosure" aria-expanded={confirmOpen} aria-controls="pos-confirm-list" onClick={()=>setConfirmOpen(!confirmOpen)}>
     <span>{t.toConfirm(toConfirm.length)}</span><Icon name="chevron-down" size={18} className={confirmOpen?'pos-disclosure__open':undefined}/></button>
    <div id="pos-confirm-list" hidden={!confirmOpen}>{confirmOpen&&<Rows cards={toConfirm} {...list}/>}</div>
   </section>}
   {model&&<IdentifyBlock cards={model.identify} locale={locale} busy={busy} onIdentify={c=>openPanel(c,'identify')}/>}
   {/* Migration 075: the official notices waiting for a person's one-click confirmation (each opens its record). */}
   <NoticesBlock key={`notices-${verifiedTick}`} projectId={projectId} api={api} locale={locale} onOpen={onOpenProspect}/>
   {/* Migration 081: the open public tenders (BOAMP) of the project's trade and zone, sorted by deadline. */}
   <TendersBlock projectId={projectId} api={api} locale={locale} onTarget={onTarget}/>
   {/* Morning recap (migration 040): the member's own opt-in, shown only where the server can send it. Owner decision
       (6 Dec. 2026): hidden here until the target is confirmed (a watch profile exists); always in the settings. */}
   {hasTarget&&<MorningDigestToggle api={api} locale={locale}/>}
   {/* Owner decision (22 Dec. 2026): not during a trial (its companies are verified by themselves); shown once the server said there is none. */}
   {trial===false&&model&&<button type="button" className="pos-textlink pos-today__recompute" data-testid="today-recompute" disabled={recomputing} aria-busy={recomputing||undefined} onClick={()=>void recompute()}>{recomputing?t.recomputing:t.recompute}</button>}
  </div>
  <ContextPanel open={!!current} onClose={()=>setPanel(null)} title={panelTitle} locale={locale}>
   {current&&panel?.mode==='complete'&&<div className="pos-complete" data-testid="today-complete">
    <PanelTop card={current}/>
    <p className="pos-complete__intro">{t.completeIntro}</p>
    <h3 className="pos-l2__h">{t.favourable}</h3>
    <Favourable card={current} locale={locale}/>
    <h3 className="pos-l2__h">{t.missing}</h3>
    <Missing card={current} locale={locale}/>
    <div className="pos-panel__actions">
     <Button variant="primary" size="md" fullWidth disabled={busy} onClick={()=>{track('ZF_FIRST_MEANINGFUL_ACTION');setPanel(null);onOpenProspect(current.prospectId)}}>{t.openRecord}</Button>
     <Button variant="secondary" size="md" fullWidth disabled={busy||!criteria.length} onClick={()=>openPanel(current,'declare')}>{t.declare}</Button>
    </div>
   </div>}
   {current&&panel?.mode==='declare'&&<DeclareForm key={current.id} card={current} criteria={criteria} locale={locale} busy={busy} error={declareError}
    onSubmit={v=>void declare(current,v)}/>}
   {current&&panel?.mode==='identify'&&<div className="pos-complete" data-testid="today-identify-panel">
    <p className="pos-panel__name">{current.name}</p>
    <p className="pos-complete__intro">{t.identifyHint}</p>
    <div className="pos-island pos-pwhy__identify"><PublicRecordsControl prospectId={current.prospectId} api={api} locale={locale} disabled={busy} onBusyChange={setBusy} buttonLabel={t.identifySearch} hideHint
     onSaved={async()=>{track('ZF_FIRST_MEANINGFUL_ACTION');setPanel(null);await load('data_changed')}}/></div>
   </div>}
   {current&&panel?.mode==='verify'&&<div className="pos-verify" data-testid="today-verify">
    <PanelTop card={current}/>
    {current.level2.proof&&<p className="pos-l2__quote">{current.level2.proof}</p>}
    {current.level2.source?.url&&<p><a href={current.level2.source.url} target="_blank" rel="noreferrer">{tr('nba.openSource')} ({current.level2.source.label})</a></p>}
    <p className="pos-complete__intro">{tr('today.verifyHint')}</p>
    <div className="pos-panel__actions">
     <Button variant="primary" size="md" fullWidth disabled={busy} loading={busy} onClick={()=>void review(current,'verify')}>{tr('today.verifyConfirm')}</Button>
     <Button variant="secondary" size="md" fullWidth disabled={busy} onClick={()=>void review(current,'reject')}>{tr('today.verifyReject')}</Button>
    </div>
   </div>}
  </ContextPanel>
 </div>;
}
