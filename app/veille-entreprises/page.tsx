import type {Metadata} from 'next';
import Link from 'next/link';
import {PublicSeoPage} from '../../src/components/PublicSeoPage';
import {getSeoPage,seoPageMetadata} from '../../src/domain/seo';
import {WATCH_PRICES,euros} from '../../src/domain/billing-catalog';
import {VAT_PRICE_NOTE} from '../../src/domain/legal';

const page=getSeoPage('veille-entreprises');
export const metadata:Metadata=seoPageMetadata(page);
// Owner decision (12-14 Dec. 2026): the watch can be subscribed online, without a quote; « Demander un devis » stays for
// the results-based formula and exclusivity. The full rewrite of this page is PR 3.
export default function Page(){return <PublicSeoPage page={page}>
 <section id="souscrire" className="pricing-team pricing-service" aria-labelledby="souscrire-veille">
  <h2 id="souscrire-veille">Souscrire la veille en ligne</h2>
  <p>1 région : <b>{euros(WATCH_PRICES.WATCH_REGION.month)} / mois</b>, +{euros(WATCH_PRICES.WATCH_EXTRA.month)} / mois par région supplémentaire, France entière : <b>{euros(WATCH_PRICES.WATCH_FRANCE.month)} / mois</b>. En annuel, 2 mois offerts. {VAT_PRICE_NOTE}. Sans exclusivité ; aucun volume minimum promis.</p>
  <p><Link href="/veille" className="button primary">Souscrire la veille</Link>{' '}<a href="/demande-veille">Demander un devis</a> <span className="muted">(formule au résultat ou exclusivité)</span></p>
 </section>
</PublicSeoPage>}
