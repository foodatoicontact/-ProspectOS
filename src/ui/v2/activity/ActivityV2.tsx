'use client';
// Activité 2.0 (UI-5C, docs/UI_V2.md) — the v2 "Activité" entry. Rendered by the v2 shell only (UI_V2_ENABLED); flag OFF,
// app/page.tsx renders the legacy screens exactly as before. "Activité" leads to the screen that already exists for the
// account (nav.ts): "À faire" (Next Best Action) when it is on, else the overview of the pipeline.
// - ActionsNative: the NBA list, rendered by ActionsPanel through its `view` prop — the panel's own state, calls and human
//   decisions. One line per company: its name, what happened and since when, why, « C'est fait » and « Pas pour moi »; the other
//   decisions, the explanation, the prepared content and the indicators stay one tap away (« Plus »).
// - ActivityOverview: the same figures and pipeline as the legacy dashboard; a status opens the filtered prospects list.
// Nothing here calls the API, computes a score or decides.
import {useState,type ReactNode} from 'react';
import './activity.css';
import type {Locale} from '../../../i18n/locale.ts';
import {translate,type TKey} from '../../../i18n/index.ts';
import type {ActionRow,ActionsView} from '../../../components/ActionsPanel.tsx';
import {SECTIONS,typeLabel} from '../../../components/ActionsPanel.tsx';
import {COMMERCIAL_SIGNAL_TYPES} from '../../../nba/registry.ts';
import type {Statement} from '../../../nba/engine.ts';
import {Button,Icon} from '../primitives.tsx';
import {TO_IDENTIFY,hasSiren} from '../../../domain/to-identify.ts';
import {IDENTIFY_TEXT} from '../today/model.ts';
import {capital,confirmedSince} from '../fresh.ts';

export const ACTIVITY_TEXT:Record<Locale,{title:string;introActions:string;introOverview:string;dismiss:string;details:string;filters:string;
 indicators:string;opportunity:string;open:string;pipeline:string;figures:string;unnamed:string;none:string;done:string;notForMe:string;approve:string;snooze:string;
 age:(days:number,of:'notice'|'conversation'|'other')=>string;kind:Record<Statement['kind'],string>}>={
 fr:{title:'Activité',introActions:'Les entreprises à suivre, et pourquoi maintenant.',
  introOverview:'Combien d’entreprises à chaque étape, d’après ce que vous avez noté.',dismiss:'Fermer le message',details:'Plus',
  filters:'Filtrer',indicators:'Indicateurs',opportunity:'Opportunité',open:'Ouvrir la fiche',
  pipeline:'Où en sont vos prospects',figures:'En chiffres',unnamed:'Entreprise sans nom',none:'non connu',done:'C’est fait',notForMe:'Pas pour moi',approve:'Je m’en occupe',snooze:'Revenir dans 7 jours',
  age:(n,of)=>{const w=n<=0?'aujourd’hui':n===1?'il y a 1 jour':`il y a ${n} jours`;return of==='conversation'?w:`${of==='notice'?'annonce':'information'} d’${w}`},kind:{fact:'',rule:'',inference:'À confirmer :',unknown:''}},
 en:{title:'Activity',introActions:'The companies to follow, and why now.',
  introOverview:'How many companies at each step, from what you noted.',dismiss:'Dismiss message',details:'More',
  filters:'Filter',indicators:'Indicators',opportunity:'Opportunity',open:'Open the record',
  pipeline:'Where your prospects stand',figures:'At a glance',unnamed:'Unnamed company',none:'not known',done:'Done',notForMe:'Not for me',approve:'I’m on it',snooze:'Back in 7 days',
  age:(n,of)=>{const w=n<=0?'today':n===1?'1 day ago':`${n} days ago`;return of==='conversation'?w:`${of==='notice'?'notice':'information'} ${n<=0?'of':'from'} ${w}`},kind:{fact:'',rule:'',inference:'To confirm:',unknown:''}},
};

export type ActivityV2Props={locale:Locale;intro:'actions'|'overview';
 top:ReactNode;notice:string;onDismissNotice:()=>void;paywall:{text:string;action:string;onAction:()=>void;onDismiss:()=>void}|null;children:ReactNode};

