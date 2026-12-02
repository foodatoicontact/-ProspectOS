import type {Metadata} from 'next';
import {cache} from 'react';
import {PublicSeoPage} from '../../src/components/PublicSeoPage';
import {ZoneCreationsBlock,creationsMetadata,franceSeoPage} from '../../src/components/CompanyCreations';
import type {ZoneCreations} from '../../src/domain/company-creations';
import {FRANCE_ZONE,readCreationFigures} from '../../src/server/creation-figures';

// France: every region and every department, with a zone picker. Prerendered at build time, regenerated at most once a
// day (ISR). The figures are those stored in our database (migration 061), never an external source. During the build
// only, a database that does not answer (or no figures stored yet) yields the page without numbers (picker and links to
// every zone) so a deployment never depends on it; at run time the error is thrown instead, which keeps the last good page.
export const revalidate=86400;

const load=cache(async()=>{
 let z:ZoneCreations|null=null;
 try{z=((await readCreationFigures(FRANCE_ZONE))?.data as ZoneCreations|undefined)??null}
 catch(e){if(process.env.NEXT_PHASE!=='phase-production-build')throw e}
 return {z,page:franceSeoPage(z,new Date().toISOString().slice(0,10))};
});

export async function generateMetadata():Promise<Metadata>{return creationsMetadata((await load()).page)}

export default async function Page(){
 const {z,page}=await load();
 return <PublicSeoPage page={page}><ZoneCreationsBlock z={z} page={page}/></PublicSeoPage>;
}
