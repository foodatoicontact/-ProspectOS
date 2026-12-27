'use client';
// The first screen of an account that comes from the home page with a trade it CHOSE there (owner decision, 23 Dec. 2026:
// « Le métier choisi sur l'accueil suit dans l'essai, déjà rempli et modifiable »). A new account opens on the quick start
// (« Que vendez-vous ? »), where that trade would be lost: this card shows it, editable, and one click opens « Votre cible »,
// already filled in. Without a trade of our own list in the address, nothing changes: the usual screen (children) is shown.
// Nothing is created before the click, and the trade stays in the address only (src/onboarding/home-trade.ts).
import './setup.css';
import {useEffect,useState,type ReactNode} from 'react';
import {homeTradeFrom,withHomeTrade,HOME_TRADE_PARAM} from '../../../onboarding/home-trade.ts';

type Api=(path:string,method?:string,body?:unknown)=>Promise<any>;
type Trade={trade_key:string;label:string};
const inAddress=(key:string|null)=>{try{window.history.replaceState(window.history.state,'',withHomeTrade(window.location.href,key))}catch{/* history unavailable */}};

export function HomeTradeStart({api,busy,onStart,children}:{api:Api;busy:boolean;onStart:()=>void;children:ReactNode}){
 const [state,setState]=useState<'none'|'reading'|'shown'>(()=>typeof window!=='undefined'&&new URLSearchParams(window.location.search).has(HOME_TRADE_PARAM)?'reading':'none');
 const [trades,setTrades]=useState<Trade[]>([]);const [key,setKey]=useState('');
 useEffect(()=>{if(state!=='reading')return;let live=true;
  api('onboarding/trades').then(r=>{if(!live)return;const list=(Array.isArray(r?.trades)?r.trades:[]) as Trade[];
   const chosen=homeTradeFrom(window.location.search,list.map(t=>t.trade_key));
   if(!chosen){inAddress(null);setState('none');return}
   setTrades([...list].sort((a,b)=>a.label.localeCompare(b.label,'fr')));setKey(chosen);setState('shown')}).catch(()=>{if(live)setState('none')});
  return()=>{live=false};
  // eslint-disable-next-line react-hooks/exhaustive-deps
 },[]);
 if(state==='none')return <>{children}</>;
 return <section className="pos-hts" aria-label="Votre métier" data-testid="home-trade-start">
  {state==='reading'?<p role="status">Nous préparons votre cible.</p>:<>
   <h2>Votre métier</h2>
   <label>Choisi sur l’accueil, modifiable<select value={key} onChange={e=>{setKey(e.target.value);inAddress(e.target.value)}}>
    {trades.map(t=><option key={t.trade_key} value={t.trade_key}>{t.label}</option>)}</select></label>
   <button type="button" className="primary" disabled={busy} onClick={onStart}>Continuer</button>
   <button type="button" className="link" onClick={()=>{inAddress(null);setState('none')}}>Mon métier n’est pas dans la liste</button></>}
 </section>;
}
