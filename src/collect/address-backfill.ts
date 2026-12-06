// The address fingerprints of the last 35 days (migration 073, owner decision of 6 Dec. 2026): the creations and the head-
// office moves stored before 073 have no fingerprint, so « domiciliation probable » could not be counted on them. The BODACC
// days of that window are read again — a few per night, after the sales history, in the same runs (app/api/cron/sales-
// backfill) — with the same rules as the nightly collection: a stored notice only gains its fingerprint (ingest_public_events
// never changes anything else of a stored row), a missing one is stored. A (day, family) is marked read once done.
import {exportUrl,parseBodacc} from './bodacc.ts';
import {parisDate,addDays} from '../dedicated/model.ts';
import type {Fetcher} from './run.ts';
type Rpc=(name:string,args:Record<string,unknown>)=>Promise<unknown>;
export const ADDRESS_HISTORY_DAYS=35;
export const ADDRESS_FAMILIES=['creation','modification'] as const;
export type AddressBackfillReport={days:{day:string;family:string;fetched:number;inserted:number;error?:string}[]};
export function addressWindow(at:Date):{since:string;until:string}{
 const today=parisDate(at);
 return {since:addDays(today,-ADDRESS_HISTORY_DAYS),until:addDays(today,-3)};
}
export async function runAddressBackfill(rpc:Rpc,fetchJson:Fetcher,c:{at:Date;limit:number;deadline:number;now:()=>number}):Promise<AddressBackfillReport>{
 const report:AddressBackfillReport={days:[]};
 const w=addressWindow(c.at);
 const todo=await rpc('address_days_to_backfill',{p_since:w.since,p_until:w.until,p_limit:c.limit}) as {day:string;family:string}[]|null;
 for(const t of Array.isArray(todo)?todo:[]){
  if(c.now()>c.deadline-8000)break;
  const family=ADDRESS_FAMILIES.find(f=>f===t.family);if(!family)continue;
  try{
   const rows=await fetchJson(exportUrl(t.day,family),20000);
   if(!Array.isArray(rows))throw Error('UNEXPECTED_BODY');
   const {events,supersessions,skippedPersons}=parseBodacc(rows as Record<string,unknown>[],family);
   const r=await rpc('ingest_public_events',{p_source:'bodacc',p_day:t.day,p_events:events,p_fetched:rows.length,p_skipped_persons:skippedPersons,
    ...(supersessions.length?{p_supersessions:supersessions}:{})}) as {inserted:number};
   await rpc('mark_address_backfill_day',{p_day:t.day,p_family:family,p_fetched:rows.length});
   report.days.push({day:t.day,family,fetched:rows.length,inserted:r.inserted});
  }catch(e){report.days.push({day:t.day,family,fetched:0,inserted:0,error:e instanceof Error?e.message.slice(0,120):'ERROR'})}
 }
 return report;
}
