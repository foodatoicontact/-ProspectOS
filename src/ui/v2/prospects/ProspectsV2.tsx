'use client';
// Prospects 2.0 (UI-5A, docs/UI_V2.md) — the v2 "Prospects" entry: the list, then one record at a time. Rendered by the
// v2 shell only (UI_V2_ENABLED); flag OFF, app/page.tsx renders the legacy list + record exactly as before.
// Same data, same handlers, same dialogs as the legacy screen: app/page.tsx passes its own state and functions (search,
// status filter, add, export, status change, evidence, channels, outreach) — nothing here calls the API or decides.
// The components that load and review data themselves (observations, signals, public content, writing style, feedback)
// are the existing ones, rendered unchanged inside a v2-themed island (.pos-island).
// Nothing is ever sent from here: a message is prepared, approved and copied by a person.
import {useEffect,useRef,useState,type KeyboardEvent as ReactKeyboardEvent,type ReactNode} from 'react';
import './prospects.css';
import './record.css';
import {translate} from '../../../i18n/index.ts';
import type {Locale} from '../../../i18n/locale.ts';
import {bestChannel,safeLink,type Criterion,type Evidence,type Prospect,type scoreProspect} from '../../../domain/core.ts';
import type {FitEstimate} from '../../../domain/fit-estimate.ts';
import type {FitDisplay} from '../../../domain/score-display.ts';
import type {ReviewSummary} from '../../../components/evidence-presentation.ts';
import {statusLabel,outreachStatusLabel} from '../../../i18n/labels.ts';
import {Button,Icon} from '../primitives.tsx';
import {statusLabelV2} from '../status.ts';
import {RecordFacts} from './WhyCallBlock.tsx';
import {FICTIONAL,TO_IDENTIFY,isFictional} from '../../../domain/to-identify.ts';
import {prospectRows,placeOf,nameOf,DEFAULT_STATUS,type RowEvents,isRegistryOpposed,registryExclusionOf,setApart,apartStatuses,isUnidentified,workingList,IGNORED_STATUS,fitBadge,criteriaView,keptEvidence,situationOf,advancedOf,type ProspectRow,type CriterionView,type EvidenceItem,type FitKind} from './model.ts';