export function ActivityV2(p:ActivityV2Props){
 const t=ACTIVITY_TEXT[p.locale];
 return <div className="pos-activity" data-testid="activity-v2">
  <div className="pos-activity__main">
   {p.top}
   {p.paywall&&<div className="pos-banner pos-banner--verify" role="status"><p>{p.paywall.text}</p>
    <Button variant="secondary" size="sm" onClick={p.paywall.onAction}>{p.paywall.action}</Button>
    <Button variant="quiet" size="sm" aria-label={t.dismiss} onClick={p.paywall.onDismiss}><Icon name="close" size={16}/></Button></div>}
   {p.notice&&<div className="pos-banner" role="status"><p>{p.notice}</p>
    <Button variant="quiet" size="sm" aria-label={t.dismiss} onClick={p.onDismissNotice}><Icon name="close" size={16}/></Button></div>}
   <header className="pos-activity__head">
    <h2 className="pos-activity__title">{t.title}</h2>
    <p className="pos-activity__intro">{p.intro==='actions'?t.introActions:t.introOverview}</p>
   </header>
   {p.children}
  </div>
 </div>;
}

// ── À faire (Next Best Action) ─────────────────────────────────────────────────────────────────────────────────────────
const safeHref=(u:string|null)=>{if(!u)return null;try{const x=new URL(u);return x.protocol==='https:'||x.protocol==='http:'?x.href:null}catch{return null}};

// A fact says nothing more; what is supposed says so, before the sentence. What is not known already says it in its own words.
function Kind({kind,locale}:{kind:Statement['kind'];locale:Locale}){
 const word=ACTIVITY_TEXT[locale].kind[kind];return word?<span className={`pos-akind pos-akind--${kind}`}>{word} </span>:null;
}
// « À confirmer : » opens the sentence: the engine's own « à vérifier » is not said twice.
const said=(s:Statement)=>s.kind==='inference'?s.text.replace(/\s\S\sà vérifier\.$/,''):s.text;
function Statements({items,locale}:{items:Statement[];locale:Locale}){
 const tr=(k:TKey)=>translate(locale,k);
 return <ul className="pos-astatements">{items.map((s,i)=><li key={i}>
  <Kind kind={s.kind} locale={locale}/>{said(s)}
  {s.refs.map(r=>{const href=safeHref(r.source_url);return href?<a key={r.id} href={href} target="_blank" rel="noreferrer">{tr('nba.openSource')}<Icon name="external" size={12}/></a>:null})}</li>)}</ul>;
}

