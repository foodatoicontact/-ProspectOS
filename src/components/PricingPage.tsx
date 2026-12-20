import Link from 'next/link';
import {CHECKOUT_PRICES,PLAN_QUOTAS,TEAM_PRICING,type Quotas} from '../domain/plans';
import {CONTACT_MAILTO} from '../domain/contact';
import {VAT_PRICE_NOTE} from '../domain/legal';

// The offers block of /tarifs (server component, static HTML). Every amount and quota is read from plans.ts — the
// values the server checks before any checkout and the database enforces.
// Every call to action leads to the FREE TRIAL (account creation, no card): a visitor never reaches a payment page
// from here. A plan is chosen later, from the account, once the trial has shown what ProspectOS does.
export const TRIAL_SIGNUP_HREF='/#inscription';
const fmt=(n:number)=>new Intl.NumberFormat('fr-FR').format(n);
const eur=(cents:number)=>`${cents/100} €`;

function QuotaList({q,period}:{q:Quotas;period:string}){
 return <ul className="plan-quotas">
  <li>{fmt(q.discovery)} recherches de prospects {period}</li>
  <li>{fmt(q.analysis)} analyses de prospects {period}</li>
  <li>{fmt(q.aiOffer)} analyses d’offre par IA {period}</li>
 </ul>;
}

export function PricingPage(){
 const t=PLAN_QUOTAS.TRIAL;
 return <section className="pricing-page" aria-labelledby="pricing-page-title">
  <h2 id="pricing-page-title" className="sr-only">Offres et prix</h2>
  <div className="pricing-trial">
   <div>
    <p className="pricing-trial-title"><b>Essai gratuit de 7 jours, sans carte bancaire</b></p>
    <p className="muted">{fmt(t.discovery)} recherches de prospects, {fmt(t.analysis)} analyses de prospects et {fmt(t.aiOffer)} analyses d’offre par IA pour tester sur vos vrais marchés. Aucun abonnement n’est souscrit automatiquement à la fin de l’essai.</p>
   </div>
   {/* Owner decision (20 Dec. 2026): the demo is the main button; the trial is a secondary link. */}
   <div><Link href="/demande-veille" className="primary large">Recevoir une démo de ma zone</Link>
   <p><Link href={TRIAL_SIGNUP_HREF}>Essai gratuit 7 jours</Link></p></div>
  </div>
  <div className="pricing-cards pricing-cards-2">
   <article className="plan-card" aria-labelledby="tarif-solo">
    <header className="plan-head"><h3 id="tarif-solo">ProspectOS Solo</h3></header>
    <p className="plan-price"><b>{eur(CHECKOUT_PRICES.BETA.unitAmount)}</b> <span>/ mois</span></p>
    <p className="plan-for">Pour une personne qui prospecte régulièrement : dirigeant, indépendant ou premier commercial.</p>
    <QuotaList q={PLAN_QUOTAS.BETA} period="par mois"/>
    <ul className="plan-points"><li>1 compte</li><li>Sans engagement, résiliable à tout moment</li></ul>
    <div className="plan-cta"><Link href={TRIAL_SIGNUP_HREF} className="button">Essayer gratuitement</Link></div>
   </article>
   <article className="plan-card plan-emphasis" aria-labelledby="tarif-pro">
    <header className="plan-head"><h3 id="tarif-pro">ProspectOS Pro</h3></header>
    <p className="plan-price"><b>{eur(CHECKOUT_PRICES.PRO.unitAmount)}</b> <span>/ mois</span></p>
    <p className="plan-for">Pour une personne dont la prospection est une activité centrale : trois fois les volumes de Solo.</p>
    <QuotaList q={PLAN_QUOTAS.PRO} period="par mois"/>
    <ul className="plan-points"><li>1 compte</li><li>Sans engagement, résiliable à tout moment</li></ul>
    <div className="plan-cta"><Link href={TRIAL_SIGNUP_HREF} className="button primary">Essayer gratuitement</Link></div>
   </article>
  </div>
  <p className="pricing-team"><b>Vous prospectez à plusieurs ?</b> ProspectOS Équipe : {eur(TEAM_PRICING.baseAmount)} par mois pour {TEAM_PRICING.includedSeats} comptes, puis {eur(TEAM_PRICING.extraSeatAmount)} par compte supplémentaire, jusqu’à {TEAM_PRICING.maxSeats} comptes — les volumes de Pro par compte, en commun.</p>
  {/* Owner decision (14 nov. 2026): the dedicated watch is a service prepared for one customer, quoted case by case — said
      here so that the self-service plans above and a quoted service never look like two prices for the same thing. */}
  <p className="pricing-team pricing-service"><b>Vous préférez qu’on prépare la liste pour vous ?</b> Veille dédiée, sur devis : ProspectOS constitue pour votre cible et vos zones une liste d’entreprises à partir du registre, du BODACC et du BOAMP, la met à jour à la fréquence convenue et vous la livre en PDF et en CSV. Les offres ci-dessus sont en libre-service : vous lancez vos recherches vous-même. La veille dédiée est un service préparé pour vous. <a href="/demande-veille">Demander un devis</a></p>
  <p className="pricing-note muted">Prix par mois — {VAT_PRICE_NOTE}. Vous choisissez votre offre depuis votre compte, quand vous le souhaitez ; l’accès payant n’est ouvert qu’après confirmation du paiement. Une question ? <a href={CONTACT_MAILTO}>Écrivez-nous</a>.</p>
 </section>;
}