export const PROSPECTS_TEXT:Record<Locale,{
 title:string;export:string;add:string;createProject:string;search:string;searchPlaceholder:string;filter:string;all:string;hiddenIgnored:(n:number)=>string;showIgnored:string;count:(n:number,total:number)=>string;
 noMatchTitle:string;noMatchBody:string;reset:string;open:(name:string)=>string;placeUnknown:string;
 situation:string;context:string;evidence:string;evidenceIntro:string;observations:string;publicContent:string;action:string;message:string;decision:string;
 channels:string;history:string;advanced:string;advancedNote:string;criteria:string;addEvidence:string;analyze:string;addChannel:string;review:string;source:string;
 verify:string;website:string;status:string;prepare:string;regenerate:string;save:string;approve:string;copy:string;linkedin:string;
 noEvidence:string;fitLabel:string;channelToConfirm:string;suggestedNote:string;noDraftIntro:string;channelVerified:string;dismiss:string;signalHint:string;apart:(n:number)=>string;apartHint:string;apartEvidence:string;apartMessage:string;unidentified:string;unidentifiedNote:string;fictional:string;fictionalNote:string;
 follow:string;called:string;notForMe:string;more:string;moreStates:string;notYet:string;noted:(s:string)=>string;prepareFold:string;proofFold:string}>={
 fr:{title:'Prospects',export:'Exporter en CSV',add:'Ajouter un prospect',createProject:'Créer un projet',search:'Rechercher un prospect',
  searchPlaceholder:'Rechercher par nom…',filter:'Filtrer par statut',all:'Tous les statuts (hors ignorés)',
  hiddenIgnored:(n:number)=>`${n} prospect${n>1?'s':''} ignoré${n>1?'s':''} masqué${n>1?'s':''}.`,showIgnored:'Afficher les ignorés',
  count:(n,total)=>n===total?`${total} prospect${total>1?'s':''}`:`${n} sur ${total} prospect${total>1?'s':''}`,
  noMatchTitle:'Aucun prospect ne correspond.',noMatchBody:'Modifiez la recherche ou le statut choisi.',reset:'Effacer la recherche et le filtre',
  open:name=>`Ouvrir la fiche de ${name}`,placeUnknown:'Localisation à confirmer',
  situation:'Situation',context:'Signaux et contexte',evidence:'Preuves par critère',
  evidenceIntro:'Une preuve vérifiée a une source relue par une personne. Une information déclarée par vous aide l’estimation, sans être une preuve.',
  observations:'Observations à vérifier',publicContent:'Contenu public',action:'Votre action',message:'Message',decision:'Statut commercial',
  channels:'Canaux de contact',history:'Historique de la session',advanced:'Détails avancés',advancedNote:'Chiffres du moteur, pour auditer, jamais nécessaires pour décider.',
  criteria:'Critères',addEvidence:'Ajouter une preuve',analyze:'Analyser un texte public',addChannel:'Ajouter un canal',review:'Revoir les observations',source:'Source',
  verify:'J’ai vérifié la source : valider',website:'Voir son site',status:'Statut du prospect',
  prepare:'Préparer le message',regenerate:'Régénérer',save:'Enregistrer',approve:'Approuver',copy:'Copier',linkedin:'Ouvrir le profil LinkedIn',
  noEvidence:'Aucune preuve listée ici.',fitLabel:'FIT',channelToConfirm:'à confirmer',noDraftIntro:'Préparé exclusivement à partir de votre offre et des preuves vérifiées disponibles, jamais à partir d’une hypothèse non étayée.',suggestedNote:'Coordonnée vérifiée, selon l’ordre de préférence de ProspectOS. Autorisation de contact à apprécier séparément.',channelVerified:'vérifié',dismiss:'Fermer le message',
  signalHint:'Les signaux récents et leur source.',
  apart:(n:number)=>`À part (${n})`,apartHint:'À ne plus contacter. Votre historique est conservé.',apartEvidence:'Ce que vous saviez',apartMessage:'Votre message',
  // Owner request (26 Dec. 2026): the label, and one plain sentence.
  unidentified:TO_IDENTIFY.fr,unidentifiedNote:'Entreprise à identifier : tant que son numéro SIREN n’est pas connu, on ne peut pas vérifier si elle accepte la prospection. Le contact reste fermé.',
  fictional:FICTIONAL.fr,fictionalNote:'Exemple fictif : cette entreprise n’existe pas, il n’y a personne à contacter.',
  // Owner request (27 Dec. 2026): « Deux boutons suffisent. Les autres états restent dans un menu « Plus ». »
  follow:'Suivi',called:'Je l’ai contactée',notForMe:'Pas pour moi',more:'Plus',moreStates:'Plus : les autres états',notYet:'Pas encore contactée',noted:s=>`Vous avez noté : ${s}.`,
  prepareFold:'Préparer un message',proofFold:'D’où vient l’information'},
 en:{title:'Prospects',export:'Export CSV',add:'Add a prospect',createProject:'Create a project',search:'Search a prospect',
  searchPlaceholder:'Search by name…',filter:'Filter by status',all:'All statuses (except ignored)',
  hiddenIgnored:(n:number)=>`${n} ignored prospect${n>1?'s':''} hidden.`,showIgnored:'Show ignored',
  count:(n,total)=>n===total?`${total} prospect${total>1?'s':''}`:`${n} of ${total} prospect${total>1?'s':''}`,
  noMatchTitle:'No prospect matches.',noMatchBody:'Change the search or the chosen status.',reset:'Clear search and filter',
  open:name=>`Open ${name}’s record`,placeUnknown:'Location to confirm',
  situation:'Situation',context:'Signals and context',evidence:'Evidence by criterion',
  evidenceIntro:'Verified evidence has a source a person checked. Information declared by you helps the estimate without being evidence.',
  observations:'Observations to check',publicContent:'Public content',action:'Your action',message:'Message',decision:'Commercial status',
  channels:'Contact channels',history:'Session history',advanced:'Advanced details',advancedNote:'Engine figures, for auditing, never needed to decide.',
  criteria:'Criteria',addEvidence:'Add evidence',analyze:'Analyze a public text',addChannel:'Add a channel',review:'Review the observations',source:'Source',
  verify:'I checked the source: validate',website:'See their website',status:'Prospect status',
  prepare:'Prepare the message',regenerate:'Regenerate',save:'Save',approve:'Approve',copy:'Copy',linkedin:'Open the LinkedIn profile',
  noEvidence:'No evidence listed here.',fitLabel:'FIT',channelToConfirm:'to confirm',noDraftIntro:'Prepared exclusively from your offer and the verified evidence available, never from an unsupported assumption.',suggestedNote:'Verified contact info, per ProspectOS’s preference order. Contact authorization should be assessed separately.',channelVerified:'verified',dismiss:'Dismiss message',
  signalHint:'Recent signals and their source.',
  apart:(n:number)=>`Set apart (${n})`,apartHint:'No longer to be contacted. Your history is kept.',apartEvidence:'What you knew',apartMessage:'Your message',
  unidentified:TO_IDENTIFY.en,unidentifiedNote:'Company to identify: until its SIREN is known, we cannot check whether it accepts prospecting. Contact stays closed.',
  fictional:FICTIONAL.en,fictionalNote:'Fictional example: this company does not exist, there is nobody to contact.',
  follow:'Follow-up',called:'I contacted them',notForMe:'Not for me',more:'More',moreStates:'More: the other states',notYet:'Not contacted yet',noted:s=>`You noted: ${s}.`,
  prepareFold:'Prepare a message',proofFold:'Where the information comes from'},
};

