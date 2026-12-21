'use client';
// Bandeau d'essai de la veille sur Aujourd'hui (migration 093, owner decision of 20 Dec. 2026). Read from
// GET /projects/:id/trial-banner (src/trial/api.ts): nothing is shown outside a trial. The watch comes first (its button asks
// for a demo and a quote; it never starts a payment), then « Je préfère chercher moi-même : Solo ou Pro », which opens the
// offers dialog. The price appears only where the region is open to sale; the server decides it.
import {useEffect,useRef,useState} from 'react';
import {Button} from '../primitives.tsx';
import type {TrialBanner as Banner} from '../../../trial/model.ts';

type Api=(path:string,method?:string,body?:unknown)=>Promise<any>;
// Migration 094: while the trial's companies are being verified (banner.refresh), the banner is read again every
// REFRESH_MS, at most REFRESH_MAX times (two minutes); each time some were verified, and when the run ends, « Aujourd'hui »
// is refreshed (onVerified). Never a timer once the verification is over.
export const REFRESH_MS=5000,REFRESH_MAX=24;
export function TrialBanner({projectId,api,onOffers,onVerified}:{projectId:string;api:Api;onOffers?:()=>void;onVerified?:()=>void}){
 const [b,setB]=useState<Banner|null>(null);const [tick,setTick]=useState(0);const tries=useRef(0);const last=useRef<string|null>(null);
 useEffect(()=>{tries.current=0;last.current=null;setTick(0)},[projectId]);
 useEffect(()=>{let live=true;if(tick===0)setB(null);
  api(`projects/${projectId}/trial-banner`).then(r=>{if(!live)return;const next=(r?.banner??null) as Banner|null;setB(next);
   const key=next?`${next.fill}|${next.fill_text??''}`:null;
   if(last.current!==null&&key!==last.current)onVerified?.();
   last.current=key;
  }).catch(()=>{});
  return()=>{live=false}},[projectId,tick]);// eslint-disable-line react-hooks/exhaustive-deps
 useEffect(()=>{if(!b?.refresh||tries.current>=REFRESH_MAX)return;const t=setTimeout(()=>{tries.current++;setTick(x=>x+1)},REFRESH_MS);return()=>clearTimeout(t)},[b]);
 if(!b)return null;
 return <section className="pos-banner pos-banner--verify pos-banner--trial" role="status" data-testid="today-trial-banner">
  <div className="pos-banner__text"><p><b>{b.title}</b></p><p>{b.body}</p>{b.fill_text&&<p data-testid="today-trial-fill">{b.fill_text}</p>}</div>
  <div className="pos-banner__actions"><a className="pos-btn pos-btn--primary pos-btn--sm" href={b.cta_href}>{b.cta}</a>
  {onOffers&&<Button size="sm" variant="secondary" onClick={onOffers}>{b.secondary}</Button>}</div>
 </section>;
}
