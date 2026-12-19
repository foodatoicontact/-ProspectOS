'use client';
// /abonnement — Solo, Pro and Équipe, billed monthly (default) or annually ("2 mois offerts"; owner decision, 13 Dec. 2026).
// The browser only names the offer and the interval: the server picks the price, re-reads it from Stripe and checks the
// amount (src/server/billing/checkout.ts). Quotas stay monthly, even on an annual subscription (089).
import {useCallback,useEffect,useState} from 'react';
import {createClient} from '@supabase/supabase-js';
import {CHECKOUT_PRICES,PLAN_QUOTAS,TEAM_PRICING} from '../../../domain/plans.ts';
import {ANNUAL_BADGE,ANNUAL_PRICES,TEAM_ANNUAL,euros,type BillingInterval} from '../../../domain/billing-catalog.ts';
import {VAT_PRICE_NOTE} from '../../../domain/legal.ts';
import '../dedicated/dedicated.css';
const sbUrl=process.env.NEXT_PUBLIC_SUPABASE_URL,sbKey=process.env.NEXT_PUBLIC_SUPABASE_PUBLISHABLE_KEY;
const auth=sbUrl&&sbKey?createClient(sbUrl,sbKey):null;
type Offers={BETA:boolean;PRO:boolean;TEAM:boolean;year?:{BETA:boolean;PRO:boolean;TEAM:boolean}};
export const offerPrice=(plan:'BETA'|'PRO'|'TEAM',i:BillingInterval)=>plan==='TEAM'?(i==='month'?TEAM_PRICING.baseAmount:TEAM_ANNUAL.baseAmount)
 :i==='month'?CHECKOUT_PRICES[plan].unitAmount:ANNUAL_PRICES[plan];
export function IntervalToggle({value,onChange}:{value:BillingInterval;onChange:(v:BillingInterval)=>void}){
 return <div role="radiogroup" aria-label="Facturation" className="pos-ded__actions">
  <button type="button" role="radio" aria-checked={value==='month'} className={`pos-ded__btn${value==='month'?' pos-ded__btn--primary':''}`} onClick={()=>onChange('month')}>Mensuel</button>
  <button type="button" role="radio" aria-checked={value==='year'} className={`pos-ded__btn${value==='year'?' pos-ded__btn--primary':''}`} onClick={()=>onChange('year')}>Annuel · {ANNUAL_BADGE}</button>
 </div>;
}
export function SubscribeApp(){
 const [token,setToken]=useState<string|null|undefined>(undefined);
 const [offers,setOffers]=useState<Offers|null>(null);const [interval,setInterval]=useState<BillingInterval>('month');
 const [error,setError]=useState('');const [busy,setBusy]=useState(false);
 useEffect(()=>{if(!auth){setToken(null);return}auth.auth.getSession().then(({data})=>setToken(data.session?.access_token??null)).catch(()=>setToken(null))},[]);
 const api=useCallback(async(path:string,method='GET',body?:unknown)=>{
  const res=await fetch(`/api/v1/${path}`,{method,headers:{Authorization:`Bearer ${token}`,...(body?{'Content-Type':'application/json'}:{})},body:body?JSON.stringify(body):undefined});
  const d=await res.json().catch(()=>({}));if(!res.ok)throw Error(typeof d?.error==='string'?d.error:'Action impossible pour le moment.');return d;
 },[token]);
 useEffect(()=>{if(token)api('account').then(d=>setOffers(d.billing_offers??null)).catch(()=>setOffers(null))},[token,api]);
 const choose=async(plan:'BETA'|'PRO'|'TEAM')=>{setBusy(true);setError('');
  try{const r=await api('billing/checkout','POST',{plan,...(interval==='year'?{interval}:{})});if(typeof r.url==='string'&&r.url.startsWith('https://checkout.stripe.com/'))window.location.assign(r.url)}
  catch(e){setError(e instanceof Error?e.message:'Action impossible pour le moment.')}finally{setBusy(false)}};
 if(token===undefined)return <div className="pos-ded"><p className="pos-ded__muted">Chargement…</p></div>;
 if(token===null)return <div className="pos-ded"><h2>Choisir mon offre</h2>
  <p className="pos-ded__muted">Connectez-vous à ProspectOS pour choisir votre offre.</p>
  <div className="pos-ded__actions"><a className="pos-ded__btn pos-ded__btn--primary" href="/#inscription">Se connecter</a></div></div>;
 const open=(p:'BETA'|'PRO'|'TEAM')=>!!(interval==='year'?offers?.year?.[p]:offers?.[p]);
 const per=interval==='year'?'/ an':'/ mois';
 const card=(plan:'BETA'|'PRO'|'TEAM',name:string,detail:string)=><article key={plan} className="pos-ded__card" style={{marginBottom:12}}>
  <h3>{name}</h3>
  <p><b>{euros(offerPrice(plan,interval))}</b> {per}{interval==='year'&&<> · soit {euros(Math.round(offerPrice(plan,'year')/12))} par mois</>}</p>
  <p className="pos-ded__muted">{detail}</p>
  <button type="button" className="pos-ded__btn pos-ded__btn--primary" disabled={busy||!open(plan)} onClick={()=>choose(plan)}>{open(plan)?'Choisir cette offre':'Indisponible pour le moment'}</button>
 </article>;
 return <div className="pos-ded" data-testid="subscribe-app">
  <h2>Choisir mon offre</h2>
  <IntervalToggle value={interval} onChange={setInterval}/>
  {error&&<p className="pos-ded__note pos-ded__note--error" role="alert">{error}</p>}
  {card('BETA','ProspectOS Solo',`${PLAN_QUOTAS.BETA.discovery} recherches et ${PLAN_QUOTAS.BETA.analysis} analyses par mois.`)}
  {card('PRO','ProspectOS Pro',`${PLAN_QUOTAS.PRO.discovery} recherches et ${PLAN_QUOTAS.PRO.analysis} analyses par mois.`)}
  {card('TEAM','ProspectOS Équipe',`${TEAM_PRICING.includedSeats} comptes inclus, puis ${euros(interval==='year'?TEAM_ANNUAL.extraSeatAmount:TEAM_PRICING.extraSeatAmount)} ${per} par compte supplémentaire (jusqu’à ${TEAM_PRICING.maxSeats}).`)}
  <p className="pos-ded__muted">Prix {interval==='year'?'par an, payables d’avance':'par mois'} — {VAT_PRICE_NOTE}. Les volumes sont remis à zéro chaque mois, même en annuel.{interval==='year'?' Résiliation : l’accès reste ouvert jusqu’à la fin de l’année payée, sans remboursement au prorata.':' Sans engagement.'}</p>
 </div>;
}
