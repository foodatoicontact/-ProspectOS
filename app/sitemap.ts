import type {MetadataRoute} from 'next';
import {SITE_URL,sitemapEntries} from '../src/domain/seo';
import {creationsSitemapEntries,type ZoneCreations} from '../src/domain/company-creations';
import {FRANCE_ZONE,readCreationFigures} from '../src/server/creation-figures';

// lastModified comes from each page's own `updated` date (real content edits), never from the build date.
// The company-creation pages change with their data: their date is that of the newest creation notice published for the
// zone, read from the figures stored in our database (migration 061, never an external source); if none are stored yet,
// the first day of the current month. Regenerated daily.
export const revalidate=86400;
export default async function sitemap():Promise<MetadataRoute.Sitemap>{
  // The "3 prospects de votre zone" offer page (static; dated by its own last edit).
  const offer={url:`${SITE_URL}/prospects-de-votre-zone`,lastModified:'2026-11-01',changeFrequency:'monthly' as const,priority:.8};
  // The veille dédiée quote form (26 nov. 2026).
  const quote={url:`${SITE_URL}/demande-veille`,lastModified:'2026-11-26',changeFrequency:'monthly' as const,priority:.6};
  // The help page of the installable app (26 nov. 2026).
  const install={url:`${SITE_URL}/installer-application`,lastModified:'2026-11-26',changeFrequency:'monthly' as const,priority:.4};
  const now=new Date();
  const recent=await readCreationFigures(FRANCE_ZONE).then(f=>(f?.data as ZoneCreations|undefined)?.recent??null).catch(()=>null);
  return [...sitemapEntries,offer,quote,install,...creationsSitemapEntries(SITE_URL,now,recent)].map(entry=>({...entry,lastModified:new Date(entry.lastModified)}));
}
