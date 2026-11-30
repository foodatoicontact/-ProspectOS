import type {Metadata} from 'next';
import {notFound} from 'next/navigation';
import {cache} from 'react';
import {PublicSeoPage} from '../../../src/components/PublicSeoPage';
import {DepartmentCreationsBlock,ZoneCreationsBlock,creationsMetadata,departmentSeoPage,regionSeoPage} from '../../../src/components/CompanyCreations';
import {zoneBySlug} from '../../../src/domain/company-creations';
import {cachedZoneCreations} from '../../../src/server/creations-cache';

// One page per French department and per region of several departments. Rendered on the first visit, then served from
// the cache and regenerated at most once a day (ISR). Nothing is fetched at build time: a register outage can never fail
// a deployment. If the register does not answer during a regeneration, the error keeps the last good page online; on a
// first visit it is a plain error, never a page of zeros. A slug outside the closed list is a 404.
export const revalidate=86400;
export const dynamicParams=true;
export async function generateStaticParams(){return []}

type Props={params:Promise<{zone:string}>};
// One register read per render: the metadata and the page share it.
// The figures come from the data cache (src/server/creations-cache.ts): kept across deployments, refreshed at most once a
// day. A zone never read while the register is down is answered 503 by proxy.ts before this page renders.
const load=cache(async(slug:string)=>{
 const zone=zoneBySlug(slug);
 if(!zone)notFound();
 const z=await cachedZoneCreations(slug);
 if(!z)notFound();
 if(z.kind==='department')return {kind:z.kind,data:z.data,page:departmentSeoPage(z.data)} as const;
 if(zone.kind!=='region')notFound();
 return {kind:z.kind,data:z.data,region:zone.region,page:regionSeoPage(z.data,zone.region)} as const;
});

export async function generateMetadata({params}:Props):Promise<Metadata>{
 const {page}=await load((await params).zone);
 return creationsMetadata(page);
}

export default async function Page({params}:Props){
 const z=await load((await params).zone);
 return <PublicSeoPage page={z.page}>{z.kind==='department'?<DepartmentCreationsBlock d={z.data} page={z.page}/>:<ZoneCreationsBlock z={z.data} page={z.page} region={z.region}/>}</PublicSeoPage>;
}