type Scored=ReturnType<typeof scoreProspect>;
export type ProspectsOutreach={draft:string;status:string;description:string;angle:ReactNode;hint:string|null;note:string|null;error:string;
 ai:{checked:boolean;label:string;onChange:(v:boolean)=>void}|null;canSave:boolean;linkedin:string|null;style:ReactNode;
 onChange:(v:string)=>void;onGenerate:()=>void;onSave:()=>void;onApprove:()=>void;onCopy:()=>void};
export type ProspectRecord={prospect:Prospect;criteria:Criterion[];scored:Scored;estimate:FitEstimate;fit:FitDisplay;summary:ReviewSummary;intent:{score:number;estimated:{score:number}}|null;
 back:{label:string;onBack:()=>void};badge:string|null;note:string|null;statuses:readonly string[];
 onStatus:(v:string)=>void;onAddEvidence:()=>void;onAnalyze:()=>void;onAddChannel:()=>void;onVerify:(e:Evidence)=>void;onReview:(anchor:string)=>void;
 observations:ReactNode;signals:ReactNode;publicContent:ReactNode;outreach:ProspectsOutreach;history:{text:string;at:string}[];
 // PR B1, « Joindre le décideur » (ContactSheet.tsx): a company that may be prospected and is identified in the register.
 contact?:ReactNode;
 // « Confirmer l'entreprise » (migration 075): the record's official notices, shown above the signals.
 notices?:ReactNode;
 // « Pourquoi l'appeler » (owner decision, 20 Dec. 2026): the official event and the reason to call, FIRST on the record.
 whyCall?:ReactNode};
export type ProspectsV2Props={locale:Locale;busy:boolean;
 // visible / total: the companies that may be prospected. apart (owner request, 25 Dec. 2026): the others, out of every list.
 visible:Prospect[];total:number;apart:Prospect[];criteria:Criterion[];statuses:readonly string[];
 query:string;onQuery:(v:string)=>void;filter:string;onFilter:(v:string)=>void;onOpen:(id:string)=>void;
 // The row to focus when the list comes back (the record just closed).
 focusId:string|null;
 // The confirmed events of the project, read once per project (GET projects/:id/why-calls); null in the demo without an account.
 events?:{project:string;key:string;load:()=>Promise<RowEvents>}|null;
 hasProject:boolean;onAdd:()=>void;onExport:()=>void;
 // A live project without any prospect: the legacy activation (prepare the targeting, or find prospects).
 activation:{kind:'target'|'find';onActivate:()=>void}|null;
 top:ReactNode;notice:string;onDismissNotice:()=>void;paywall:{text:string;action:string;onAction:()=>void;onDismiss:()=>void}|null;
 listFooter:ReactNode;record:ProspectRecord|null};

function Row({row,locale,busy,onOpen,refFor}:{row:ProspectRow;locale:Locale;busy:boolean;onOpen:(id:string)=>void;refFor:(id:string,el:HTMLButtonElement|null)=>void}){
 const t=PROSPECTS_TEXT[locale];const tag=row.toIdentify&&row.name!==t.unidentified;
 return <li><button ref={el=>refFor(row.id,el)} type="button" className="pos-prow" data-testid="prospect-row" data-id={row.id} disabled={busy}
  aria-label={t.open(row.name)} aria-describedby={row.event||row.todo?`pos-prow-${row.id}`:undefined} onClick={()=>onOpen(row.id)}>
  <span className="pos-prow__initial" aria-hidden="true">{row.initial}</span>
  <span className="pos-prow__main">
   <span className="pos-prow__name">{row.name}</span>
   <span className={`pos-prow__meta${row.place?'':' pos-prow__meta--unknown'}`}>{row.place??t.placeUnknown}</span>
   {(row.event||row.todo)&&<span id={`pos-prow-${row.id}`} className="pos-prow__say">
    {row.event&&<b data-testid="prospect-row-event">{row.event}</b>}
    {row.why&&<span data-testid="prospect-row-why">{row.why}</span>}
    {row.todo&&<span className="pos-prow__todo" data-testid="prospect-row-todo">{row.todo}</span>}</span>}
  </span>
  {(row.statusLabel||tag||row.fictional)&&<span className="pos-prow__facts">
   {row.statusLabel&&<span className="pos-pstatus">{row.statusLabel}</span>}
   {row.fictional&&<span className="pos-pstatus pos-pstatus--muted" data-testid="prospect-row-fictional">{t.fictional}</span>}
   {tag&&<span className="pos-pstatus pos-pstatus--muted" data-testid="prospect-row-to-identify">{t.unidentified}</span>}
  </span>}
  <Icon name="chevron-right" size={18} className="pos-prow__chevron"/>
 </button></li>;
}

function Banners({p}:{p:ProspectsV2Props}){
 const t=PROSPECTS_TEXT[p.locale];
 return <>
  {p.top}
  {p.paywall&&<div className="pos-banner pos-banner--verify" role="status"><p>{p.paywall.text}</p>
   <Button variant="primary" size="sm" onClick={p.paywall.onAction}>{p.paywall.action}</Button>
   <Button variant="quiet" size="sm" aria-label={t.dismiss} onClick={p.paywall.onDismiss}><Icon name="close" size={16}/></Button></div>}
  {p.notice&&<div className="pos-banner" role="status"><p>{p.notice}</p>
   <Button variant="quiet" size="sm" aria-label={t.dismiss} onClick={p.onDismissNotice}><Icon name="close" size={16}/></Button></div>}
 </>;
}

