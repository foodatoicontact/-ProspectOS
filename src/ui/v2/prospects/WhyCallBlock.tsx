'use client';
// « Pourquoi l'appeler » (owner decisions, 20 and 22-23 Dec. 2026): first on a record, in three lines — the official event
// with its proof, the reason to call now, the action. Everything else is folded (« En savoir plus »). Read-only
// (src/whycall/api.ts): nothing for an excluded company (rule 068), never an event the automatic verification did not
// confirm, never a person's name.
// No event to show: « n'affiche pas « Il manque l'événement ». Montre une seule action, qui doit vraiment être possible » —
// find the phone number of an identified company, or identify it.
import {useEffect,useRef,useState,type ReactNode} from 'react';
import type {Locale} from '../../../i18n/locale.ts';
import {FIND_PHONE_TEXT,mapsSearchUrl} from '../../../contact/maps.ts';
import {PublicRecordsControl} from '../../../components/PublicRecordsControl.tsx';
import {Icon} from '../primitives.tsx';

type Api=(path:string,method?:string,body?:unknown)=>Promise<any>;
export type WhyCall={event:string;date:string|null;source_url:string;why_now:string|null;activity:string|null;move:string|null;verified:string|null};
// The company has no SIREN yet: the one action is to say which company it is (nothing is guessed, nothing is contacted).
export type Identify={disabled:boolean;onBusyChange:(active:boolean)=>void;onSaved:()=>Promise<void>};

export const WHY_CALL_TEXT={title:'Pourquoi l’appeler',source:'Voir l’annonce',more:'En savoir plus',identify:'Identifier l’entreprise',identified:'Entreprise identifiée.'} as const;

export function WhyCallView({w,maps,identify}:{w:WhyCall|null;maps?:string|null;identify?:ReactNode}){
 const t=WHY_CALL_TEXT;
 const action=identify?<div className="pos-island pos-pwhy__identify" data-testid="record-identify">{identify}</div>
  :maps?<p className="pos-pwhy__action"><a className="pos-btn pos-btn--primary pos-btn--md" href={maps} target="_blank" rel="noreferrer" title={FIND_PHONE_TEXT.fr.hint} data-testid="record-find-phone">{FIND_PHONE_TEXT.fr.label}</a></p>:null;
 if(!w)return action&&<section className="pos-psec pos-psec--lead" aria-label={identify?t.identify:FIND_PHONE_TEXT.fr.label} data-testid="record-one-action">{action}</section>;
 return <section className="pos-psec pos-psec--lead pos-pwhy" aria-labelledby="pos-prec-whycall" data-testid="record-why-call">
  <div className="pos-psec__head"><h3 id="pos-prec-whycall" className="pos-psec__title">{t.title}</h3></div>
  <p className="pos-pwhy__event"><b>{w.move??w.event}</b>{w.date&&<>{w.date} · </>}<a href={w.source_url} target="_blank" rel="noreferrer">{t.source}<Icon name="external" size={14}/></a></p>
  {w.why_now&&<p className="pos-pwhy__reason" data-testid="record-why-now">{w.why_now}</p>}
  {action}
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
 // Once identified, the form leaves the screen: say so, and give the focus to that sentence instead of losing it.
 const asked=useRef(false),said=useRef<HTMLParagraphElement>(null);const [identified,setIdentified]=useState(false);const asking=!!identify;
 useEffect(()=>{if(asking){asked.current=true;setIdentified(false)}else if(asked.current){asked.current=false;setIdentified(true)}},[asking]);
 useEffect(()=>{if(identified)said.current?.focus()},[identified]);
 if(w===undefined||w==='excluded')return null;
 return <>{identified&&locale==='fr'&&<p ref={said} tabIndex={-1} role="status" className="pos-pwhy__identified" data-testid="record-identified">{WHY_CALL_TEXT.identified}</p>}<WhyCallView w={w} maps={mapsSearchUrl(company,city)}
  identify={identify?<PublicRecordsControl prospectId={prospectId} api={api} locale={locale} disabled={identify.disabled} onBusyChange={identify.onBusyChange} onSaved={identify.onSaved} buttonLabel={WHY_CALL_TEXT.identify} hideHint/>:null}/></>;
}
