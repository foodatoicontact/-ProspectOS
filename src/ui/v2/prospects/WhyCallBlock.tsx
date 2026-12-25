'use client';
// « Pourquoi l'appeler » (owner decision, 20 Dec. 2026, trial PR): first on a record — the official event, its date, its
// source and the trade's reason to call, before the score, INTENT and « Non documenté ». Read-only (src/whycall/api.ts):
// nothing for an excluded company (rule 068), nothing for an event not confirmed by the automatic verification, never a
// person's name. When there is nothing to say, the block is absent (no empty frame).
import {useEffect,useRef,useState} from 'react';
import type {Locale} from '../../../i18n/locale.ts';

type Api=(path:string,method?:string,body?:unknown)=>Promise<any>;
export type WhyCall={event:string;date:string|null;source_url:string;why_now:string|null;activity:string|null;move:string|null;verified:string|null};

export const WHY_CALL_TEXT={title:'Pourquoi l’appeler',source:'Voir l’annonce officielle (bodacc.fr)',published:'publiée le'} as const;

// The event first (what has just changed), then the reason to call in larger text, then the facts and the official source.
// The ways to reach the company are in the next block (« Joindre le décideur », owner decision of 22 Dec. 2026).
export function WhyCallView({w}:{w:WhyCall}){
 const t=WHY_CALL_TEXT;
 return <section className="pos-psec pos-pwhy" aria-labelledby="pos-prec-whycall" data-testid="record-why-call">
  <div className="pos-psec__head"><h3 id="pos-prec-whycall" className="pos-psec__title">{t.title}</h3></div>
  <p className="pos-pwhy__event"><span className="pos-sigdot" aria-hidden="true"/><span><b>{w.event}</b>{w.date&&<> <span className="pos-pwhy__date">{t.published} {w.date}</span></>}</span></p>
  {w.why_now&&<p className="pos-pwhy__now" data-testid="record-why-now">{w.why_now}</p>}
  {w.move&&<p className="pos-pwhy__fact">{w.move}</p>}
  {w.activity&&<p className="pos-pwhy__fact">{w.activity}</p>}
  {w.verified&&<p className="pos-psec__muted">{w.verified}</p>}
  <p className="pos-pwhy__source"><a href={w.source_url} target="_blank" rel="noreferrer">{t.source}</a></p>
 </section>;
}

export function WhyCallBlock({prospectId,api,locale}:{prospectId:string;api:Api;locale:Locale}){
 const [w,setW]=useState<WhyCall|null>(null);
 // The page recreates `api` on every render: depending on it reset the block and refetched endlessly (21 Dec. 2026 bug,
 // the record never showed « Pourquoi l'appeler »). Keep the latest api in a ref; refetch only when the record changes.
 const apiRef=useRef(api);apiRef.current=api;
 useEffect(()=>{let live=true;setW(null);
  if(locale!=='fr')return;
  apiRef.current(`prospects/${prospectId}/why-call`).then(r=>{if(live)setW(r?.why??null)}).catch(()=>{/* block absent */});
  return ()=>{live=false}},[prospectId,locale]);
 return w?<WhyCallView w={w}/>:null;
}