function List({p,events}:{p:ProspectsV2Props;events:RowEvents|null}){
 const t=PROSPECTS_TEXT[p.locale];
 const working=workingList(setApart(p.visible).listed,p.filter);
 const rows=prospectRows(working.shown,p.locale,events);
 const refs=useRef(new Map<string,HTMLButtonElement>());
 const refFor=(id:string,el:HTMLButtonElement|null)=>{if(el)refs.current.set(id,el);else refs.current.delete(id)};
 // Back from a record: the row of the prospect just closed gets the focus again.
 useEffect(()=>{if(p.focusId)refs.current.get(p.focusId)?.focus({preventScroll:false})},[p.focusId]);
 // ↑ / ↓ move between the rows (each row stays a plain button: Tab and Enter work as usual).
 const onKeyDown=(e:ReactKeyboardEvent<HTMLUListElement>)=>{
  if(e.key!=='ArrowDown'&&e.key!=='ArrowUp')return;
  const items=[...e.currentTarget.querySelectorAll<HTMLButtonElement>('.pos-prow:not(:disabled)')];
  const i=items.indexOf(document.activeElement as HTMLButtonElement);if(i<0)return;
  const next=items[e.key==='ArrowDown'?Math.min(items.length-1,i+1):Math.max(0,i-1)];
  if(next){e.preventDefault();next.focus()}
 };
 const filtered=p.total>0&&!rows.length&&!working.hiddenIgnored;
 return <section className="pos-plist" aria-labelledby="pos-plist-title">
  <div className="pos-plist__head">
   <div className="pos-plist__titles"><h2 id="pos-plist-title" className="pos-plist__title">{t.title}</h2>
    <p className="pos-plist__count" aria-live="polite">{t.count(rows.length,p.total)}</p></div>
   <div className="pos-plist__actions">
    <Button variant="secondary" size="sm" className="pos-plist__export" onClick={p.onExport}>{t.export}</Button>
    <Button variant="primary" size="sm" iconStart="plus" disabled={p.busy} onClick={p.onAdd}>{p.hasProject?t.add:t.createProject}</Button>
   </div>
  </div>
  {p.total>0&&<div className="pos-plist__tools" role="search">
   <label className="pos-psearch"><Icon name="search" size={18}/><span className="pos-visually-hidden">{t.search}</span>
    <input type="search" value={p.query} placeholder={t.searchPlaceholder} onChange={e=>p.onQuery(e.target.value)} data-testid="prospects-search"/></label>
   <label className="pos-pfilter"><span className="pos-visually-hidden">{t.filter}</span>
    <select value={p.filter} onChange={e=>p.onFilter(e.target.value)} data-testid="prospects-filter">
     <option value="Tous">{t.all}</option>{p.statuses.map(s=><option key={s} value={s}>{statusLabel(s,p.locale)}</option>)}</select>
    <Icon name="chevron-down" size={16}/></label>
  </div>}
  {working.hiddenIgnored>0&&<p className="pos-psec__muted" data-testid="prospects-hidden-ignored">{t.hiddenIgnored(working.hiddenIgnored)}{' '}
   <Button variant="quiet" size="sm" onClick={()=>p.onFilter(IGNORED_STATUS)}>{t.showIgnored}</Button></p>}
  {rows.length>0&&<ul className="pos-plist__rows" onKeyDown={onKeyDown}>{rows.map(r=><Row key={r.id} row={r} locale={p.locale} busy={p.busy} onOpen={p.onOpen} refFor={refFor}/>)}</ul>}
  {filtered&&<div className="pos-empty" data-testid="prospects-no-match"><p className="pos-empty__title">{t.noMatchTitle}</p><p className="pos-empty__body">{t.noMatchBody}</p>
   <Button variant="secondary" size="sm" onClick={()=>{p.onQuery('');p.onFilter('Tous')}}>{t.reset}</Button></div>}
  {p.total===0&&(p.activation
   ?<div className="pos-empty" data-testid="prospects-activation">
    <p className="pos-empty__title">{translate(p.locale,p.activation.kind==='target'?'activation.targetTitle':'activation.findTitle')}</p>
    <p className="pos-empty__body">{translate(p.locale,p.activation.kind==='target'?'activation.targetBody':'activation.findBody')}</p>
    <Button variant="primary" size="md" disabled={p.busy} onClick={p.activation.onActivate}>{translate(p.locale,p.activation.kind==='target'?'activation.prepareTargeting':'actions.findProspects')}</Button>
    <Button variant="quiet" size="sm" disabled={p.busy} onClick={p.onAdd}>{translate(p.locale,'activation.addManually')}</Button></div>
   :<div className="pos-empty" data-testid="prospects-empty">
    <p className="pos-empty__title">{translate(p.locale,'prospects.emptyTitle')}</p><p className="pos-empty__body">{translate(p.locale,'prospects.emptyBody')}</p>
    <Button variant="primary" size="md" iconStart="plus" disabled={p.busy} onClick={p.onAdd}>{p.hasProject?t.add:t.createProject}</Button></div>)}
  {p.apart.length>0&&<details className="pos-pdetails pos-plist__apart" data-testid="prospects-apart">
   <summary>{t.apart(p.apart.length)}<Icon name="chevron-down" size={16}/></summary>
   <p className="pos-psec__muted">{t.apartHint}</p>
   <ul className="pos-papart">{p.apart.map(a=><li key={a.id}><button type="button" className="pos-papart__row" data-testid="prospect-apart-row" disabled={p.busy} ref={el=>refFor(a.id,el)}
    aria-label={t.open(a.name)} onClick={()=>p.onOpen(a.id)}><b>{a.name}</b><span>{registryExclusionOf(a,p.locale)?.note}</span></button></li>)}</ul></details>}
  {p.listFooter&&<div className="pos-island pos-plist__footer">{p.listFooter}</div>}
 </section>;
}

