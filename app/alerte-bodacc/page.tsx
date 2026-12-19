import type {Metadata} from 'next';
import {PublicSeoPage} from '../../src/components/PublicSeoPage';
import {getSeoPage,seoPageMetadata} from '../../src/domain/seo';
import {CREATIONS_HUB,CREATIONS_REGIONS,regionCovered,watchPriceText,WATCH_EXAMPLE_HREF} from '../../src/domain/company-creations';
import {enrichDepartments} from '../../src/collect/config';

const page=getSeoPage('alerte-bodacc');
export const metadata:Metadata=seoPageMetadata(page);
// Owner decision (19 Dec. 2026, SEO PR 1): the regions are split by what is read each night (never a copied list); the
// price shows only next to a covered region, the others offer « Être prévenu ».
export default function Page(){
 const read=enrichDepartments(process.env);
 const covered=CREATIONS_REGIONS.filter(r=>regionCovered(r,read));
 const soon=CREATIONS_REGIONS.filter(r=>!regionCovered(r,read));
 const first=(r:typeof CREATIONS_REGIONS[number])=>`/demande-veille?departement=${encodeURIComponent(r.departments[0].code)}`;
 return <PublicSeoPage page={page}>
  <section aria-labelledby="alerte-regions" style={{display:'grid',gap:12,maxWidth:720,margin:'0 auto'}}>
   <h2 id="alerte-regions">Régions</h2>
   {covered.length>0&&<ul style={{display:'grid',gap:10,padding:0,listStyle:'none',margin:0}}>
    {covered.map(r=><li key={r.slug}><a href={`/${CREATIONS_HUB}/${r.slug}`}>{r.name}</a> · <strong>{watchPriceText(r.name)}</strong>{' '}
     <a className="primary" href={first(r)}>Recevoir une démo de ma zone</a></li>)}
   </ul>}
   {soon.length>0&&<><p>Régions pas encore couvertes :</p>
    <ul style={{display:'grid',gap:10,padding:0,listStyle:'none',margin:0}}>
     {soon.map(r=><li key={r.slug}>{r.name} · Région pas encore couverte <a href={first(r)}>Être prévenu</a></li>)}
    </ul></>}
   <p><a href={WATCH_EXAMPLE_HREF}>Voir un exemple</a></p>
  </section>
 </PublicSeoPage>;
}