// say: the action itself, when the lines around it do not all ask for the same one (« À faire aujourd'hui »).
function ActionItem({row,m,say=false}:{row:ActionRow;m:ActionsView;say?:boolean}){
 const {locale}=m;const tr=(k:TKey)=>translate(locale,k);const t=ACTIVITY_TEXT[locale];
 const [copied,setCopied]=useState('');
 const copy=async(text:string,key:string)=>{try{await navigator.clipboard.writeText(text);setCopied(key)}catch{setCopied('')}};
 // Owner rule (6 Dec. 2026): no type of event without an https link to its source (same rule as Today, eventSourceUrl).
 const sourced=row.explanation.why_now.some(s=>s.refs.some(r=>{try{const u=new URL(r.source_url??'');return u.protocol==='https:'&&u.hostname.includes('.')}catch{return false}}));
 const what=!sourced?tr('nba.noSignal'):row.primary_kind==='conversation'?tr('nba.publicConversation'):typeLabel(row.primary_signal_type,locale)??tr('nba.noSignal');
 // Owner rule (22 Dec. 2026): the date is the notice's, never said to be the day of the event. Nothing recent: no age. Nobody
 // knows the date of the fact, only the day it was found (src/nba/engine.ts, « date du fait inconnue »): no age either.
 const nothing=what===tr('nba.noSignal');const undated=row.explanation.why_now.some(s=>/date du fait inconnue/i.test(s.text));
 const days=nothing||undated?null:row.signal_age_days;const confirmed=row.primary_kind==='signal'&&row.primary_evidence_status==='VERIFIED'&&!nothing;
 // « Transfert de siège annoncé il y a 3 jours », « Reprise annoncée… »: the words of Today and of the record.
 const official=confirmed?confirmedSince(row.primary_signal_type,days):null;
 const age=days===null?null:t.age(days,row.primary_kind==='conversation'?'conversation':official?'notice':'other');
 const line=official&&locale==='fr'?official:`${what}${age?`, ${age}`:''}`;
 const why=row.explanation.why_now[0];const p=row.prepared_content;
 // Owner request (26 Dec. 2026): no SIREN, no contact — its label, one way to its record (where it is identified), no draft to copy.
 const toIdentify=!!row.prospects&&'siren' in row.prospects&&!hasSiren(row.prospects);
 // Owner request (27 Dec. 2026, one style): the name, what happened and since when, why, two buttons. A state only when it
 // changes what there is to do. « Je m'en occupe » and « Revenir dans 7 jours » are behind « Plus ».
 return <li className="pos-aitem">
  <h4 className="pos-aitem__name"><button type="button" className="pos-aitem__who" onClick={()=>m.onOpenProspect(row.prospect_id)} aria-label={`${t.open} : ${row.prospects?.name??t.unnamed}`}>{row.prospects?.name??t.unnamed}</button></h4>
  <p className="pos-aitem__what">{line}</p>
  {why&&why.kind!=='unknown'&&<p className="pos-aitem__why"><Kind kind={why.kind} locale={locale}/>{said(why)}</p>}
  {toIdentify?<p className="pos-aitem__check" data-testid="action-to-identify">{TO_IDENTIFY[locale]}</p>
   :say&&row.recommended_action!=='CONTACT'&&<p className="pos-aitem__do">{tr(`nba.action.${row.recommended_action}` as TKey)}</p>}
  {row.primary_evidence_status==='INFERRED'&&why?.kind!=='inference'&&<p className="pos-aitem__check">{capital(tr('nba.toVerify'))}</p>}
  <div className="pos-aitem__actions">
   {toIdentify?<Button variant="secondary" size="sm" disabled={m.busy} onClick={()=>m.onOpenProspect(row.prospect_id)}>{IDENTIFY_TEXT[locale].action}</Button>
    :<Button variant="secondary" size="sm" disabled={m.busy} onClick={()=>m.decide(row.id,{decision:'DONE',human_action:row.recommended_action})}>{t.done}</Button>}
   <Button variant="secondary" size="sm" disabled={m.busy} onClick={()=>m.decide(row.id,{decision:'REJECTED'})}>{t.notForMe}</Button>
  </div>
  <details className="pos-adetails">
   <summary><span>{t.details}</span><Icon name="chevron-down" size={16}/></summary>
   <div className="pos-aitem__actions">
    {!toIdentify&&<Button variant="quiet" size="sm" disabled={m.busy} onClick={()=>m.decide(row.id,{decision:'APPROVED',human_action:row.recommended_action})}>{t.approve}</Button>}
    <Button variant="quiet" size="sm" disabled={m.busy} onClick={()=>m.decide(row.id,{decision:'SNOOZED',snooze_days:7})}>{t.snooze}</Button>
   </div>
   <p className="pos-adetails__line"><b>{tr('nba.who')} :</b> {row.target.role??tr('nba.roleUnknown')}, {row.target.person?.name??tr('nba.personUnknown')}</p>
   {row.primary_detail?.suggested_angle&&<p className="pos-adetails__line"><b>{tr('nba.angle')} :</b> {row.primary_detail.suggested_angle}</p>}
   <h4>{tr('nba.whyNow')}</h4><Statements items={row.explanation.why_now} locale={locale}/>
   <h4>{tr('nba.whyAction')}</h4><Statements items={row.explanation.why_this_action} locale={locale}/>
   <h4>{tr('nba.whyAccount')}</h4><Statements items={row.explanation.why_this_account} locale={locale}/>
   {row.explanation.inferred.length>0&&<><h4>{tr('nba.inferred')}</h4><Statements items={row.explanation.inferred} locale={locale}/></>}
   {row.explanation.unknown.length>0&&<><h4>{tr('nba.unknown')}</h4><Statements items={row.explanation.unknown} locale={locale}/></>}
   {!toIdentify&&p.kind==='contact_draft'&&p.text&&<><h4>{tr('nba.draft')}</h4><p className="pos-adraft">{p.text}</p>
    <Button variant="quiet" size="sm" onClick={()=>copy(p.text!,'draft')}>{copied==='draft'?tr('nba.copied'):tr('nba.copy')}</Button></>}
   {!toIdentify&&p.kind==='engage'&&<><h4>{tr('nba.engageContent')}</h4>
    {p.suggested_comment&&<><p className="pos-adetails__muted">{tr('nba.suggestedComment')}</p><p className="pos-adraft">{p.suggested_comment}</p>
     <Button variant="quiet" size="sm" onClick={()=>copy(p.suggested_comment!,'comment')}>{copied==='comment'?tr('nba.copied'):tr('nba.copy')}</Button></>}
    {p.suggested_dm_after_engagement&&<><p className="pos-adetails__muted">{tr('nba.suggestedDm')}</p><p className="pos-adraft">{p.suggested_dm_after_engagement}</p>
     <Button variant="quiet" size="sm" onClick={()=>copy(p.suggested_dm_after_engagement!,'dm')}>{copied==='dm'?tr('nba.copied'):tr('nba.copy')}</Button></>}</>}
   <h4>{t.indicators}</h4>
   <p className="pos-adetails__muted">{tr('nba.opportunityHint')}</p>
   <ul className="pos-aind">{([[t.opportunity,`${row.opportunity_score}/100`],['FIT',row.fit_score===null?t.none:`${row.fit_score}${row.fit_basis==='estimated'?' ~':''}`],['INTENT',row.intent_score],['TIMING',row.timing_score],
    [tr('nba.freshness'),row.freshness_score],[tr('nba.evidenceQuality'),row.evidence_quality_score]] as [string,string|number][]).map(([k,v])=><li key={k}><span>{k}</span><b>{v}</b></li>)}</ul>
  </details>
 </li>;
}

