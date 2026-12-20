'use client';
// Bandeau d'essai de la veille sur Aujourd'hui (migration 093, owner decision of 20 Dec. 2026). Read from
// GET /projects/:id/trial-banner (src/trial/api.ts): nothing is shown outside a trial. The watch comes first (its button asks
// for a demo and a quote; it never starts a payment), then « Je préfère chercher moi-même : Solo ou Pro », which opens the
// offers dialog. The price appears only where the region is open to sale; the server decides it.
import {useEffect,useState} from 'react';
import {Button} from '../primitives.tsx';
import type {TrialBanner as Banner} from '../../../trial/model.ts';

type Api=(path:string,method?:string,body?:unknown)=>Promise<any>;
export function TrialBanner({projectId,api,onOffers}:{projectId:string;api:Api;onOffers?:()=>void}){
 const [b,setB]=useState<Banner|null>(null);
 useEffect(()=>{let live=true;setB(null);
  api(`projects/${projectId}/trial-banner`).then(r=>{if(live)setB((r?.banner??null) as Banner|null)}).catch(()=>{});
  return()=>{live=false}},[projectId]);// eslint-disable-line react-hooks/exhaustive-deps
 if(!b)return null;
 return <section className="pos-banner pos-banner--verify pos-banner--trial" role="status" data-testid="today-trial-banner">
  <div className="pos-banner__text"><p><b>{b.title}</b></p><p>{b.body}</p>{b.fill_text&&<p data-testid="today-trial-fill">{b.fill_text}</p>}</div>
  <div className="pos-banner__actions"><a className="pos-btn pos-btn--primary pos-btn--sm" href={b.cta_href}>{b.cta}</a>
  {onOffers&&<Button size="sm" variant="secondary" onClick={onOffers}>{b.secondary}</Button>}</div>
 </section>;
}
