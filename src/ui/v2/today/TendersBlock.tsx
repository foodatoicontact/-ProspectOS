'use client';
// « Marchés publics ouverts » on Today (migration 081, owner decisions of 7 and 12 Dec. 2026): the open calls for tenders of
// the project's trade and zone, from the BOAMP, sorted by deadline (the soonest first). Each notice shows its subject, the
// buying organisation (never a person), the place of performance as the notice declares it (« Publié dans votre département, lieu d’exécution non précisé »
// otherwise), its deadline, for a BTP client the lots of its own trades, the DILA's mention « Source : BOAMP – DILA, avis
// publié le … » and the link to the official notice. Nothing is answered from here. A BTP client that has not ticked its
// trades of the building is asked to.
import {useEffect,useState} from 'react';
import {Button} from '../primitives.tsx';
import type {Locale} from '../../../i18n/locale.ts';

type Api=(path:string,method?:string,body?:unknown)=>Promise<any>;
export type TenderCard={id:string;title:string;buyer:string;deadline:string;published_on:string;place:string;place_known:boolean;
 trades:string[];lots:{num:string|null;title:string;trades:string[]}[];rectified:boolean;url:string;source_line:string};
const FIRST=5;

const daysLeft=(iso:string,now=Date.now())=>Math.max(0,Math.ceil((new Date(iso).getTime()-now)/86400_000));
const frDay=(iso:string)=>new Date(iso).toLocaleDateString('fr-FR',{day:'numeric',month:'long',timeZone:'Europe/Paris'});
export function deadlineText(iso:string,now=Date.now()){const n=daysLeft(iso,now);
 return `Réponse avant le ${frDay(iso)} · ${n===0?'aujourd’hui':n===1?'demain':`dans ${n} jours`}`}

export function TenderItem({t}:{t:TenderCard}){
 return <li className="pos-tender" data-testid="today-tender">
  <p className="pos-tender__subject">{t.title}</p>
  <p className="pos-tender__meta">{t.buyer} · {t.place}</p>
  <p className="pos-tender__deadline">{deadlineText(t.deadline)}</p>
  {t.lots.length>0?<ul className="pos-tender__lots">{t.lots.slice(0,6).map((l,i)=><li key={i}>{l.num?`Lot ${l.num} – `:''}{l.title||l.trades.join(', ')}</li>)}</ul>
   :t.trades.length>0&&<p className="pos-tender__meta">{t.trades.join(', ')}</p>}
  {t.rectified&&<p className="pos-tender__note">Avis rectifié : vérifiez l’avis officiel</p>}
  <a href={t.url} target="_blank" rel="noopener noreferrer">Voir l’avis officiel</a>
  <p className="pos-tender__source">{t.source_line}</p>
 </li>;
}

export function TendersBlock({projectId,api,locale,onTarget}:{projectId:string;api:Api;locale:Locale;onTarget?:()=>void}){
 const [items,setItems]=useState<TenderCard[]>([]);const [near,setNear]=useState<TenderCard[]>([]);
 const [needsCorps,setNeedsCorps]=useState(false);const [all,setAll]=useState(false);
 useEffect(()=>{let live=true;setItems([]);setNear([]);setNeedsCorps(false);setAll(false);
  api(`projects/${projectId}/boamp`).then(r=>{if(!live||!r?.supported)return;setNeedsCorps(!!r.needs_corps);
   if(Array.isArray(r.notices))setItems(r.notices);if(Array.isArray(r.neighbours))setNear(r.neighbours)}).catch(()=>{});
  return()=>{live=false}},[projectId]);
 if(locale!=='fr')return null; // French public tenders, French screen.
 if(needsCorps)return <section className="pos-tenders pos-card" data-testid="today-tenders-corps">
  <h3 className="pos-tenders__title">Marchés publics</h3>
  <p className="pos-tender__meta">Cochez vos corps d’état pour recevoir les appels d’offres publics de votre zone.</p>
  {onTarget&&<Button size="sm" variant="primary" onClick={onTarget}>Choisir mes corps d’état</Button>}
 </section>;
 if(!items.length&&!near.length)return null;
 const shown=all?items:items.slice(0,FIRST);
 // Owner decision (12 Dec. 2026): the counter counts the zone only; the neighbouring departments are a folded section below,
 // same cards, same sources — nothing hidden, nothing mixed with the zone.
 return <section className="pos-tenders pos-card" data-testid="today-tenders" aria-labelledby="pos-tenders-title">
  <div className="pos-tenders__head"><h3 id="pos-tenders-title" className="pos-tenders__title">Marchés publics ouverts dans votre zone · {items.length}</h3></div>
  {items.length?<ol className="pos-tenders__list">{shown.map(t=><TenderItem key={t.id} t={t}/>)}</ol>
   :<p className="pos-tender__meta" data-testid="today-tenders-none">Aucun appel d’offres ouvert dans votre zone pour le moment.</p>}
  {items.length>FIRST&&<Button size="sm" variant="secondary" onClick={()=>setAll(!all)}>{all?'Voir moins':`Voir les ${items.length-FIRST} autres`}</Button>}
  {near.length>0&&<details className="pos-tenders__near" data-testid="today-tenders-near">
   <summary>Départements voisins · {near.length}</summary>
   <ol className="pos-tenders__list">{near.map(t=><TenderItem key={t.id} t={t}/>)}</ol>
  </details>}
 </section>;
}