const BASIS_STATUS={verified:'verified',declared:'declared',to_verify:'verify'} as const;
function EvidenceRow({item,locale,busy,onVerify}:{item:EvidenceItem;locale:Locale;busy:boolean;onVerify:(e:Evidence)=>void}){
 const t=PROSPECTS_TEXT[locale];
 return <li className={`pos-pev pos-pev--${item.basis}`} data-basis={item.basis}>
  <b className="pos-pev__state">{item.basis==='to_verify'?item.statusLabel:statusLabelV2(BASIS_STATUS[item.basis],locale)}</b>
  <p className="pos-pev__text">{item.basis==='declared'?item.text:<q>{item.text}</q>}{item.note&&<span className="pos-pev__note">, {item.note}</span>}</p>
  <p className="pos-pev__meta">{item.href&&<><a href={item.href} target="_blank" rel="noopener noreferrer">{t.source}</a>, </>}{item.date}</p>
  {item.verifiable&&<Button variant="secondary" size="sm" disabled={busy} onClick={()=>onVerify(item.evidence)}>{t.verify}</Button>}
 </li>;
}
function CriterionBlock({c,locale,busy,onVerify,onReview}:{c:CriterionView;locale:Locale;busy:boolean;onVerify:(e:Evidence)=>void;onReview:(a:string)=>void}){
 const t=PROSPECTS_TEXT[locale];
 return <li className="pos-pcrit" data-state={c.state}>
  <div className="pos-pcrit__head">
   <span className="pos-pcrit__label">{c.label}<small data-testid="criterion-state">{c.stateLabel}</small>{c.contraryLabel&&<small className="pos-pcrit__contrary" data-testid="criterion-contrary" role="note">{c.contraryLabel}</small>}</span>
   {c.reviewAnchor&&<Button variant="quiet" size="sm" onClick={()=>onReview(c.reviewAnchor!)}>{t.review}</Button>}
  </div>
  {c.items.length>0&&<ul className="pos-pev__list">{c.items.map(i=><EvidenceRow key={i.id} item={i} locale={locale} busy={busy} onVerify={onVerify}/>)}</ul>}
 </li>;
}

function Section({id,title,children,actions,className}:{id:string;title:string;children:ReactNode;actions?:ReactNode;className?:string}){
 return <section className={`pos-psec${className?` ${className}`:''}`} aria-labelledby={id}>
  <div className="pos-psec__head"><h3 id={id} className="pos-psec__title">{title}</h3>{actions&&<div className="pos-psec__actions">{actions}</div>}</div>
  {children}
 </section>;
}

// main: the record has no other main button (no « Pourquoi l'appeler »: demo without an account, English).
function Outreach({o,locale,busy,closed,main}:{o:ProspectsOutreach;locale:Locale;busy:boolean;closed:string|null;main:boolean}){
 const t=PROSPECTS_TEXT[locale];const drafted=!!o.draft;
 // Owner decision (5 Dec. 2026, PR D1): no SIREN, no check of the opposition — no message until the company is identified.
 if(closed)return <Section id="pos-prec-message" title={t.message}><p className="pos-psec__muted" role="note" data-testid="record-outreach-unidentified">{closed}</p></Section>;
 return <Section id="pos-prec-message" title={t.message} actions={drafted&&<span className="pos-pdraft__status">{outreachStatusLabel(o.status,locale)}</span>}>
  <p className="pos-psec__intro">{o.draft?o.description:t.noDraftIntro}</p>
  {o.angle&&<div className="pos-island">{o.angle}</div>}
  {drafted?<textarea className="pos-pdraft" aria-label={translate(locale,'outreach.messageAria')} rows={7} value={o.draft} readOnly={o.status!=='DRAFT'} onChange={e=>o.onChange(e.target.value)}/>
   :<p className="pos-pdraft__empty">{translate(locale,'outreach.emptyDraft')}</p>}
  {o.note&&<p className="pos-psec__muted" role="status">{o.note}</p>}
  {o.hint&&<p className="pos-psec__muted">{o.hint}</p>}
  {o.ai&&<label className="pos-pcheck"><input type="checkbox" checked={o.ai.checked} disabled={busy} onChange={e=>o.ai!.onChange(e.target.checked)}/><span>{o.ai.label}</span></label>}
  {o.error&&<p className="pos-perror" role="alert">{o.error}</p>}
  <div className="pos-pactions">
   <Button variant={main?'primary':'secondary'} size="md" disabled={busy} onClick={o.onGenerate} data-product-event={drafted?undefined:'message_prepare_clicked'}>{drafted?t.regenerate:t.prepare}</Button>
   {drafted&&o.status==='DRAFT'&&o.canSave&&<Button variant="secondary" size="md" disabled={busy} onClick={o.onSave}>{t.save}</Button>}
   {drafted&&o.status==='DRAFT'&&<Button variant="secondary" size="md" disabled={busy} onClick={o.onApprove}>{t.approve}</Button>}
   {drafted&&o.status==='APPROVED'&&<Button variant="secondary" size="md" disabled={busy} onClick={o.onCopy}>{t.copy}</Button>}
   {o.linkedin&&<a className="pos-textlink" href={o.linkedin} target="_blank" rel="noreferrer">{t.linkedin}</a>}
  </div>
  {o.style&&<div className="pos-island">{o.style}</div>}
 </Section>;
}

