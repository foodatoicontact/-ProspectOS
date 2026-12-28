// The nightly collection: the BODACC of the last days (replayed safely: an announcement is stored once), then the company
// records the clients may need, within a time budget and at most 6 requests per second to the API Recherche d'entreprises.
import {exportUrl,parseBodacc,FAMILIES,type EventKind} from './bodacc.ts';
import {parseCompany,RECHERCHE,type CompanyRow} from './enrich.ts';
export type Fetcher=(url:string,timeoutMs:number)=>Promise<unknown>;
export type Rpc=(name:string,args:Record<string,unknown>)=>Promise<unknown>;
export type CollectConfig={days:string[];enrich:{departments:string[];kinds:EventKind[];since:string;limit:number}|null;deadline:number;now:()=>number;
 sleep:(ms:number)=>Promise<void>};
export type CollectReport={days:{day:string;family:string;fetched:number;inserted:number;skippedPersons:number;error?:string}[];enriched:number;enrichFailed:number};
export async function runCollection(rpc:Rpc,fetchJson:Fetcher,c:CollectConfig):Promise<CollectReport>{
 const report:CollectReport={days:[],enriched:0,enrichFailed:0};
 for(const day of c.days)for(const family of FAMILIES){
  if(c.now()>c.deadline-5000)break;
  try{
   const rows=await fetchJson(exportUrl(day,family),20000);
   if(!Array.isArray(rows))throw Error('UNEXPECTED_BODY');
   const {events,supersessions,skippedPersons,saleRules}=parseBodacc(rows as Record<string,unknown>[],family);
   // Migration 054: the vente runs also carry their rule counts (the weekly check); other families send none.
   // Migration 055: the cancellations and corrections of the night, applied to the notices they target.
   const r=await rpc('ingest_public_events',{p_source:'bodacc',p_day:day,p_events:events,p_fetched:rows.length,p_skipped_persons:skippedPersons,
    ...(family==='vente'?{p_sale_rules:saleRules}:{}),...(supersessions.length?{p_supersessions:supersessions}:{})}) as {inserted:number};
   report.days.push({day,family,fetched:rows.length,inserted:r.inserted,skippedPersons});
  }catch(e){report.days.push({day,family,fetched:0,inserted:0,skippedPersons:0,error:e instanceof Error?e.message.slice(0,120):'ERROR'})}
 }
 if(c.enrich&&c.enrich.departments.length)await enrichCompanies(rpc,fetchJson,{...c,enrich:c.enrich},report);
 return report;
}

// Highest yield first: a business sale or a head-office move is a company already trading, almost never opposed to
// prospecting; most new companies are (≈ 87 % in Île-de-France, nights of 16–18 nov. 2026). When a night is not enough,
// what is left for the next one is the least useful.
export const REGISTER_MAX_PER_SECOND=6;
export const ENRICH_PRIORITY:EventKind[]=['VENTE_FONDS','TRANSFERT_SIEGE','ETABLISSEMENT','CREATION'];
// tiers (owner decision, 23 Dec. 2026): read in this order — the regions open to sale (recent notices first), then the
// next regions to open, then the rest. Absent: one tier with every department since `since` (unchanged behaviour).
// kinds: only these kinds (default: the run's). before: only notices published strictly before that day (src/collect/absent.ts).
export type EnrichTier={departments:string[];since:string;kinds?:EventKind[];before?:string};
export type EnrichConfig={enrich:{departments:string[];kinds:EventKind[];since:string;limit:number;tiers?:EnrichTier[]};deadline:number;now:()=>number;sleep:(ms:number)=>Promise<void>};
export async function enrichCompanies(rpc:Rpc,fetchJson:Fetcher,c:EnrichConfig,report:{enriched:number;enrichFailed:number;rateLimited?:number}):Promise<void>{
 const list:string[]=[];const seen=new Set<string>();
 const tiers=c.enrich.tiers?.filter(t=>t.departments.length);
 const plan:EnrichTier[]=tiers?.length?tiers:[{departments:c.enrich.departments,since:c.enrich.since}];
 const siren=(s:string|{sirens_to_enrich:string})=>typeof s==='string'?s:s.sirens_to_enrich;
 for(const tier of plan){
  for(const kind of ENRICH_PRIORITY.filter(k=>(tier.kinds??c.enrich.kinds).includes(k))){
   const room=c.enrich.limit-list.length;if(room<=0)break;
   // A later tier can return SIRENs an earlier tier already took (same department, longer horizon): ask for that many
   // more, so the room is filled with new ones.
   const ask=async(since:string,limit:number)=>(await rpc('sirens_to_enrich',{p_departments:tier.departments,p_kinds:[kind],p_since:since,p_limit:limit}) as (string|{sirens_to_enrich:string})[]|null??[]).map(siren);
   let sirens:string[];
   // The database only knows a first day: the notices published since `before` are asked for apart, then taken out.
   if(tier.before){const newer=new Set(await ask(tier.before,5000));sirens=(await ask(tier.since,5000)).filter(s=>!newer.has(s))}
   else sirens=await ask(tier.since,tiers?.length?room+list.length:room);
   for(const s of sirens){if(list.length>=c.enrich.limit)break;if(!seen.has(s)){seen.add(s);list.push(s)}}
  }
 }
 await readCompanies(rpc,fetchJson,list,c,report);
}