export function ActionsNative({m}:{m:ActionsView}){
 const {locale}=m;const tr=(k:TKey)=>translate(locale,k);const t=ACTIVITY_TEXT[locale];
 const set=(k:'signal_type'|'min_score'|'min_freshness',v:string)=>m.setFilter({...m.filter,[k]:v});
 return <div className="pos-act">
  {m.note&&<p role="status" className="pos-anote">{m.note}</p>}
  {m.error&&<p role="alert" className="pos-anote pos-anote--error">{m.error}</p>}
  <section className="pos-agroup" aria-label={tr('nba.section.today')}>
   <h3 className="pos-agroup__h">{tr('nba.section.today')}</h3>
   {m.today.length?<ul className="pos-alist">{m.today.map(r=><ActionItem key={r.id} row={r} m={m} say/>)}</ul>:<p className="pos-act__muted">{tr('nba.emptyToday')}</p>}
  </section>
  {SECTIONS.map(s=>{const rows=m.queue.filter(r=>s.actions.includes(r.recommended_action)&&!m.today.some(x=>x.id===r.id));
   return !rows.length?null:<details key={s.key} className="pos-agroup pos-adetails" open={s.key!=='wait'&&rows.length>0}>
    <summary><span>{tr(s.title)} <span className="pos-act__muted">({rows.length})</span></span><Icon name="chevron-down" size={16}/></summary>
    <ul className="pos-alist">{rows.map(r=><ActionItem key={r.id} row={r} m={m}/>)}</ul>
   </details>})}
  <details className="pos-adetails pos-afilters">
   <summary><span>{t.filters}</span><Icon name="chevron-down" size={16}/></summary>
   <div className="pos-afilters__grid">
    <label className="pos-afield"><span>{tr('nba.filter.signalType')}</span><select value={m.filter.signal_type} onChange={e=>set('signal_type',e.target.value)}>
     <option value="">{tr('common.all')}</option>{COMMERCIAL_SIGNAL_TYPES.map(x=><option key={x} value={x}>{typeLabel(x,locale)}</option>)}</select></label>
    <label className="pos-afield"><span>{tr('nba.filter.minScore')}</span><input type="number" inputMode="numeric" min="0" max="100" value={m.filter.min_score} onChange={e=>set('min_score',e.target.value)}/></label>
    <label className="pos-afield"><span>{tr('nba.filter.minFreshness')}</span><input type="number" inputMode="numeric" min="0" max="100" value={m.filter.min_freshness} onChange={e=>set('min_freshness',e.target.value)}/></label>
   </div>
  </details>
  <div className="pos-act__recompute"><Button variant="secondary" size="sm" disabled={m.busy} onClick={m.compute}>{tr('nba.compute')}</Button>
   <p className="pos-act__muted">{tr('nba.humanOnly')}</p></div>
 </div>;
}

// ── Vue d'ensemble (pipeline) ─────────────────────────────────────────────────────────────────────────────────────────
export type OverviewProps={locale:Locale;metrics:{label:string;value:string;sub:string}[];pipeline:{status:string;label:string;count:number}[];total:number;note:string;onStatus:(s:string)=>void};
export function ActivityOverview(p:OverviewProps){
 const t=ACTIVITY_TEXT[p.locale];
 return <div className="pos-aover">
  <section aria-label={t.figures}><ul className="pos-ametrics">{p.metrics.map(x=><li key={x.label}><span>{x.label}</span><b>{x.value}</b><small>{x.sub}</small></li>)}</ul></section>
  <section className="pos-apipe" aria-labelledby="pos-apipe-h">
   <h3 id="pos-apipe-h" className="pos-agroup__h">{t.pipeline}</h3>
   <ul className="pos-apipe__list">{p.pipeline.map(s=><li key={s.status}>
    <button type="button" className="pos-apipe__row" onClick={()=>p.onStatus(s.status)}>
     <span className="pos-apipe__label">{s.label}</span><b className="pos-apipe__count">{s.count}</b></button></li>)}</ul>
   <p className="pos-act__muted">{p.note}</p>
  </section>
 </div>;
}
