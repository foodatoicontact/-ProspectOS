// Pages « Créations d'entreprises » : the daily computation of their figures (migration 061, plan BODACC step 3, owner
// decision 30 nov. 2026). The pages read public.creation_figures only; this job fills it, zone by zone, once a day.
// - Each zone (France, every region, every department) is computed at most once per calendar day (Paris).
// - A failed computation never replaces the stored figures: the last good version stays online.
// - The job stops after 3 failures in a row (the source is down: no point insisting) and before its deadline.
// Source today: the BODACC register (src/domain/company-creations.ts). Step 2 of the plan replaces it with the DILA daily files.
import {CREATIONS_DEPARTMENTS,CREATIONS_REGIONS,fetchDepartmentCreations,fetchFranceCreations,fetchRegionCreations} from '../domain/company-creations.ts';

import {FRANCE_ZONE} from '../server/creation-figures.ts';
export {FRANCE_ZONE};
export type FigureKind='department'|'region'|'france';
export type FigureZone={slug:string;kind:FigureKind};
export const FIGURE_ZONES:readonly FigureZone[]=[{slug:FRANCE_ZONE,kind:'france'},
 ...CREATIONS_REGIONS.map(r=>({slug:r.slug,kind:'region' as const})),...CREATIONS_DEPARTMENTS.map(d=>({slug:d.slug,kind:'department' as const}))];

export type Computed={month:string;data:Record<string,unknown>};
export type FiguresDeps={
 existing:Map<string,string>;                       // zone → computed_at (ISO) of the stored figures
 load:(zone:FigureZone)=>Promise<Computed>;
 save:(zone:FigureZone,c:Computed)=>Promise<void>;
 today:string;                                     // YYYY-MM-DD, Europe/Paris
 now:()=>number;deadline:number;
};
export type FiguresReport={done:string[];failed:{zone:string;code:string}[];due:number;stoppedEarly:boolean};
const parisDay=(iso:string)=>new Intl.DateTimeFormat('en-CA',{timeZone:'Europe/Paris'}).format(new Date(iso));
const MAX_FAILURES_IN_A_ROW=3;

// The zones still to compute today: never computed first, then the oldest.
export function dueZones(existing:Map<string,string>,today:string,zones:readonly FigureZone[]=FIGURE_ZONES):FigureZone[]{
 return zones.filter(z=>{const at=existing.get(z.slug);return !at||parisDay(at)<today})
  .sort((a,b)=>(existing.get(a.slug)??'').localeCompare(existing.get(b.slug)??''));
}

export async function runCreationFigures(d:FiguresDeps):Promise<FiguresReport>{
 const due=dueZones(d.existing,d.today);
 const report:FiguresReport={done:[],failed:[],due:due.length,stoppedEarly:false};
 let inARow=0;
 for(const zone of due){
  if(d.now()>=d.deadline){report.stoppedEarly=true;break}
  try{const c=await d.load(zone);await d.save(zone,c);report.done.push(zone.slug);inARow=0}
  catch(e){
   report.failed.push({zone:zone.slug,code:(e instanceof Error?e.message:'ERROR').slice(0,60)});
   if(++inARow>=MAX_FAILURES_IN_A_ROW){report.stoppedEarly=true;break}
  }
 }
 return report;
}

// The computation of one zone from the register (today's source).
export async function loadFromRegister(zone:FigureZone):Promise<Computed>{
 if(zone.kind==='france'){const data=await fetchFranceCreations();return {month:data.month,data}}
 if(zone.kind==='region'){const r=CREATIONS_REGIONS.find(x=>x.slug===zone.slug);if(!r)throw Error('UNKNOWN_ZONE');const data=await fetchRegionCreations(r);return {month:data.month,data}}
 const dep=CREATIONS_DEPARTMENTS.find(x=>x.slug===zone.slug);if(!dep)throw Error('UNKNOWN_ZONE');
 const data=await fetchDepartmentCreations(dep);return {month:data.month,data};
}
