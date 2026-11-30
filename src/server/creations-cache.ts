// Pages « Créations d'entreprises » (owner decision, 30 nov. 2026): the figures of a zone are kept in Next.js' data cache
// (unstable_cache), which persists across requests AND deployments: a deployment no longer empties them, and while the
// register does not answer the last good figures keep being served. A zone that has never been read successfully throws,
// and proxy.ts then answers 503 with Retry-After instead of a 500 page.
// Temporary: step 3 of the BODACC plan replaces this with figures stored in our own database.
import {unstable_cache} from 'next/cache';
import {fetchDepartmentCreations,fetchFranceCreations,fetchRegionCreations,zoneBySlug,type DepartmentCreations,type ZoneCreations} from '../domain/company-creations.ts';

const DAY=86400;
export type CachedZone={kind:'department';data:DepartmentCreations}|{kind:'region';data:ZoneCreations};

// One entry per zone slug; refreshed at most once a day; never stores an error.
export async function cachedZoneCreations(slug:string):Promise<CachedZone|null>{
 const zone=zoneBySlug(slug);
 if(!zone)return null;
 return unstable_cache(async():Promise<CachedZone>=>zone.kind==='department'
  ?{kind:'department',data:await fetchDepartmentCreations(zone.department)}
  :{kind:'region',data:await fetchRegionCreations(zone.region)},['creations-zone-v1',slug],{revalidate:DAY,tags:['creations']})();
}

export const cachedFranceCreations=unstable_cache(()=>fetchFranceCreations(),['creations-france-v1'],{revalidate:DAY,tags:['creations']});
