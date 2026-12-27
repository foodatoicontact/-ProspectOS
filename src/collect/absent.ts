// Creations the register does not know yet (owner request, 25 Dec. 2026).
// Measured on Île-de-France, notices of 25 Nov. to 11 Dec. 2026: 90 % of the creations are in the register the morning
// after the notice. Of the 243 that were not, 2 % came in by day 7, 30 % by day 10, 40 % by day 14, 72 % by day 21 and
// 97 % by day 28. Asking for each of them three times a night took about a quarter of the reads for almost nothing.
// Rule, for the regions open to sale only (the others are still catching up: there, « never read » may also mean « never
// asked »):
//  - the notices of the last two days: every pass, as before (a notice is sometimes collected on the second day);
//  - then only on the days when companies do come in, in the first pass of the night;
//  - everything left (a night cut short, a day off the calendar): once a night, in the last pass, after every other
//    region, so nothing is dropped and no other region waits for it.
// After 30 days a notice leaves the lists, and it is no longer asked for (unchanged).
import {addDays} from '../dedicated/model.ts';
import type {EventKind} from './bodacc.ts';
import type {EnrichTier} from './run.ts';
export const ABSENT_EVERY_PASS_DAYS=2;
export const ABSENT_RETRY_DAYS:readonly (readonly [number,number])[]=[[3,3],[8,11],[14,14],[18,18],[21,21],[25,25],[29,29]];
export type EnrichSlot='1'|'2'|'3';
export function absentRule(tiers:EnrichTier[],kinds:EventKind[],openDepartments:readonly string[],today:string,slot:EnrichSlot):EnrichTier[]{
 const open=new Set(openDepartments);
 const isOpen=(t:EnrichTier)=>t.departments.length>0&&t.departments.every(d=>open.has(d));
 const first=tiers.find(isOpen);
 if(!first||!kinds.includes('CREATION'))return tiers;
 const departments=first.departments,creation:EventKind[]=['CREATION'],others=kinds.filter(k=>k!=='CREATION');
 const longest=tiers.filter(isOpen).map(t=>t.since).sort()[0]!;
 const out:EnrichTier[]=[];
 for(const t of tiers){
  if(!isOpen(t)){out.push(t);continue}
  if(others.length)out.push({...t,kinds:others});
  if(t!==first)continue;
  out.push({departments,since:addDays(today,-ABSENT_EVERY_PASS_DAYS),kinds:creation});
  if(slot==='1')for(const [from,to] of ABSENT_RETRY_DAYS)out.push({departments,since:addDays(today,-to),before:addDays(today,-from+1),kinds:creation});
 }
 if(slot==='3')out.push({departments,since:longest,kinds:creation});
 return out;
}
