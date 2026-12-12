// Collection of the BOAMP calls for tenders (migration 081) — twice a day at most (vercel.json, and a guard here: a run
// less than COLLECT_GAP_HOURS after the last one does nothing). Reads the notices published over the last LOOKBACK_DAYS
// days whose deadline is still ahead, keeps those of the four trades of the table, and the cancellations and
// rectifications published over the same days.
//
// Rules (owner decisions, 7 and 12 Dec. 2026):
//  - fixed host and path, bounded size and time, redirects refused, at most MAX_PAGES requests per run;
//  - the API's daily quota is read on every answer (X-RateLimit-Remaining, and the dataset's own counter when given):
//    below QUOTA_FLOOR the run stops cleanly and says so;
//  - the closed list of fields of src/tenders/parse.ts: the raw notice (`donnees`, which holds the buyer's contacts) never
//    leaves memory. Only counts are logged.
import {BOAMP_RECORDS} from './boamp.ts';
import {toNotice,type BoampNotice} from './parse.ts';

export const LOOKBACK_DAYS=2;
export const PAGE_SIZE=50;
export const MAX_PAGES=40;
export const QUOTA_FLOOR=1000;
export const COLLECT_GAP_HOURS=5;
// First weeks: the open notices published before the module started are read progressively, BACKFILL_DAYS older days per
// run, back to BACKFILL_HORIZON_DAYS (a call for tenders stays open about a month). A run stops reading at TIME_BUDGET_MS.
export const BACKFILL_DAYS=3;
export const BACKFILL_HORIZON_DAYS=35;
export const TIME_BUDGET_MS=45_000;
// Migration 085: the open notices saved before the places of performance were read next to their postal code are read
// again, by idweb, at most REFRESH_MAX per run (PAGE_SIZE per request).
export const REFRESH_MAX=200;
const TIMEOUT_MS=20000;
const MAX_BYTES=12_000_000;
const NOTICE_FIELDS='idweb,nature,famille,dateparution,datelimitereponse,nomacheteur,type_marche,code_departement,objet,donnees,url_avis';
const IDWEB=/^\d{2}-\d{1,8}$/;

type Fetch=typeof fetch;
type Rpc={rpc:(fn:string,args:Record<string,unknown>)=>PromiseLike<{data:unknown;error:{message:string}|null}>};
export type CollectReport={skipped?:'RECENT';pages:number;read:number;kept:number;saved:number;purged:number;cancelled:number;rectified:number;
 unplaced:number;stopped?:'QUOTA'|'PAGES'|'UNAVAILABLE'|'TIME';quotaRemaining:number|null;backfill?:{from:string;before:string};refreshed?:number};

type Why='QUOTA'|'UNAVAILABLE'|'TIME'|'PAGES';
class Stop extends Error{why:Why;constructor(why:Why){super(why);this.why=why}}

async function readBounded(res:Response):Promise<unknown>{
 const reader=res.body?.getReader();if(!reader)throw new Stop('UNAVAILABLE');
 let total=0;const chunks:Uint8Array[]=[];
 try{while(true){const {done,value}=await reader.read();if(done)break;total+=value.length;if(total>MAX_BYTES)throw new Stop('UNAVAILABLE');chunks.push(value)}}
 finally{await reader.cancel().catch(()=>{})}
 const bytes=new Uint8Array(total);let o=0;for(const c of chunks){bytes.set(c,o);o+=c.length}
 try{return JSON.parse(new TextDecoder().decode(bytes))}catch{throw new Stop('UNAVAILABLE')}
}
const quotaOf=(h:Headers)=>{
 const v=['x-ratelimit-remaining','x-ratelimit-dataset-remaining'].map(k=>h.get(k)).filter((x):x is string=>x!=null&&/^\d+$/.test(x)).map(Number);
 return v.length?Math.min(...v):null;
};

export function pageUrl(where:string,select:string,offset:number,limit=PAGE_SIZE,order='idweb'):string{
 const u=new URL(BOAMP_RECORDS);
 u.searchParams.set('select',select);u.searchParams.set('where',where);
 u.searchParams.set('order_by',order);u.searchParams.set('limit',String(limit));u.searchParams.set('offset',String(offset));
 return u.href;
}
const dayMinus=(d:Date,n:number)=>new Date(d.getTime()-n*86400_000).toISOString().slice(0,10);
export const since=(now:Date)=>dayMinus(now,LOOKBACK_DAYS);
/** The older slice to read on this run: before the oldest notice kept so far, never beyond the horizon. Null when done. */
export function backfillSlice(oldestKept:string|null,now:Date):{from:string;before:string}|null{
 const horizon=dayMinus(now,BACKFILL_HORIZON_DAYS);const before=oldestKept&&oldestKept<since(now)?oldestKept:since(now);
 if(before<=horizon)return null;
 const from=dayMinus(new Date(before+'T00:00:00Z'),BACKFILL_DAYS);return {from:from<horizon?horizon:from,before};
}

