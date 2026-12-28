'use client';
// The first screen of an account that comes from the home page with a trade it CHOSE there (owner decision, 23 Dec. 2026:
// « Le métier choisi sur l'accueil suit dans l'essai, déjà rempli et modifiable »). A new account opens on the quick start
// (« Que vendez-vous ? »), where that trade would be lost: this card shows it, editable, and one click opens « Votre cible »,
// already filled in. Without a trade of our own list in the address, nothing changes: the usual screen (children) is shown.
// Nothing is created before the click.
// Owner request (28 Dec. 2026): the zone chosen there is shown and follows too, even chosen alone (the trade is then asked);
// someone who left before the end finds the same screen again. The two choices then come back from the account (`remembered`,
// src/onboarding/home-zone.ts), never from the browser; `resume`: their project exists already, « Votre cible » opens at once.
import './setup.css';
import {useEffect,useState,type ReactNode} from 'react';
import {homeTradeFrom,withHomeTrade,HOME_TRADE_PARAM} from '../../../onboarding/home-trade.ts';
import {HOME_ZONE_PARAM,homeChoiceFrom,homePlaceFrom,homeZoneOf,withHomeZone,type HomeChoice} from '../../../onboarding/home-zone.ts';
import {MAP_REGIONS} from '../../../home/map-regions.ts';

type Api=(path:string,method?:string,body?:unknown)=>Promise<any>;
type Trade={trade_key:string;label:string};
const inAddress=(key:string|null)=>{try{window.history.replaceState(window.history.state,'',withHomeTrade(window.location.href,key))}catch{/* history unavailable */}};
const named=(param:string)=>typeof window!=='undefined'&&new URLSearchParams(window.location.search).has(param);
const zoneInAddress=(value:string|null)=>{try{window.history.replaceState(window.history.state,'',withHomeZone(window.location.href,value))}catch{/* history unavailable */}};
const choice=()=>homeChoiceFrom(window.location.search);
const place=()=>homePlaceFrom(window.location.search,MAP_REGIONS);

export function HomeTradeStart({api,busy,remembered,resume,onStart,onForget,children}:{api:Api;busy:boolean;remembered:HomeChoice;resume:boolean;onStart:(c:HomeChoice)=>void;onForget:()=>void;children:ReactNode}){
 const [state,setState]=useState<'none'|'reading'|'shown'>(()=>named(HOME_TRADE_PARAM)||named(HOME_ZONE_PARAM)||remembered.trade||remembered.zone?'reading':'none');
 const [trades,setTrades]=useState<Trade[]>([]);const [key,setKey]=useState('');const [asked,setAsked]=useState(false);
 useEffect(()=>{if(state!=='reading')return;let live=true;
  // What the address says wins over what is remembered, as a whole.
  if(!named(HOME_TRADE_PARAM)&&!named(HOME_ZONE_PARAM)){inAddress(remembered.trade);zoneInAddress(remembered.zone)}
  api('onboarding/trades').then(r=>{if(!live)return;const list=(Array.isArray(r?.trades)?r.trades:[]) as Trade[];
   const chosen=homeTradeFrom(window.location.search,list.map(t=>t.trade_key));
   if(!chosen)inAddress(null);if(!place()){zoneInAddress(null);if(!chosen){setState('none');return}}
   if(resume&&chosen){onStart(choice());return}
   setTrades([...list].sort((a,b)=>a.label.localeCompare(b.label,'fr')));setKey(chosen??'');setAsked(!chosen);setState('shown')}).catch(()=>{if(live)setState('none')});
  return()=>{live=false};
  // eslint-disable-next-line react-hooks/exhaustive-deps
 },[]);
 if(state==='none')return <>{children}</>;
 const zone=state==='shown'?homeZoneOf(place()):null;
 return <section className="pos-hts" aria-label="Votre métier" data-testid="home-trade-start">
  {state==='reading'?<p role="status">Nous préparons votre cible.</p>:<>
   <h2>Votre métier</h2>
   <label>{asked?'Choisissez votre métier':'Choisi sur l’accueil, modifiable'}<select value={key} onChange={e=>{setKey(e.target.value);inAddress(e.target.value)}}>
    {asked&&!key&&<option value="" disabled>Votre métier</option>}
    {trades.map(t=><option key={t.trade_key} value={t.trade_key}>{t.label}</option>)}</select></label>
   {zone&&<p>Votre zone : <b>{zone.name}</b></p>}
   <button type="button" className="primary" disabled={busy||!key} onClick={()=>onStart(choice())}>Continuer</button>
   <button type="button" className="link" onClick={()=>{inAddress(null);onForget();setState('none')}}>Mon métier n’est pas dans la liste</button></>}
 </section>;
}
