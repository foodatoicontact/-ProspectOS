// Collecte nationale — configuration (server side). OFF unless PUBLIC_EVENTS_COLLECT_ENABLED is "true"/"1".
//   PUBLIC_EVENTS_ENRICH_DEPARTMENTS  departments whose companies get their record (e.g. "75,77,78,91,92,93,94,95"); empty =
//                                     no enrichment. Temporary: the clients' own profiles will decide (next step).
import {parisDate,addDays} from '../dedicated/model.ts';
import type {EventKind} from './bodacc.ts';
import type {CollectConfig,EnrichConfig,EnrichTier} from './run.ts';
import {DEPARTMENTS} from '../discovery/geo-fr.ts';
import {SALE_OPEN_REGIONS} from '../domain/company-creations.ts';
import {absentRule,type EnrichSlot} from './absent.ts';
export type Env=Record<string,string|undefined>;
const on=(v:string|undefined)=>{const x=(v??'').trim().toLowerCase();return x==='true'||x==='1'};
export const publicEventsEnabled=(env:Env)=>on(env.PUBLIC_EVENTS_COLLECT_ENABLED);
export function enrichDepartments(env:Env):string[]{
 return [...new Set((env.PUBLIC_EVENTS_ENRICH_DEPARTMENTS??'').split(',').map(s=>s.trim().toUpperCase()).filter(s=>/^(\d{2,3}|2[AB])$/.test(s)))];
}
export const ENRICH_KINDS:EventKind[]=['CREATION','ETABLISSEMENT','TRANSFERT_SIEGE','VENTE_FONDS'];
// The two days before today (Paris): the BODACC of a day is complete the day after; replaying a day stores nothing twice.
export function collectConfigFrom(env:Env,at:Date,rt:Pick<CollectConfig,'deadline'|'now'|'sleep'>):CollectConfig{
 const today=parisDate(at);
 const departments=enrichDepartments(env);
 return {days:[addDays(today,-1),addDays(today,-2)],enrich:departments.length?{departments,kinds:ENRICH_KINDS,since:addDays(today,-30),limit:400}:null,...rt};
}
// The enrichment job alone (app/api/cron/enrich/[slot]): the same departments, kinds and 30-day horizon, ~290 s per run
// since 19 Dec. 2026 (owner decision), so up to 1 800 companies a run (6 reads/s × 290 s ≈ 1 740). Null when the collection is off or no department is listed.
// slot: the pass of the night; it spaces out the creations the register does not know yet (src/collect/absent.ts).
export function enrichConfigFrom(env:Env,at:Date,rt:Pick<CollectConfig,'deadline'|'now'|'sleep'>,slot?:EnrichSlot):EnrichConfig|null{
 const departments=enrichDepartments(env);
 if(!publicEventsEnabled(env)||!departments.length)return null;
 const today=parisDate(at);
 const order=enrichTiers(departments,today);
 const open=DEPARTMENTS.filter(d=>SALE_OPEN_REGIONS.includes(d.region)).map(d=>d.code);
 return {enrich:{departments,kinds:ENRICH_KINDS,since:addDays(today,-30),limit:1800,tiers:slot?absentRule(order,ENRICH_KINDS,open,today,slot):order},...rt};
}
// Owner decision (23 Dec. 2026): the night reads the regions open to sale first (notices of the last 14 days, then the
// rest of the 30 days), then the next regions to open, then every other listed department. Only listed departments are
// ever read; the regions come from the code (SALE_OPEN_REGIONS), never a copy.
// 24 Dec. 2026: Auvergne-Rhône-Alpes and Occitanie moved to SALE_OPEN_REGIONS; the owner names the next ones.
export const NEXT_TO_OPEN_REGIONS:readonly string[]=[];
export function enrichTiers(departments:string[],today:string,nextRegions:readonly string[]=NEXT_TO_OPEN_REGIONS):EnrichTier[]{
 const regionOf=new Map(DEPARTMENTS.map(d=>[d.code,d.region]));
 const pick=(regions:readonly string[])=>departments.filter(d=>regions.includes(regionOf.get(d)??''));
 const open=pick(SALE_OPEN_REGIONS),next=pick(nextRegions.filter(r=>!SALE_OPEN_REGIONS.includes(r)));
 const rest=departments.filter(d=>!open.includes(d)&&!next.includes(d));
 const since=addDays(today,-30);
 return [{departments:open,since:addDays(today,-14)},{departments:open,since},{departments:next,since},{departments:rest,since}].filter(t=>t.departments.length);
}
