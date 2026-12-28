'use client';
import {useAppWatch} from '../ui/v2/watch/state';
import type {Locale} from '../i18n';
// Owner decision (20 Dec. 2026): inside the app (signed in), the watch comes first, before the software plans: the trial is
// the watch's trial. Its button asks for a demo and a quote until the online watch is live; it never starts a payment.
// The public pages are unchanged here (they move with the public-texts change).
// Owner request (28 Dec. 2026): where the watch is sold online, the button leads to /veille; and someone who already has it finds the way
// to it here, never its price again.
const WATCH={fr:{title:'La veille',price:'179 € par mois par région',points:['Chaque lundi, les entreprises à appeler dans votre zone','La raison d’appeler et la source officielle','Sans engagement'],cta:'Recevoir une démo et un devis',online:'Voir la veille',
  mine:'Votre veille',active:'Votre liste arrive chaque lundi. Vos listes et vos factures sont dans « Votre veille ».',open:'Ouvrir « Votre veille »'},
 en:{title:'The watch',price:'€179 per month per region',points:['Every Monday, the companies to call in your area','The reason to call and the official source','No commitment'],cta:'Get a demo and a quote',online:'See the watch',
  mine:'Your watch',active:'Your list arrives every Monday. Your lists and invoices are in “Your watch”.',open:'Open “Your watch”'}} as const;
export function WatchCard({locale}:{locale:Locale}){
 const w=WATCH[locale==='en'?'en':'fr'],watch=useAppWatch();
 const mine=watch==='mine';// null: not known yet, so neither a price nor a button that may be wrong
 return <article className="plan-card plan-emphasis" aria-labelledby="plan-watch-title" data-testid="plan-watch" aria-busy={!watch}>
  <header className="plan-head"><h3 id="plan-watch-title">{mine?w.mine:w.title}</h3></header>
  {mine?<p>{w.active}</p>:<>{watch&&<p className="plan-price"><b>{w.price}</b></p>}
  <ul className="plan-points">{w.points.map(x=><li key={x}>{x}</li>)}</ul></>}
  {watch&&<div className="plan-cta"><a className="button primary" href={mine||watch==='online'?'/veille':'/demande-veille'}>{mine?w.open:watch==='online'?w.online:w.cta}</a></div>}
 </article>;
}
