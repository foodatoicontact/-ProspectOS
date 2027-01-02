import type {Metadata} from 'next';
import {notFound} from 'next/navigation';
import {cache} from 'react';
import {PublicSeoPage} from '../../../src/components/PublicSeoPage';
import {DepartmentCreationsBlock,DepartmentMapFirst,ZoneCreationsBlock,creationsMetadata,departmentSeoPage,regionSeoPage} from '../../../src/components/CompanyCreations';
import {zoneBySlug,type DepartmentCreations,type ZoneCreations} from '../../../src/domain/company-creations';
import {readCreationFigures} from '../../../src/server/creation-figures';

// One page per French department and per region of several departments. Rendered on the first visit, then served from
// the cache and regenerated at most once a day (ISR). Nothing is fetched at build time: a register outage can never fail
// a deployment. If the register does not answer during a regeneration, the error keeps the last good page online; on a
// first visit it is a plain error, never a page of zeros. A slug outside the closed list is a 404.
export const revalidate=86400;
export const dynamicParams=true;
export async function generateStaticParams(){return []}

type Props={params:Promise<{zone:string}>};
// One database read per render: the metadata and the page share it. The figures are those stored in
// public.creation_figures (migration 061), computed once a day by /api/cron/creations: no external source is read here,
// neither at build nor at render. A zone with no stored figures yet is answered 503 by proxy.ts before this page renders.
const load=cache(async(slug:string)=>{
 const zone=zoneBySlug(slug);
 if(!zone)notFound();
 const stored=await readCreationFigures(slug);
 if(!stored)throw Error('CREATIONS_NOT_COMPUTED');
 if(zone.kind==='department'){const data=stored.data as DepartmentCreations;return {kind:zone.kind,data,page:departmentSeoPage(data)} as const}
 const data=stored.data as ZoneCreations;
 return {kind:zone.kind,data,region:zone.region,page:regionSeoPage(data,zone.region)} as const;
});

export async function generateMetadata({params}:Props):Promise<Metadata>{
 const {page}=await load((await params).zone);
 return creationsMetadata(page);
}

export default async function Page({params}:Props){
 const z=await load((await params).zone);
 return <PublicSeoPage page={z.page} first={z.kind==='department'&&<DepartmentMapFirst department={z.data.department}/>}>{z.kind==='department'?<DepartmentCreationsBlock d={z.data} page={z.page}/>:<ZoneCreationsBlock z={z.data} page={z.page} region={z.region}/>}</PublicSeoPage>;
}
