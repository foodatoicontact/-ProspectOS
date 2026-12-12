// The nightly pass of migration 079: the moves a watched project's notice cites and that were never looked up, the most
// recent first. One BODACC request per SIREN (several moves of one SIREN share it), paced, bounded in number and in time;
// each answer is stored once (save_transfer_origins, insert only) and never asked again. A history that does not answer
// leaves the move for the next pass (nothing stored). Only counts are reported — never a name, a SIREN or a place.
import type {SupabaseClient} from '@supabase/supabase-js';
import {lookupOrigins,LookupUnavailable,type Origin} from './lookup.ts';

export const PASS_LIMIT=60,PASS_DAYS=45,PASS_DEADLINE_MS=45000,REQUESTS_PER_SECOND=2;
type Todo={public_event_id:number;source_id:string;siren:string;published_on:string;commune:string|null;postal_code:string|null;department:string|null};
export type OriginReport={todo:number;found:number;not_found:number;unavailable:number;sirens:number;stopped_early:boolean};
export type OriginDeps={fetch?:typeof fetch;clock?:()=>number;wait?:(ms:number)=>Promise<void>;limit?:number};

export async function lookupPendingOrigins(db:SupabaseClient,deps:OriginDeps={}):Promise<OriginReport>{
 const clock=deps.clock??Date.now,wait=deps.wait??(ms=>new Promise(r=>setTimeout(r,ms))),start=clock();
 const {data,error}=await db.rpc('transfer_origins_todo',{p_limit:deps.limit??PASS_LIMIT,p_days:PASS_DAYS});
 if(error)throw Error('DATABASE_REQUEST_FAILED');
 const todo=(data??[]) as Todo[];
 const report:OriginReport={todo:todo.length,found:0,not_found:0,unavailable:0,sirens:0,stopped_early:false};
 // One BODACC request per SIREN: the history is read once, up to its most recent move; each move is answered from the
 // notices published before it (lookupOrigins).
 const bySiren=new Map<string,Todo[]>();
 for(const t of todo)bySiren.set(t.siren,[...(bySiren.get(t.siren)??[]),t]);
 const rows:Record<string,unknown>[]=[];let next=start;
 for(const [siren,moves] of bySiren){
  if(clock()-start>PASS_DEADLINE_MS){report.stopped_early=true;break}
  const now=clock();if(now<next)await wait(next-now);next=Math.max(clock(),next)+Math.ceil(1000/REQUESTS_PER_SECOND);
  report.sirens++;
  let found:Origin[];
  try{found=await lookupOrigins(siren,moves,deps.fetch??fetch)}
  catch(e){if(e instanceof LookupUnavailable){report.unavailable+=moves.length;continue}throw e}
  moves.forEach((m,i)=>{const o=found[i]!;rows.push({source_id:m.source_id,...o});if(o.status==='FOUND')report.found++;else report.not_found++});
 }
 if(rows.length){const {error:e}=await db.rpc('save_transfer_origins',{p_rows:rows});if(e)throw Error('DATABASE_REQUEST_FAILED')}
 return report;
}