export async function collectBoamp(db:Rpc&{from?:unknown},{fetch:f=fetch,now=new Date(),lastCollectedAt,oldestKept=null,clock=Date.now}:{fetch?:Fetch;now?:Date;lastCollectedAt?:Date|null;oldestKept?:string|null;clock?:()=>number}={}):Promise<CollectReport>{
 const report:CollectReport={pages:0,read:0,kept:0,saved:0,purged:0,cancelled:0,rectified:0,unplaced:0,quotaRemaining:null};
 if(lastCollectedAt&&now.getTime()-lastCollectedAt.getTime()<COLLECT_GAP_HOURS*3600_000)return {...report,skipped:'RECENT'};
 const started=clock();
 const get=async(url:string)=>{
  if(report.pages>=MAX_PAGES)throw new Stop('PAGES');
  if(clock()-started>TIME_BUDGET_MS)throw new Stop('TIME');
  if(report.quotaRemaining!==null&&report.quotaRemaining<QUOTA_FLOOR)throw new Stop('QUOTA');
  report.pages++;
  let res:Response;
  try{res=await f(url,{redirect:'error',signal:AbortSignal.timeout(TIMEOUT_MS),headers:{accept:'application/json'}})}catch{throw new Stop('UNAVAILABLE')}
  report.quotaRemaining=quotaOf(res.headers);
  if(res.status===429){await res.body?.cancel().catch(()=>{});throw new Stop('QUOTA')}
  if(!res.ok){await res.body?.cancel().catch(()=>{});throw new Stop('UNAVAILABLE')}
  const d=await readBounded(res) as {results?:unknown};
  if(!Array.isArray(d?.results))throw new Stop('UNAVAILABLE');
  return d.results as unknown[];
 };
 const day=since(now);const today=now.toISOString().slice(0,10);
 const kept=new Map<string,BoampNotice>();const cancelled=new Set<string>();const rectified=new Set<string>();
 try{
  // The backfill reads newest first: a run cut short (time, pages) leaves the oldest days for the next run, never a hole.
  const read=async(where:string,order='idweb')=>{
   for(let offset=0;;offset+=PAGE_SIZE){
    const rows=await get(pageUrl(where,NOTICE_FIELDS,offset,PAGE_SIZE,order));
    for(const r of rows){report.read++;const n=toNotice(r,now);if(n)kept.set(n.idweb,n)}
    if(rows.length<PAGE_SIZE)return;
   }
  };
  const open=`nature="APPEL_OFFRE" and datelimitereponse>date'${today}'`;
  await read(`${open} and dateparution>=date'${day}'`);
  const links=async(where:string)=>{for(let offset=0;offset<500;offset+=100){
   const rows=await get(pageUrl(where,'idweb,nature,annonce_lie',offset,100));
   for(const r of rows as {nature?:unknown;annonce_lie?:unknown}[]){
    const ids=(Array.isArray(r.annonce_lie)?r.annonce_lie:[]).filter((x):x is string=>typeof x==='string'&&IDWEB.test(x));
    for(const id of ids)(r.nature==='ANNULATION'?cancelled:rectified).add(id);
   }
   if(rows.length<100)break;
  }};
  const linked=`(nature="ANNULATION" or nature="RECTIFICATIF")`;
  await links(`${linked} and dateparution>=date'${day}'`);
  const {data:stale}=await db.rpc('boamp_places_to_read',{p_limit:REFRESH_MAX});
  const ids=(Array.isArray(stale)?stale:[]).filter((x):x is string=>typeof x==='string'&&IDWEB.test(x));
  if(ids.length){report.refreshed=0;
   for(let i=0;i<ids.length;i+=PAGE_SIZE){const batch=ids.slice(i,i+PAGE_SIZE);
    const before=kept.size;await read(`${open} and idweb in (${batch.map(id=>`"${id}"`).join(',')})`);report.refreshed+=kept.size-before}}
  const slice=backfillSlice(oldestKept,now);
  if(slice){report.backfill=slice;const range=`dateparution>=date'${slice.from}' and dateparution<date'${slice.before}'`;
   await read(`${open} and ${range}`,'idweb desc');await links(`${linked} and ${range}`)}
 }catch(e){if(!(e instanceof Stop))throw e;report.stopped=e.why}
 const notices=[...kept.values()];
 report.kept=notices.length;report.unplaced=notices.filter(n=>!n.departments.length).length;
 if(notices.length){
  const {data,error}=await db.rpc('save_boamp_notices',{p:notices.map(n=>({idweb:n.idweb,published_on:n.publishedOn,deadline:n.deadline,title:n.title,
   buyer_org:n.buyerOrg,family:n.family,contract_types:n.contractTypes,departments:n.departments,place_source:n.placeSource,
   pub_departments:n.pubDepartments,trades:n.trades,corps:n.corps,lots:n.lots,source_url:n.sourceUrl,table_version:n.tableVersion,
   exec_places:n.execPlaces}))});
  if(error)throw Error('BOAMP_SAVE_FAILED');
  const s=data as {saved?:number;purged?:number};report.saved=s?.saved??0;report.purged=s?.purged??0;
 }
 if(cancelled.size||rectified.size){
  const {data,error}=await db.rpc('mark_boamp_links',{p_cancelled:[...cancelled],p_rectified:[...rectified].filter(id=>!cancelled.has(id))});
  if(error)throw Error('BOAMP_SAVE_FAILED');
  const m=data as {cancelled?:number;rectified?:number};report.cancelled=m?.cancelled??0;report.rectified=m?.rectified??0;
 }
 return report;
}
