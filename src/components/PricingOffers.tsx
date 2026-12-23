'use client';
// /tarifs — the offers with the Monthly / Annual toggle (owner decision, 13 Dec. 2026: annual billing for every offer,
// "2 mois offerts", monthly by default) and the self-service watch (one region, each extra region, the whole of France).
// Amounts come from plans.ts and billing-catalog.ts, the values the server checks before any checkout.
import {useState} from 'react';
import Link from 'next/link';
import {CHECKOUT_PRICES,PLAN_QUOTAS,TEAM_PRICING,type Quotas} from '../domain/plans';
import {ANNUAL_BADGE,ANNUAL_PRICES,TEAM_ANNUAL,WATCH_PRICES,WATCH_WEEKLY_LIMIT,WATCH_FRANCE_WEEKLY_LIMIT,WATCH_FRANCE_SUGGESTED_FROM,euros,type BillingInterval} from '../domain/billing-catalog';
const fmt=(n:number)=>new Intl.NumberFormat('fr-FR').format(n);
function QuotaList({q}:{q:Quotas}){
 return <ul className="plan-quotas">
  <li>{fmt(q.discovery)} recherches de prospects par mois</li>
  <li>{fmt(q.analysis)} analyses de prospects par mois</li>
  <li>{fmt(q.aiOffer)} analyses d’offre par IA par mois</li>
 </ul>;
}
export function PricingOffers({trialHref}:{trialHref:string}){
 const [i,setI]=useState<BillingInterval>('month');
 const per=i==='year'?'/ an':'/ mois';
 const price=(plan:'BETA'|'PRO')=>i==='month'?CHECKOUT_PRICES[plan].unitAmount:ANNUAL_PRICES[plan];
 const monthly=(cents:number)=>i==='year'?<span className="muted"> · soit {euros(Math.round(cents/12))} par mois</span>:null;
 const team=i==='month'?{base:TEAM_PRICING.baseAmount,extra:TEAM_PRICING.extraSeatAmount}:{base:TEAM_ANNUAL.baseAmount,extra:TEAM_ANNUAL.extraSeatAmount};
 return <>
  <div className="pricing-interval" role="radiogroup" aria-label="Facturation">
   <button type="button" role="radio" aria-checked={i==='month'} className={i==='month'?'button primary':'button'} onClick={()=>setI('month')}>Mensuel</button>
   <button type="button" role="radio" aria-checked={i==='year'} className={i==='year'?'button primary':'button'} onClick={()=>setI('year')}>Annuel <b className="pricing-badge">{ANNUAL_BADGE}</b></button>
  </div>
  <div className="pricing-cards pricing-cards-2">
   <article className="plan-card" aria-labelledby="tarif-solo">
    <header className="plan-head"><h3 id="tarif-solo">ProspectOS Solo</h3></header>
    <p className="plan-price"><b>{euros(price('BETA'))}</b> <span>{per}</span>{monthly(price('BETA'))}</p>
    <p className="plan-for">Pour une personne qui prospecte régulièrement : dirigeant, indépendant ou premier commercial.</p>
    <QuotaList q={PLAN_QUOTAS.BETA}/>
    <ul className="plan-points"><li>1 compte</li><li>{i==='month'?'Sans engagement, résiliable à tout moment':'Payé pour 12 mois, accès jusqu’à la fin de l’année'}</li></ul>
    <div className="plan-cta"><Link href={trialHref} className="button">Essayer gratuitement</Link></div>
   </article>
   <article className="plan-card plan-emphasis" aria-labelledby="tarif-pro">
    <header className="plan-head"><h3 id="tarif-pro">ProspectOS Pro</h3></header>
    <p className="plan-price"><b>{euros(price('PRO'))}</b> <span>{per}</span>{monthly(price('PRO'))}</p>
    <p className="plan-for">Pour une personne dont la prospection est une activité centrale : trois fois les volumes de Solo.</p>
    <QuotaList q={PLAN_QUOTAS.PRO}/>
    <ul className="plan-points"><li>1 compte</li><li>{i==='month'?'Sans engagement, résiliable à tout moment':'Payé pour 12 mois, accès jusqu’à la fin de l’année'}</li></ul>
    <div className="plan-cta"><Link href={trialHref} className="button primary">Essayer gratuitement</Link></div>
   </article>
  </div>
  <p className="pricing-team"><b>Vous prospectez à plusieurs ?</b> ProspectOS Équipe : {euros(team.base)} {per} pour {TEAM_PRICING.includedSeats} comptes, puis {euros(team.extra)} {per} par compte supplémentaire, jusqu’à {TEAM_PRICING.maxSeats} comptes — les volumes de Pro par compte, en commun.</p>
  <section className="pricing-team pricing-service" aria-labelledby="tarif-veille">
   <h3 id="tarif-veille">La veille entreprises, chaque lundi</h3>
   <p>Les entreprises de votre zone qui viennent de se créer, de transférer leur siège ou de reprendre un fonds, avec la raison de les appeler et la source officielle, livrées chaque lundi dans l’application, en PDF et en CSV.</p>
   <ul className="plan-points">
    <li><b>1 région : {euros(WATCH_PRICES.WATCH_REGION[i])}</b> {per}</li>
    <li>Région supplémentaire, choisie à la souscription : +{euros(WATCH_PRICES.WATCH_EXTRA[i])} {per}</li>
    <li><b>France entière : {euros(WATCH_PRICES.WATCH_FRANCE[i])}</b> {per} (moins cher dès {WATCH_FRANCE_SUGGESTED_FROM} régions)</li>
   </ul>
   <p className="muted">Au plus {WATCH_WEEKLY_LIMIT} entreprises par région et par semaine ({WATCH_FRANCE_WEEKLY_LIMIT} pour la France entière), triées par priorité, sans exclusivité. Aucun volume minimum n’est promis.</p>
   <p><Link href="/veille" className="button primary">Souscrire la veille</Link>{' '}<a href="/demande-veille">Demander un devis</a> <span className="muted">(formule au résultat ou exclusivité)</span></p>
  </section>
 </>;
}
