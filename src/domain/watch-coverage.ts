import {WATCH_REGIONS,FRANCE_REGIONS,regionDepartments,coveredRegions,franceCovered,type WatchScope} from './billing-catalog.ts';
import {SALE_OPEN_REGIONS} from './company-creations.ts';
import {SALE_QUOTE_REGIONS} from './sale-regions.ts';
// Couverture mesurée (owner decision, 14 Dec. 2026; migration 091): « on ne vend jamais une zone qu'on ne lit pas ».
// A region is open to self-service only if
//  1. all its departments are in PUBLIC_EVENTS_ENRICH_DEPARTMENTS (coveredRegions), AND
//  2. over the last 14 days, at least 80 % of its BODACC events were re-read in the registry, AND
//  3. no department of the region is under 70 % (a department with no event that fortnight does not block).
// A region with no event at all is not open (nothing measured). Metropolitan France is measured open only when every one of its
// departments is read and every one of its regions is open (it is sold on quote anyway: billing-catalog.ts). Closed regions stay « Bientôt disponible, demandez un devis ».
export const REGION_MIN_RATE=0.8;
export const DEPARTMENT_MIN_RATE=0.7;
export type DepartmentRate={events:number;read:number};
export type Rates=Record<string,DepartmentRate>;
export type Coverage={regions:string[];france:boolean};
export const NO_COVERAGE:Coverage={regions:[],france:false};

const n=(v:unknown)=>typeof v==='number'&&Number.isFinite(v)&&v>=0?Math.floor(v):0;
// The database answer (watch_department_rates) is read defensively: anything malformed counts as « not read ».
export function ratesFrom(raw:unknown):Rates{
 const rates=(raw&&typeof raw==='object'&&'rates' in raw)?(raw as {rates:unknown}).rates:null;
 const out:Rates={};
 if(!rates||typeof rates!=='object'||Array.isArray(rates))return out;
 for(const [dep,v] of Object.entries(rates as Record<string,unknown>)){
  if(!/^(\d{2,3}|2[AB])$/.test(dep)||!v||typeof v!=='object')continue;
  const r=v as Record<string,unknown>;const events=n(r.events);out[dep]={events,read:Math.min(n(r.read),events)};
 }
 return out;
}
export function regionMeasure(code:string,rates:Rates):{events:number;read:number;rate:number;lowest:number}{
 let events=0,read=0,lowest=1;
 for(const d of regionDepartments(code)){const r=rates[d];if(!r||r.events===0)continue;
  events+=r.events;read+=r.read;lowest=Math.min(lowest,r.read/r.events)}
 return {events,read,rate:events?read/events:0,lowest};
}
export function regionOpen(code:string,rates:Rates):boolean{
 const m=regionMeasure(code,rates);
 return m.events>0&&m.rate>=REGION_MIN_RATE&&m.lowest>=DEPARTMENT_MIN_RATE;
}
export function openCoverage(listed:readonly string[],rates:Rates):Coverage{
 const regions=coveredRegions(listed).filter(r=>regionOpen(r,rates));
 return {regions,france:franceCovered(listed)&&FRANCE_REGIONS.every(r=>regions.includes(r.code))};
}
export function scopeOpen(s:WatchScope,c:Coverage):boolean{
 if(s.scope==='FRANCE')return c.france;
 return s.regions.length>0&&s.regions.every(r=>c.regions.includes(r));
}
// The daily check: regions that closed (a warning to the administrator; subscriptions are never touched) and opened.
export function coverageChanges(before:readonly string[],now:readonly string[]):{closed:string[];opened:string[]}{
 return {closed:before.filter(r=>!now.includes(r)),opened:now.filter(r=>!before.includes(r))};
}

// Owner decision (21 Dec. 2026): a region is sold online only if BOTH hold — it is in the list of regions open to sale
// (SALE_OPEN_REGIONS, src/domain/company-creations.ts, changed only by a pull request) AND its measured coverage is open
// (above). A listed region whose measure falls under the threshold is refused until it comes back; metropolitan
// France needs each of its regions listed. The measured part is never bypassed, not even by the test regions below.
export const saleOpenCodes=(names:readonly string[]=SALE_OPEN_REGIONS):string[]=>WATCH_REGIONS.filter(r=>names.includes(r.name)).map(r=>r.code);
export function sellableCoverage(c:Coverage,o:{saleOpen?:readonly string[];testOpen?:readonly string[]}={}):Coverage{
 const allowed=new Set([...saleOpenCodes(o.saleOpen),...(o.testOpen??[])]);
 const regions=c.regions.filter(r=>allowed.has(r));
 return {regions,france:c.france&&FRANCE_REGIONS.every(r=>allowed.has(r.code))};
}
// « Bientôt » on « Votre veille » (owner request, 2 Jan. 2027): a region not open yet whose reading has begun (at least one of its
// departments is read each night). Never an overseas region nobody reads, never a region sold on quote (Corsica).
export function soonRegions(listed:readonly string[],open:readonly string[]):string[]{
 const read=new Set(listed.map(d=>d.toUpperCase()));
 return WATCH_REGIONS.filter(r=>!open.includes(r.code)&&!SALE_QUOTE_REGIONS.includes(r.name)&&regionDepartments(r.code).some(d=>read.has(d))).map(r=>r.code);
}
