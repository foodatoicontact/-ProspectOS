// Pages « Créations d'entreprises » : the figures stored in public.creation_figures (migration 061), read with the public
// key — the table is readable by anyone and holds aggregates only. The pages, the proxy and the sitemap read nothing else:
// no register, no external source, at build or at render (plan BODACC step 3, owner decision 30 nov. 2026).
import {createClient} from '@supabase/supabase-js';
import type {DepartmentCreations,ZoneCreations} from '../domain/company-creations.ts';

export const FRANCE_ZONE='france';
export type StoredFigures={zone:string;kind:'department'|'region'|'france';month:string;computed_at:string;data:DepartmentCreations|ZoneCreations};
const client=()=>{
 const url=process.env.NEXT_PUBLIC_SUPABASE_URL,key=process.env.NEXT_PUBLIC_SUPABASE_PUBLISHABLE_KEY;
 if(!url||!key)throw Error('CONFIGURATION_REQUIRED');
 return createClient(url,key,{auth:{persistSession:false,autoRefreshToken:false}});
};

// The stored figures of a zone, or null if none were ever computed. Throws if the database does not answer.
export async function readCreationFigures(zone:string):Promise<StoredFigures|null>{
 const {data,error}=await client().from('creation_figures').select('zone,kind,month,computed_at,data').eq('zone',zone).maybeSingle();
 if(error)throw Error('DATABASE_REQUEST_FAILED');
 return (data as StoredFigures|null)??null;
}
