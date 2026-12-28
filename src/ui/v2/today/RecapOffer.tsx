'use client';
// « Votre cible est enregistrée. Recevez chaque matin… » — shown once on Aujourd'hui right after « C'est bon »
// (src/ui/v2/today/recap-offer.ts). The member's choice goes through the same route as the toggle (set_morning_digest,
// migration 040, which records the consent). « Plus tard » hides the card; the setting stays in the account settings.
import {useEffect,useState} from 'react';
import {Button} from '../primitives.tsx';
import type {Locale} from '../../../i18n/locale.ts';
import {RECAP_OFFER_TEXT,offerable} from './recap-offer.ts';

type Api=(path:string,method?:string,body?:unknown)=>Promise<any>;
export function RecapOffer({api,locale,onClose}:{api:Api;locale:Locale;onClose:()=>void}){
 const t=RECAP_OFFER_TEXT[locale];
 const [phase,setPhase]=useState<'loading'|'offer'|'done'|'none'>('loading');const [busy,setBusy]=useState(false);const [error,setError]=useState('');
 useEffect(()=>{let live=true;api('account/morning-digest').then(r=>{if(live)setPhase(offerable(r)?'offer':'none')}).catch(()=>{if(live)setPhase('none')});return()=>{live=false}// Read once.
  // eslint-disable-next-line react-hooks/exhaustive-deps
 },[]);
 useEffect(()=>{if(phase==='none')onClose()},[phase]);// eslint-disable-line react-hooks/exhaustive-deps
 async function activate(){
  setBusy(true);setError('');
  try{const r=await api('account/morning-digest','POST',{enabled:true});if(r?.enabled)setPhase('done');else setError(t.error)}
  catch{setError(t.error)}finally{setBusy(false)}
 }
 if(phase==='loading'||phase==='none')return null;
 return <section className="pos-recap-offer" data-testid="recap-offer" aria-label={t.activate}>
  {phase==='done'?<p role="status">{t.done}</p>:<>
   <p><b>{t.title}</b> {t.body}</p>
   {error&&<p role="alert">{error}</p>}
   <div className="pos-recap-offer__row">
    <Button variant="secondary" size="sm" disabled={busy} onClick={()=>void activate()}>{t.activate}</Button>
    <button type="button" className="pos-textlink" onClick={onClose}>{t.later}</button>
   </div></>}
 </section>;
}
