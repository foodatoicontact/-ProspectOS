import type {Metadata} from 'next';
import {PublicSeoPage} from '../../src/components/PublicSeoPage';
import {getSeoPage,seoPageMetadata,productCapture} from '../../src/domain/seo';

const page=getSeoPage('veille-entreprises');
export const metadata:Metadata=seoPageMetadata(page);
// Owner decision (19 Dec. 2026): a real, blurred capture of the Today screen, right after the hero.
export default function Page(){return <PublicSeoPage page={page}>
 <figure id="exemple" className="pos-public__figure">
  <picture>
   <source media="(max-width: 640px)" srcSet="/prospectos-veille-entreprises-capture-portrait.png"/>
   <img src="/prospectos-veille-entreprises-capture.png" alt={productCapture.alt} width={productCapture.width} height={productCapture.height}
    loading="lazy" decoding="async"/>
  </picture>
  <figcaption>Écran « Aujourd’hui » d’une démo réelle : noms d’entreprises, communes et dates floutés.</figcaption>
 </figure>
</PublicSeoPage>}
