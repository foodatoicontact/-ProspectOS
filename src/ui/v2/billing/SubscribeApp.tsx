'use client';
// /abonnement — Solo, Pro and Équipe, billed monthly (default) or annually ("2 mois offerts"; owner decision, 13 Dec. 2026).
// The browser only names the offer and the interval: the server picks the price, re-reads it from Stripe and checks the
// amount (src/server/billing/checkout.ts). Quotas stay monthly, even on an annual subscription (089).
// Owner request (28 Dec. 2026): the common menu and style, and the way to « Votre veille ».
import {useEffect,useState} from 'react';
import {CHECKOUT_PRICES,PLAN_QUOTAS,TEAM_PRICING} from '../../../domain/plans.ts';
import {ANNUAL_BADGE,ANNUAL_PRICES,TEAM_ANNUAL,euros,type BillingInterval} from '../../../domain/billing-catalog.ts';
import {VAT_PRICE_NOTE} from '../../../domain/legal.ts';
import {AccountPage,said,type PageContext} from '../account/AccountPage.tsx';
import {Button} from '../primitives.tsx';
type Offers={BETA:boolean;PRO:boolean;TEAM:boolean;year?:{BETA:boolean;PRO:boolean;TEAM:boolean}};
export const offerPrice=(plan:'BETA'|'PRO'|'TEAM',i:BillingInterval)=>plan==='TEAM'?(i==='month'?TEAM_PRICING.baseAmount:TEAM_ANNUAL.baseAmount)
 :i==='month'?CHECKOUT_PRICES[plan].unitAmount:ANNUAL_PRICES[plan];
export function IntervalToggle({value,onChange}:{value:BillingInterval;onChange:(v:BillingInterval)=>void}){
 return <fieldset className="pos-page__interval"><legend className="pos-visually-hidden">Facturation</legend>
  <label className="pos-radio"><input type="radio" name="interval" checked={value==='month'} onChange={()=>onChange('month')}/> Chaque mois</label>
  <label className="pos-radio"><input type="radio" name="interval" checked={value==='year'} onChange={()=>onChange('year')}/> Chaque année : {ANNUAL_BADGE}</label>
 </fieldset>;
}
export function SubscribeApp(){
 return <AccountPage title="Votre abonnement" signedOut={<><h2>Choisir mon offre</h2><p className="pos-page__lead">Connectez-vous à ProspectOS pour choisir votre offre.</p>
  <a className="pos-btn pos-btn--primary pos-btn--lg pos-page__go" href="/#inscription">Me connecter</a></>}>{c=><Subscribe {...c}/>}</AccountPage>;
}
function Subscribe({api,account}:PageContext){
 const [interval,setInterval]=useState<BillingInterval>('month');
 const [error,setError]=useState('');const [busy,setBusy]=useState(false);const [watch,setWatch]=useState<string|null>(null);
 const offers=(account?.billing_offers??null) as Offers|null;
 useEffect(()=>{api('watch').then(d=>setWatch(d.watch&&d.watch.status!=='CANCELED'?d.watch.scope_label:null)).catch(()=>{})},[api]);
 const choose=async(plan:'BETA'|'PRO'|'TEAM')=>{setBusy(true);setError('');
  try{const r=await api('billing/checkout','POST',{plan,...(interval==='year'?{interval}:{})});if(typeof r.url==='string'&&r.url.startsWith('https://checkout.stripe.com/'))window.location.assign(r.url)}
  catch(e){setError(said(e))}finally{setBusy(false)}};
 const open=(p:'BETA'|'PRO'|'TEAM')=>!!(interval==='year'?offers?.year?.[p]:offers?.[p]);
 const per=interval==='year'?'par an':'par mois';
 const offer=(plan:'BETA'|'PRO'|'TEAM',name:string,detail:string)=><li key={plan} className="pos-trow">
  <h4 className="pos-trow__name">{name}</h4>
  <p><b>{euros(offerPrice(plan,interval))} {per}</b>{interval==='year'&&<>, soit {euros(Math.round(offerPrice(plan,'year')/12))} par mois</>}</p>
  <p className="pos-page__soft">{detail}</p>
  {open(plan)?<div><Button size="lg" disabled={busy} onClick={()=>choose(plan)} aria-label={`Choisir ${name}`}>Choisir cette offre</Button></div>:<p className="pos-page__soft">Indisponible pour le moment.</p>}
 </li>;
 return <div data-testid="subscribe-app">
  <h2>Votre abonnement</h2>
  {error&&<p className="pos-banner pos-banner--error" role="alert">{error}</p>}
  <section aria-labelledby="sub-watch"><h3 id="sub-watch">La veille</h3>
   <p>{watch?`Votre veille est ouverte : ${watch}.`:'Chaque lundi, les entreprises à appeler dans votre zone, avec la raison de les appeler.'}</p>
   <a className="pos-btn pos-btn--primary pos-btn--lg pos-page__go" href="/veille">{watch?'Ouvrir « Votre veille »':'Voir la veille'}</a></section>
  <section className="pos-page__part" aria-labelledby="sub-soft"><h3 id="sub-soft">Chercher vous-même : le logiciel</h3>
   <IntervalToggle value={interval} onChange={setInterval}/>
   <ul className="pos-trows">
    {offer('BETA','ProspectOS Solo',`${PLAN_QUOTAS.BETA.discovery} recherches et ${PLAN_QUOTAS.BETA.analysis} analyses par mois.`)}
    {offer('PRO','ProspectOS Pro',`${PLAN_QUOTAS.PRO.discovery} recherches et ${PLAN_QUOTAS.PRO.analysis} analyses par mois.`)}
    {offer('TEAM','ProspectOS Équipe',`${TEAM_PRICING.includedSeats} comptes inclus, puis ${euros(interval==='year'?TEAM_ANNUAL.extraSeatAmount:TEAM_PRICING.extraSeatAmount)} ${per} par compte supplémentaire (jusqu’à ${TEAM_PRICING.maxSeats}).`)}
   </ul>
   <p className="pos-page__soft">{VAT_PRICE_NOTE}. Les volumes sont remis à zéro chaque mois, même en annuel.{interval==='year'?' L’année est payée d’avance. Si vous résiliez, l’accès reste ouvert jusqu’à la fin de l’année payée, sans remboursement au prorata.':' Sans engagement.'}</p>
  </section>
 </div>;
}
