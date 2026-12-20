import type {Metadata} from 'next';
import {PublicSeoPage} from '../../src/components/PublicSeoPage';
import {getSeoPage,seoPageMetadata} from '../../src/domain/seo';
import {CREATIONS_HUB,CREATIONS_REGIONS,regionSaleState,watchPriceText,WATCH_EXAMPLE_HREF} from '../../src/domain/company-creations';
import {enrichDepartments} from '../../src/collect/config';

const page=getSeoPage('alerte-bodacc');
export const metadata:Metadata=seoPageMetadata(page);
// Owner decision (19 Dec. 2026, SEO PR 1, 2nd pass): three states — on sale (explicit list, price + demo), opening (read
// each night, not on sale yet: demo, no price), not covered yet (« Être prévenu »).
export default function Page(){
 const read=enrichDepartments(process.env);
 const by=(state:string)=>CREATIONS_REGIONS.filter(r=>regionSaleState(r,read)===state);
 const open=by('OPEN'),opening=by('OPENING'),soon=by('SOON');
 const first=(r:typeof CREATIONS_REGIONS[number])=>`/demande-veille?departement=${encodeURIComponent(r.departments[0].code)}`;
 const list={display:'grid',gap:10,padding:0,listStyle:'none',margin:0} as const;
 return <PublicSeoPage page={page}>
  <section aria-labelledby="alerte-regions" style={{display:'grid',gap:12,maxWidth:720,margin:'0 auto'}}>
   <h2 id="alerte-regions">Régions</h2>
   {open.length>0&&<ul style={list}>
    {open.map(r=><li key={r.slug}><a href={`/${CREATIONS_HUB}/${r.slug}`}>{r.name}</a> · <strong>{watchPriceText(r.name)}</strong>{' '}
     <a className="pos-pbtn pos-pbtn--primary" href={first(r)}>Recevoir une démo de ma zone</a></li>)}
   </ul>}
   {opening.length>0&&<div data-state="opening"><p>Ouverture en cours :</p>
    <ul style={list}>{opening.map(r=><li key={r.slug}><a href={`/${CREATIONS_HUB}/${r.slug}`}>{r.name}</a> · Ouverture en cours{' '}
     <a href={first(r)}>Recevoir une démo de ma zone</a></li>)}</ul></div>}
   {soon.length>0&&<div data-state="soon"><p>Régions pas encore couvertes :</p>
    <ul style={list}>{soon.map(r=><li key={r.slug}>{r.name} · Région pas encore couverte <a href={first(r)}>Être prévenu</a></li>)}</ul></div>}
   <p><a href={WATCH_EXAMPLE_HREF}>Voir un exemple</a></p>
  </section>
 </PublicSeoPage>;
}
