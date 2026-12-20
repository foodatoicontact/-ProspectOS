import Link from 'next/link';
import {PLAN_QUOTAS} from '../domain/plans';
import {PricingOffers} from './PricingOffers';
import {CONTACT_MAILTO} from '../domain/contact';
import {VAT_PRICE_NOTE} from '../domain/legal';

// The offers block of /tarifs (server component, static HTML). Every amount and quota is read from plans.ts — the
// values the server checks before any checkout and the database enforces.
// Every call to action leads to the FREE TRIAL (account creation, no card): a visitor never reaches a payment page
// from here. A plan is chosen later, from the account, once the trial has shown what ProspectOS does.
export const TRIAL_SIGNUP_HREF='/#inscription';
const fmt=(n:number)=>new Intl.NumberFormat('fr-FR').format(n);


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
  {/* Owner decision (13-14 Dec. 2026): Monthly / Annual toggle ("2 mois offerts", monthly by default) and the
      self-service watch with its prices; « Demander un devis » stays for the results-based formula and exclusivity. */}
  <PricingOffers trialHref={TRIAL_SIGNUP_HREF}/>
  {/* Owner decision (14 nov. 2026): the dedicated watch is a service prepared for one customer, quoted case by case. */}
  <p className="pricing-team muted">Vous préférez qu’on prépare la liste pour vous, avec exclusivité ou une rémunération au résultat ? Veille dédiée, sur devis. <a href="/demande-veille">Demander un devis</a></p>
  <p className="pricing-note muted">Prix par mois, ou par an payables d’avance — {VAT_PRICE_NOTE}. Les volumes sont remis à zéro chaque mois, même en annuel. Vous choisissez votre offre depuis votre compte, quand vous le souhaitez ; l’accès payant n’est ouvert qu’après confirmation du paiement. Une question ? <a href={CONTACT_MAILTO}>Écrivez-nous</a>.</p>
 </section>;
}
