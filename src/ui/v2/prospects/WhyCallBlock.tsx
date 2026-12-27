'use client';
// « Pourquoi l'appeler » (owner decisions, 20 and 22-23 Dec. 2026): first on a record, in three lines — the official event
// with its proof, the reason to call now, the action. Everything else is folded (« En savoir plus »). Read-only
// (src/whycall/api.ts): nothing for an excluded company (rule 068), never an event the automatic verification did not
// confirm, never a person's name.
// No event to show: « n'affiche pas « Il manque l'événement ». Montre une seule action, qui doit vraiment être possible » —
// find the phone number of an identified company, or identify it.
// Owner request (27 Dec. 2026, one style): the event and its date come first, in pink, the only pink of the record; then where,
// the reason, one main button, and the notice as a link. The section keeps its title for screen readers.
import {useEffect,useRef,useState,type ReactNode} from 'react';
import {IdentifiedNote} from './IdentifiedNote.tsx';
import type {Locale} from '../../../i18n/locale.ts';
import {FIND_PHONE_TEXT,mapsSearchUrl} from '../../../contact/maps.ts';
import {PublicRecordsControl} from '../../../components/PublicRecordsControl.tsx';
import {eventOn,movePlaces,reasonOf} from '../fresh.ts';

type Api=(path:string,method?:string,body?:unknown)=>Promise<any>;
export type WhyCall={event:string;date:string|null;source_url:string;why_now:string|null;activity:string|null;move:string|null;verified:string|null};
// The company has no SIREN yet: the one action is to say which company it is (nothing is guessed, nothing is contacted).
export type Identify={disabled:boolean;onBusyChange:(active:boolean)=>void;onSaved:()=>Promise<void>};

export const WHY_CALL_TEXT={title:'Pourquoi l’appeler',source:'Annonce officielle',more:'En savoir plus',identify:'Identifier l’entreprise',identified:'Entreprise identifiée.'} as const;

export function WhyCallView({w,maps,identify}:{w:WhyCall|null;maps?:string|null;identify?:ReactNode}){
 const t=WHY_CALL_TEXT;const places=movePlaces(w?.move??null);
 const action=identify?<div className="pos-island pos-pwhy__identify" data-testid="record-identify">{identify}</div>
  :maps?<p className="pos-pwhy__action"><a className="pos-btn pos-btn--primary pos-btn--lg pos-btn--full" href={maps} target="_blank" rel="noreferrer" title={FIND_PHONE_TEXT.fr.hint} data-testid="record-find-phone">{FIND_PHONE_TEXT.fr.label}</a></p>:null;
 if(!w)return action&&<section className="pos-pwhy" aria-label={identify?t.identify:FIND_PHONE_TEXT.fr.label} data-testid="record-one-action">{action}</section>;
 return <section className="pos-pwhy" aria-labelledby="pos-prec-whycall" data-testid="record-why-call">
  <h3 id="pos-prec-whycall" className="pos-visually-hidden">{t.title}</h3>
  <p className="pos-fresh pos-pwhy__event"><mark>{eventOn(w.event,w.date)}</mark>{places&&<span className="pos-fresh__place">, {places}</span>}</p>
  {w.why_now&&<p className="pos-pwhy__reason" data-testid="record-why-now">{reasonOf(w.why_now)}</p>}
  {action}
  <a className="pos-textlink" href={w.source_url} target="_blank" rel="noreferrer">{t.source}</a>
  {(w.activity||w.verified)&&<details className="pos-pwhy__more" data-testid="record-why-more"><summary>{t.more}</summary>
   {w.activity&&<p>{w.activity}</p>}{w.verified&&<p>{w.verified}</p>}</details>}
 </section>;
}

export function WhyCallBlock({prospectId,api,locale,company,city,identify}:{prospectId:string;api:Api;locale:Locale;company?:string|null;city?:string|null;identify?:Identify|null}){
 // undefined: being read. null: nothing to say. 'excluded': the company may not be prospected, nothing at all is shown.
 const [w,setW]=useState<WhyCall|null|undefined|'excluded'>(undefined);
 // The page recreates `api` on every render: depending on it reset the block and refetched endlessly (21 Dec. 2026 bug,
 // the record never showed « Pourquoi l'appeler »). Keep the latest api in a ref; refetch only when the record changes.
 const apiRef=useRef(api);apiRef.current=api;
 useEffect(()=>{let live=true;setW(undefined);
  if(locale!=='fr')return;
  apiRef.current(`prospects/${prospectId}/why-call`).then(r=>{if(live)setW(r?.reason==='excluded'?'excluded':r?.why??null)}).catch(()=>{if(live)setW(null)});
  return ()=>{live=false}},[prospectId,locale]);
 if(w===undefined||w==='excluded')return null;
 return <>{locale==='fr'&&<IdentifiedNote asking={!!identify} text={WHY_CALL_TEXT.identified}/>}<WhyCallView w={w} maps={mapsSearchUrl(company,city)}
  identify={identify?<PublicRecordsControl prospectId={prospectId} api={api} locale={locale} disabled={identify.disabled} onBusyChange={identify.onBusyChange} onSaved={identify.onSaved} buttonLabel={WHY_CALL_TEXT.identify} hideHint/>:null}/></>;
}
