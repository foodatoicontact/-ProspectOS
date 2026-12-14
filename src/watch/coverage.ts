import {WATCH_REGIONS} from '../domain/billing-catalog.ts';
import {openCoverage,ratesFrom,coverageChanges,regionMeasure,NO_COVERAGE,type Coverage} from '../domain/watch-coverage.ts';
// Couverture mesurée de la veille (migration 091). The measure is computed by the database at most once an hour
// (watch_department_rates(60)): /veille and the checkout read the cached value, never a fresh count on each display.
// Any failure means « nothing open »: a zone is never sold on a doubt.
type Rpc=(name:string,args:Record<string,unknown>)=>Promise<unknown>;
type AdminLike={rpc:(name:string,args:Record<string,unknown>)=>PromiseLike<{data:unknown;error:unknown}>};
export const COVERAGE_MAX_AGE_MINUTES=60;
export async function coverageFrom(rpc:Rpc,listed:readonly string[],maxAge=COVERAGE_MAX_AGE_MINUTES):Promise<Coverage&{rates:ReturnType<typeof ratesFrom>}>{
 const rates=ratesFrom(await rpc('watch_department_rates',{p_max_age_minutes:maxAge}));
 return {...openCoverage(listed,rates),rates};
}
export async function loadWatchCoverage(admin:()=>AdminLike,listed:readonly string[]):Promise<Coverage>{
 try{
  const client=admin();
  const rpc:Rpc=async(name,args)=>{const {data,error}=await client.rpc(name,args);if(error)throw Error('DATABASE_REQUEST_FAILED');return data};
  const {regions,france}=await coverageFrom(rpc,listed);return {regions,france};
 }catch{return NO_COVERAGE}
}
const nameOf=(code:string)=>WATCH_REGIONS.find(r=>r.code===code)?.name??code;
const pct=(x:number)=>`${Math.round(x*100)} %`;
// The daily check (cron /api/cron/watch/coverage, after the night's re-reads): fresh measure, open regions stored, and a
// mail to the administrator when a region closes (new subscriptions stop; existing subscriptions are never touched)
// or opens. Nothing is e-mailed when nothing changed.
export async function runCoverageCheck(o:{rpc:Rpc;listed:readonly string[];notifyAdmin:(m:{subject:string;text:string})=>Promise<boolean>}){
 const c=await coverageFrom(o.rpc,o.listed,0);
 const before=await o.rpc('watch_record_open_regions',{p_regions:c.regions});
 const prev=Array.isArray(before)?before.filter((x):x is string=>typeof x==='string'):[];
 const {closed,opened}=coverageChanges(prev,c.regions);
 let alerted=false;
 if(closed.length||opened.length){
  const line=(code:string)=>{const m=regionMeasure(code,c.rates);return `- ${nameOf(code)} : ${pct(m.rate)} relues sur 14 jours, département le plus bas ${pct(m.lowest)}`};
  const text=[
   ...(closed.length?['Région(s) repassée(s) sous le seuil — les nouvelles souscriptions en ligne sont arrêtées, les abonnements en cours ne changent pas :',...closed.map(line),'']:[]),
   ...(opened.length?['Région(s) ayant atteint le seuil — désormais proposée(s) en libre-service :',...opened.map(line),'']:[]),
   'Seuil : au moins 80 % des annonces des 14 derniers jours relues au registre dans la région, aucun département sous 70 %.',
  ].join('\n');
  alerted=await o.notifyAdmin({subject:closed.length?`Veille : ${closed.length} région(s) fermée(s) à la souscription en ligne`:`Veille : ${opened.length} région(s) ouverte(s) à la souscription en ligne`,text});
 }
 return {open:c.regions,france:c.france,closed,opened,alerted};
}