// The register read for these SIRENs, at the common pace, into the cache. Also used for the companies already on a list
// (src/collect/listed.ts) and before a sending (src/server/opposition.ts).
export type ReadPace=Pick<EnrichConfig,'deadline'|'now'|'sleep'>;
export async function readCompanies(rpc:Rpc,fetchJson:Fetcher,list:readonly string[],c:ReadPace,report:{enriched:number;enrichFailed:number;rateLimited?:number}):Promise<void>{
 // Up to 6 requests run at once, but one gate spaces their starts by 170 ms at least (≈ 6 per second, under the API's 7):
 // the API answers in ~0.7 s, so one request at a time only enriched ~70 companies in the 55 s budget (first night,
 // 16 nov. 2026).
 const rows:CompanyRow[]=[];let next=0;let gate:Promise<void>=Promise.resolve();let last=-Infinity;
 // Owner decision (20 Dec. 2026, 094): every background read of the register also takes the COMMON limit
 // (public.take_register_read, at most 6 a second for all readers together: trials, night, future runners). An error
 // (function absent) falls back to the local spacing above; a limit still closed at the deadline stops the pass.
 const shared=async()=>{
  for(let i=0;i<60;i++){
   let w=0;try{const n=Number(await rpc('take_register_read',{p_max:REGISTER_MAX_PER_SECOND}));w=Number.isFinite(n)&&n>0?Math.min(n,1000):0}catch{w=0}
   if(w<=0)return true;if(c.now()+w>c.deadline-3000)return false;await c.sleep(w);
  }
  return false;
 };
 let closed=false;// the common limit stayed closed until the deadline: the pass stops, the rows read so far are kept
 // Owner decision (23 Dec. 2026): the gate only spaces the starts (170 ms); each reader then asks the common limit on its
 // own, so the round trip to the database no longer waits in the queue (the night pass fell from ~5.5 to ~2.8 reads a
 // second when the ask sat inside the gate). The database still grants at most 6 a second for every reader together.
 const pace=()=>gate=gate.then(async()=>{if(closed)return;const wait=last+170-c.now();if(wait>0)await c.sleep(wait);last=c.now()});
 const worker=async()=>{
  while(next<list.length){
   if(c.now()>c.deadline-3000)return;
   const siren=list[next++]!;
   await pace();
   if(closed||c.now()>c.deadline-3000)return;
   if(!await shared()){closed=true;return}
   if(closed||c.now()>c.deadline-3000)return;
   try{const row=parseCompany(siren,await fetchJson(`${RECHERCHE}?${new URLSearchParams({q:siren,per_page:'1'})}`,8000) as Record<string,unknown>);if(row){rows.push(row);report.enriched++}else report.enrichFailed++}
   // A refusal by the API (HTTP 429) is counted apart, so the nightly measure shows whether the pace is too high.
   catch(e){report.enrichFailed++;if(e instanceof Error&&e.message==='HTTP_429'&&report.rateLimited!==undefined)report.rateLimited++}
   if(rows.length>=200)await rpc('upsert_company_cache',{p_rows:rows.splice(0)});
  }
 };
 await Promise.all(Array.from({length:Math.min(6,list.length)},worker));
 if(rows.length)await rpc('upsert_company_cache',{p_rows:rows});
}
