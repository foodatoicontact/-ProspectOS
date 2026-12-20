import type {Metadata} from 'next';
import {PublicSeoPage} from '../../src/components/PublicSeoPage';
import {RegionSaleList} from '../../src/components/CompanyCreations';
import {getSeoPage,seoPageMetadata} from '../../src/domain/seo';
import {enrichDepartments} from '../../src/collect/config';

const page=getSeoPage('alerte-bodacc');
export const metadata:Metadata=seoPageMetadata(page);
// Owner decision (19 Dec. 2026, SEO PR 1): three states — on sale (explicit list, price + demo), opening (read each night,
// not on sale yet: demo, no price), not covered yet (« Être prévenu »).
// Owner decision (20 Dec. 2026): same component and same region texts as the department pages (RegionSaleOffer).
export default function Page(){
 return <PublicSeoPage page={page}>
  <section aria-labelledby="alerte-regions" style={{display:'grid',gap:12,maxWidth:720,margin:'0 auto'}}>
   <h2 id="alerte-regions">Régions</h2>
   <RegionSaleList read={enrichDepartments(process.env)}/>
  </section>
 </PublicSeoPage>;
}
