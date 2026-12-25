import {WATCH_REGIONS,regionDepartments,coveredRegions,franceCovered,type WatchScope} from './billing-catalog.ts';
import {SALE_OPEN_REGIONS} from './company-creations.ts';
// Couverture mesurée (owner decision, 14 Dec. 2026; migration 091): « on ne vend jamais une zone qu'on ne lit pas ».
// A region is open to self-service only if
//  1. all its departments are in PUBLIC_EVENTS_ENRICH_DEPARTMENTS (coveredRegions), AND
//  2. over the last 14 days, at least 80 % of its BODACC events were re-read in the registry, AND
//  3. no department of the region is under 70 % (a department with no event that fortnight does not block).
// A region with no event at all is not open (nothing measured). The whole of France is open only when every department is
// read and every region is open. Closed regions stay « Bientôt disponible, demandez un devis ».
export const REGION_MIN_RATE=0.8;
export const DEPARTMENT_MIN_RATE=0.7;
// Owner decision (24 Dec. 2026), three levels: a region is added to the sale list at 75 % per department (a pull request);
// under 75 % the administrator is alerted; under 70 % (or 80 % for the region) new purchases stop, and start again by
// themselves once the measure is back above. Only new purchases: a customer keeps their subscription and their lists.
export const DEPARTMENT_ALERT_RATE=0.75;
export type DepartmentRate={events:number;read:number};
export type Rates=Record<string,DepartmentRate>;
// paused: regions of the sale list that cannot be bought today (sellableCoverage below).
export type Coverage={regions:string[];france:boolean;paused?:string[]};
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
// The regions open among those whose departments are all read: by a measure (openCoverage) or by the stored decision of the day.
export function coverageOf(listed:readonly string[],isOpen:(code:string)=>boolean):Coverage{
 const regions=coveredRegions(listed).filter(isOpen);
 return {regions,france:franceCovered(listed)&&WATCH_REGIONS.every(r=>regions.includes(r.code))};
}
export const openCoverage=(listed:readonly string[],rates:Rates):Coverage=>coverageOf(listed,r=>regionOpen(r,rates));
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
// (above). A listed region whose measure falls under the threshold is refused until it comes back; the whole of France
// needs every region listed. The measured part is never bypassed, not even by the test regions below.
export const saleOpenCodes=(names:readonly string[]=SALE_OPEN_REGIONS):string[]=>WATCH_REGIONS.filter(r=>names.includes(r.name)).map(r=>r.code);
export function sellableCoverage(c:Coverage,o:{saleOpen?:readonly string[];testOpen?:readonly string[]}={}):Coverage{
 const allowed=new Set([...saleOpenCodes(o.saleOpen),...(o.testOpen??[])]);
 const regions=c.regions.filter(r=>allowed.has(r));
 return {regions,france:c.france&&WATCH_REGIONS.every(r=>allowed.has(r.code)),
  paused:WATCH_REGIONS.map(r=>r.code).filter(r=>allowed.has(r)&&!regions.includes(r))};
}
// The refused zone holds only regions of the sale list, at least one of them paused: « Nous mettons cette région à jour », not « pas
// encore disponible ».
export function scopePaused(s:WatchScope,c:Coverage):boolean{
 const paused=c.paused??[];const wanted=s.scope==='FRANCE'?WATCH_REGIONS.map(r=>r.code):s.regions;
 return wanted.some(r=>paused.includes(r))&&wanted.every(r=>paused.includes(r)||c.regions.includes(r));
}