// A folded part of the record. It opens by itself when it must (a draft is waiting); the person opens and closes it after that.
function Fold({id,title,open,children}:{id:string;title:string;open:boolean;children:ReactNode}){
 const [shown,setShown]=useState(open);
 useEffect(()=>{if(open)setShown(true)},[open]);
 return <details className="pos-pdetails pos-prec__fold" data-testid={id} open={shown} onToggle={e=>setShown(e.currentTarget.open)}>
  <summary>{title}<Icon name="chevron-down" size={16}/></summary><div className="pos-prec__col">{children}</div></details>;
}

// Follow-up (owner request, 27 Dec. 2026): two buttons, « Je l'ai contactée » and « Pas pour moi »; the other states behind « Plus »,
// the phone's own menu. What the person noted is written under them, only once there is something to say.
const CALLED='Contacté';
function Follow({r,locale,busy,statuses,call}:{r:ProspectRecord;locale:Locale;busy:boolean;statuses:readonly string[];call:boolean}){
 const t=PROSPECTS_TEXT[locale];const now=r.prospect.status;const others=statuses.filter(s=>s!==CALLED&&s!==IGNORED_STATUS);
 const said=(s:string)=>s===DEFAULT_STATUS?t.notYet:statusLabel(s,locale);
 // « Vous avez noté : contactée. », in the words of the buttons.
 const word=now===CALLED&&locale==='fr'?'contactée':now===IGNORED_STATUS?t.notForMe:said(now);
 return <><div className="pos-pfollow">
   {call&&<Button variant="secondary" size="md" disabled={busy} aria-pressed={now===CALLED} onClick={()=>r.onStatus(CALLED)}>{t.called}</Button>}
   <Button variant="secondary" size="md" disabled={busy} aria-pressed={now===IGNORED_STATUS} onClick={()=>r.onStatus(IGNORED_STATUS)}>{t.notForMe}</Button>
   <label className="pos-pmore"><span aria-hidden="true">{t.more}</span><Icon name="chevron-down" size={16}/>
    <select aria-label={t.moreStates} value={others.includes(now)&&now!==DEFAULT_STATUS?now:''} disabled={busy} onChange={e=>{if(e.target.value)r.onStatus(e.target.value)}} data-testid="record-status">
     <option value="" disabled hidden>{t.moreStates}</option>
     {others.map(s=><option key={s} value={s}>{said(s)}</option>)}</select></label>
  </div>
  {now!==DEFAULT_STATUS&&<p className="pos-psec__muted" role="status" data-testid="record-noted">{t.noted(/^[A-ZÀ-Ý]{2}/.test(word)?word:word[0]!.toLowerCase()+word.slice(1))}</p>}</>;
}

