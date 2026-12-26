// Owner request (25 Dec. 2026): the refusal of prospecting is checked again, not only when a company is added. Every night,
// before the new notices, the register is read again for every company already on a customer's or a demo's list (records and
// delivered lists). A record expires after 30 days in the cache: without this, a refusal could stay unseen that long.
import type {SupabaseClient} from '@supabase/supabase-js';
import {readAllPages} from '../server/paged.ts';
import {registerFacts} from '../server/opposition.ts';
import {readCompanies,type Fetcher,type ReadPace,type Rpc} from './run.ts';

// Read less than 20 hours ago: already done tonight by an earlier pass.
export const LISTED_FRESH_MS=20*3600_000;
// At most this many per pass (≈ 100 s at 6 a second): the rest goes to the night's next passes, the oldest reading first.
export const LISTED_PER_PASS=600;

export async function listedToRefresh(db:SupabaseClient,now:Date,limit=LISTED_PER_PASS):Promise<string[]>{
 const records=(await readAllPages<{siren:string}>((from,to)=>db.from('prospects').select('siren').not('siren','is',null).is('registry_excluded_at',null).order('id').range(from,to),50_000)).rows;
 const delivered=(await readAllPages<{siren:string}>((from,to)=>db.from('dedicated_items').select('siren').order('id').range(from,to),50_000)).rows;
 const sirens=[...new Set([...records,...delivered].map(r=>r.siren))];
 const facts=await registerFacts(()=>db)(sirens);
 const age=(s:string)=>{const f=facts.get(s);return f?now.getTime()-Date.parse(f.fetched_at):Infinity};
 return sirens.filter(s=>!facts.get(s)?.reason&&age(s)>=LISTED_FRESH_MS).sort((a,b)=>age(b)===age(a)?0:age(b)>age(a)?1:-1).slice(0,limit);
}
export async function refreshListed(db:SupabaseClient,rpc:Rpc,fetchJson:Fetcher,pace:ReadPace):Promise<{listed:number;listedRead:number}>{
 const list=await listedToRefresh(db,new Date(pace.now()));const report={enriched:0,enrichFailed:0};
 if(list.length)await readCompanies(rpc,fetchJson,list,pace,report);
 return {listed:list.length,listedRead:report.enriched};
}
