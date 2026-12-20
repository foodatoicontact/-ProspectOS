'use client';
import {type Locale,translate,type TKey} from '../i18n';
import {OFFERS,type Offer} from '../domain/offers';
import type {CheckoutPlan} from '../domain/plans';
import {CONTACT_MAILTO} from '../domain/contact';
// The one pricing component (demo, landing and account). Display only: every amount and quota comes from
// src/domain/offers.ts, and a click only ever hands back the offer NAME ('BETA' | 'PRO' | 'TEAM') to the caller —
// never a price, an amount or a provider identifier.
//  - context 'public' (visitor, demo): no account yet, so nothing is "available" or not; the caller only
//    records the intent and sends the visitor to account creation.
//  - context 'account' (signed in): a plan is clickable only if the server's billing_offers says so.
// Only the self-service offers get a card (Solo, Pro, then Équipe); a specific setup is a contact line, not a card.
export type PlanAvailability={BETA:boolean;PRO:boolean;TEAM?:boolean}|null;

export function formatOfferPrice(amount:number,locale:Locale):string{
 return new Intl.NumberFormat(locale==='fr'?'fr-FR':'en-GB',{style:'currency',currency:'EUR',maximumFractionDigits:0}).format(amount);
}

export const offerNameKey=(id:Offer['id']):TKey=>id==='BETA'?'billing.betaName':id==='PRO'?'billing.proName':id==='TEAM'?'billing.teamName':'billing.enterpriseName';
const CHOOSE:Record<CheckoutPlan,TKey>={BETA:'offers.chooseBeta',PRO:'offers.choosePro',TEAM:'offers.chooseTeam'};

const POINTS:Record<Offer['id'],TKey[]>={
 BETA:['offers.betaPoint1','offers.betaPoint2','offers.betaPoint3'],
 PRO:['offers.proPoint1','offers.proPoint2','offers.proPoint3'],
 TEAM:['offers.teamPoint1','offers.teamPoint2','offers.teamPoint3'],
 ENTERPRISE:['offers.enterprisePoint1','offers.enterprisePoint2'],
};

// Owner decision (20 Dec. 2026): inside the app (signed in), the watch comes first, before the software plans: the trial is
// the watch's trial. Its button asks for a demo and a quote until the online watch is live; it never starts a payment.
// The public pages are unchanged here (they move with the public-texts change).
const WATCH={fr:{title:'La veille',price:'179 € par mois par région',points:['Chaque lundi, les entreprises à appeler dans votre zone','La raison d’appeler et la source officielle','Sans engagement'],cta:'Recevoir une démo et un devis'},
 en:{title:'The watch',price:'€179 per month per region',points:['Every Monday, the companies to call in your area','The reason to call and the official source','No commitment'],cta:'Get a demo and a quote'}} as const;
export function PricingPlans({locale,context,availability,busy,selected,onChoose,layout='grid'}:{locale:Locale;context:'public'|'account';availability:PlanAvailability;busy:boolean;selected?:CheckoutPlan|null;onChoose:(plan:CheckoutPlan)=>void;layout?:'grid'|'stack'}){
 const tr=(k:TKey)=>translate(locale,k);
 const n=(v:number)=>new Intl.NumberFormat(locale==='fr'?'fr-FR':'en-GB').format(v);
 const noneAvailable=context==='account'&&!(availability?.BETA||availability?.PRO||availability?.TEAM);
 return <div className={`pricing pricing-${layout}`}>
  <div className="pricing-cards">
   {context==='account'&&(()=>{const w=WATCH[locale==='en'?'en':'fr'];return <article key="WATCH" className="plan-card plan-emphasis" aria-labelledby="plan-watch-title" data-testid="plan-watch">
    <header className="plan-head"><h3 id="plan-watch-title">{w.title}</h3></header>
    <p className="plan-price"><b>{w.price}</b></p>
    <ul className="plan-points">{w.points.map(x=><li key={x}>{x}</li>)}</ul>
    <div className="plan-cta"><a className="button primary" href="/demande-veille">{w.cta}</a></div>
   </article>})()}
   {OFFERS.filter(offer=>offer.checkoutPlan!==null).map(offer=>{
    const titleId=`plan-${offer.id.toLowerCase()}-title`;
    const plan=offer.checkoutPlan;
    const available=plan?(context==='public'||availability?.[plan]===true):false;
    const isSelected=!!plan&&selected===plan;
    return <article key={offer.id} className={`plan-card${offer.emphasis?' plan-emphasis':''}${isSelected?' plan-selected':''}`} aria-labelledby={titleId}>
     <header className="plan-head">
      <h3 id={titleId}>{tr(offerNameKey(offer.id))}</h3>
      {isSelected&&<span className="plan-badge plan-badge-selected">✓ {tr('offers.chosen')}</span>}
     </header>
     <p className="plan-price">{offer.priceEurExclVatPerMonth===null
      ?<b>{tr('offers.onQuote')}</b>
      :<><b>{formatOfferPrice(offer.priceEurExclVatPerMonth,locale)}</b> <span>{tr('offers.perMonth')}</span>{offer.team&&<> <span>{tr('offers.teamPrice').replace('{n}',String(offer.team.includedSeats))}</span></>}</>}</p>
     {offer.team&&<p className="plan-extra">{tr('offers.teamExtra').replace('{amount}',formatOfferPrice(offer.team.extraSeatEur,locale)).replace('{max}',String(offer.team.maxSeats))}</p>}
     {offer.team&&offer.quotas&&<p className="plan-quotas-head muted">{tr('offers.quotaPerSeat')}</p>}
     {offer.quotas&&<ul className="plan-quotas">
      <li>{tr('offers.quotaDiscovery').replace('{n}',n(offer.quotas.discovery))}</li>
      <li>{tr('offers.quotaAnalysis').replace('{n}',n(offer.quotas.analysis))}</li>
      <li>{tr('offers.quotaAiOffer').replace('{n}',n(offer.quotas.aiOffer))}</li>
     </ul>}
     <ul className="plan-points">{POINTS[offer.id].map(k=><li key={k}>{tr(k)}</li>)}</ul>
     <div className="plan-cta">
      {plan
       ?<button type="button" className={offer.emphasis?'primary':''} disabled={busy||!available} aria-pressed={context==='public'?isSelected:undefined}
         onClick={()=>onChoose(plan)}>{available?tr(CHOOSE[plan]):tr('offers.unavailable')}</button>
       :null}
      {offer.team&&available&&<p className="plan-seats-note muted">{tr('offers.teamSeatsNote')}</p>}
     </div>
    </article>})}
  </div>
  <p className="pricing-contact muted">{tr('offers.enterpriseNote')} <a href={CONTACT_MAILTO} aria-label={tr('offers.contactAria')}>{tr('offers.contact')}</a></p>
  <p className="pricing-note">{context==='public'?tr('offers.publicNote'):noneAvailable?tr('offers.unavailableNote'):tr('billing.terms')} {tr('offers.quotaNote')}</p>
 </div>;
}