// Owner decision (22 Dec. 2026): « Fiche : trois lignes visibles (l'événement avec la preuve, la raison d'appeler
// maintenant, l'action). Le reste est replié. » The three lines are r.whyCall; without them (demo without an account,
// English) the parts below are open. Every tool of the record is still there, with the same handlers.
function Record({r,locale,busy}:{r:ProspectRecord;locale:Locale;busy:boolean}){
 const t=PROSPECTS_TEXT[locale];const pr=r.prospect,name=nameOf(pr,locale);const simple=!!r.whyCall&&locale==='fr';
 const heading=useRef<HTMLHeadingElement>(null);
 // Opening a record moves the focus to its name (the list is gone); the back button is the next stop.
 useEffect(()=>{heading.current?.focus({preventScroll:true});window.scrollTo?.({top:0})},[pr.id]);
 const view=criteriaView(r.scored.breakdown,r.estimate,r.summary,pr,locale);
 const fit=fitBadge(r.fit,r.estimate,locale);const fictional=isFictional(pr),site=fictional?null:safeLink(pr.website);
 // No SIREN, or an example that does not exist: nothing to contact it with.
 const unidentified=isUnidentified(pr)||fictional,closedNote=fictional?t.fictionalNote:t.unidentifiedNote,closedLabel=fictional?t.fictional:t.unidentified;
 const tag=unidentified&&name!==closedLabel;
 const channels=pr.channels??[];const best=bestChannel(channels);
 // What « Pourquoi l'appeler » read (official activity, date of the verification): first in the fold, for this record only.
 const [facts,setFacts]=useState<string[]>([]);
 return <RecordFacts.Provider value={setFacts}><article className="pos-prec" aria-labelledby="pos-prec-name" data-testid="prospect-record">
  <Button variant="quiet" size="sm" iconStart="chevron-left" className="pos-prec__back" onClick={r.back.onBack}>{r.back.label}</Button>
  <header className="pos-prec__hero">
   <h2 id="pos-prec-name" ref={heading} tabIndex={-1} className="pos-prec__name">{name}</h2>
   <p className="pos-prec__meta"><span>{placeOf(pr,locale)||t.placeUnknown}</span>{site&&<a href={site} target="_blank" rel="noreferrer">{t.website}</a>}</p>
   {r.badge&&r.badge!==closedLabel&&<p className="pos-prec__meta">{r.badge}</p>}
   {tag&&<p className="pos-prec__meta" data-testid="record-unidentified">{closedLabel}</p>}
  </header>
  <div className="pos-prec__grid">
   <div className="pos-prec__col pos-prec__lead">
    {unidentified&&<p className="pos-psec__muted" role="note" data-testid="record-unidentified-note"><b>{closedNote}</b></p>}
    {r.whyCall}
    {r.note&&<p className="pos-psec__muted">{r.note}</p>}
   </div>
   <aside className="pos-prec__side" aria-label={t.action}>
    <Section id="pos-prec-decision" title={t.follow}>
     <Follow r={r} locale={locale} busy={busy} statuses={unidentified?apartStatuses(r.statuses,pr.status):r.statuses} call={!unidentified}/>
    </Section>
   </aside>
   <div className="pos-prec__col pos-prec__more">
    {!unidentified&&<Fold id="record-message-fold" title={t.prepareFold} open={!simple||!!r.outreach.draft}>
     <Outreach o={r.outreach} locale={locale} busy={busy} closed={unidentified?closedNote:null} main={!simple}/>
     {!unidentified&&r.contact}
     {!unidentified&&<Section id="pos-prec-channels" title={t.channels} actions={<Button variant="secondary" size="sm" onClick={r.onAddChannel}>{t.addChannel}</Button>}>
      {channels.length?<ul className="pos-pchannels">{channels.map((c,i)=><li key={i}><b>{c.kind}</b><span>{c.value}</span>
       <small>{c.verified?t.channelVerified:t.channelToConfirm}</small></li>)}</ul>:<p className="pos-psec__muted">{translate(locale,'detail.noChannels')}</p>}
      {best&&<p className="pos-psec__muted">{translate(locale,'detail.suggestedChannelPrefix')}<b>{best.kind}</b>. {t.suggestedNote}</p>}
     </Section>}
    </Fold>}
    <Fold id="record-proof-fold" title={t.proofFold} open={!simple}>
     {facts.length>0&&<div className="pos-prec__facts" data-testid="record-facts">{facts.map(f=><p key={f}>{f}</p>)}</div>}
     <Section id="pos-prec-situation" title={t.situation}>
      <p className="pos-prec__situation" data-fit={fit.kind}><b><span className="pos-visually-hidden">{t.fitLabel} : </span>{fit.label}.</b> {situationOf(view,locale)}</p>
     </Section>
     <Section id="pos-prec-context" title={t.context}>{r.notices&&<div className="pos-island">{r.notices}</div>}<div className="pos-island">{r.signals}</div><div className="pos-island">{r.publicContent}</div></Section>
     <Section id="pos-prec-evidence" title={t.evidence} actions={<>
      <Button variant="secondary" size="sm" onClick={r.onAddEvidence}>{t.addEvidence}</Button>
      <Button variant="quiet" size="sm" onClick={r.onAnalyze}>{t.analyze}</Button></>}>
      <p className="pos-psec__intro">{t.evidenceIntro}</p>
      <ul className="pos-pcrit__list" data-testid="record-criteria">{view.map(c=><CriterionBlock key={c.key} c={c} locale={locale} busy={busy} onVerify={r.onVerify} onReview={r.onReview}/>)}</ul>
      <h4 className="pos-psec__sub">{t.observations}</h4>
      {/* The SIREN as key: identified from the block at the top, the company gets its new observations at once. */}
      <div key={(pr as Prospect&{siren?:string|null}).siren??''} className="pos-island">{r.observations}</div>
     </Section>
     <details className="pos-pdetails" data-testid="record-history">
      <summary>{t.history} {r.history.length?`(${r.history.length})`:''}<Icon name="chevron-down" size={16}/></summary>
      {r.history.length?<ul className="pos-phistory">{r.history.map((e,i)=><li key={i}>{e.text}<small>, {e.at}</small></li>)}</ul>:<p className="pos-psec__muted">{translate(locale,'outreach.noHistory')}</p>}
     </details>
     <details className="pos-pdetails" data-testid="record-advanced">
      <summary>{t.advanced}<Icon name="chevron-down" size={16}/></summary>
      <p className="pos-psec__muted">{t.advancedNote}</p>
      <dl className="pos-facts">{advancedOf(r.scored,r.fit,locale,r.intent).map(f=><div key={f.label} className="pos-facts__row"><dt>{f.label}</dt><dd>{f.value}</dd></div>)}</dl>
      <h4 className="pos-psec__sub">{t.criteria}</h4>
      <dl className="pos-facts">{r.scored.breakdown.map(b=><div key={b.key} className="pos-facts__row"><dt>{b.label}</dt><dd>{b.state} · {b.points}/{b.weight}</dd></div>)}</dl>
     </details>
    </Fold>
   </div>
  </div>
 </article></RecordFacts.Provider>;
}

// Owner request (25 Dec. 2026): the record of a company that refused prospecting (or that the register excludes). One
// sentence says why; the history of the work already done stays; nothing here contacts the company — no message to
// prepare or copy, no phone, no site, no channel, no « Marquer contacté ».
function ApartRecord({r,locale,busy}:{r:ProspectRecord;locale:Locale;busy:boolean}){
 const t=PROSPECTS_TEXT[locale];const pr=r.prospect;
 const heading=useRef<HTMLHeadingElement>(null);
 useEffect(()=>{heading.current?.focus({preventScroll:true});window.scrollTo?.({top:0})},[pr.id]);
 const known=keptEvidence(pr,locale);
 return <article className="pos-prec" aria-labelledby="pos-prec-name" data-testid="prospect-record-apart">
  <Button variant="quiet" size="sm" iconStart="chevron-left" className="pos-prec__back" onClick={r.back.onBack}>{r.back.label}</Button>
  <header className="pos-prec__hero">
   <h2 id="pos-prec-name" ref={heading} tabIndex={-1} className="pos-prec__name">{pr.name}</h2>
   <p className="pos-prec__meta">{pr.city?.trim()||t.placeUnknown}</p>
  </header>
  <p className="pos-prec__refused" role="note" data-testid="record-refused"><b>{registryExclusionOf(pr,locale)?.note}</b></p>
  <Section id="pos-prec-decision" title={t.decision}>
   <label className="pos-pfilter pos-pfilter--full"><span className="pos-visually-hidden">{t.status}</span>
    <select value={pr.status} disabled={busy} onChange={e=>r.onStatus(e.target.value)} data-testid="record-status">
     {apartStatuses(r.statuses,pr.status).map(s=><option key={s} value={s}>{statusLabel(s,locale)}</option>)}</select><Icon name="chevron-down" size={16}/></label>
  </Section>
  {known.length>0&&<Section id="pos-prec-evidence" title={t.apartEvidence}>
   <ul className="pos-pev__list">{known.map(i=><EvidenceRow key={i.id} item={i} locale={locale} busy={busy} onVerify={()=>{}}/>)}</ul></Section>}
  {r.outreach.draft&&<Section id="pos-prec-message" title={t.apartMessage}><p className="pos-papart__message" data-testid="record-apart-message">{r.outreach.draft}</p></Section>}
  {r.history.length>0&&<Section id="pos-prec-history" title={t.history}>
   <ul className="pos-phistory">{r.history.map((e,i)=><li key={i}>{e.text}<small>, {e.at}</small></li>)}</ul></Section>}
 </article>;
}

export function ProspectsV2(p:ProspectsV2Props){
 // Read once per project (and when a company is added), kept while a record is open. The page recreates its functions on
 // every render: only the key decides. A reading that fails leaves the cards with the name and the place. The events are
 // kept with the project they were read for: another project never shows (nor lacks) the events of the previous one.
 const [read,setRead]=useState<{project:string;events:RowEvents|null}|null>(null);const source=useRef(p.events);source.current=p.events;
 const key=p.events?.key??null,project=p.events?.project??null;const events=read&&read.project===project?read.events:null;
 useEffect(()=>{let live=true;if(!key||!project){setRead(null);return}
  source.current!.load().then(e=>{if(live)setRead({project,events:e})}).catch(()=>{if(live)setRead({project,events:null})});
  return ()=>{live=false}},[key,project]);
 return <div className="pos-prospects" data-testid="prospects-v2">
  <div className="pos-prospects__main">
   <Banners p={p}/>
   {!p.record?<List p={p} events={events}/>:isRegistryOpposed(p.record.prospect)?<ApartRecord r={p.record} locale={p.locale} busy={p.busy}/>:<Record key={p.record.prospect.id} r={p.record} locale={p.locale} busy={p.busy}/>}
  </div>
 </div>;
}
