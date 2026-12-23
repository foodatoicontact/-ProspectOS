import {WATCH_REGIONS} from '../domain/billing-catalog.ts';
import {openCoverage,ratesFrom,coverageChanges,regionMeasure,saleOpenCodes,NO_COVERAGE,type Coverage} from '../domain/watch-coverage.ts';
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
  const sale=new Set(saleOpenCodes());const sellable=opened.filter(r=>sale.has(r)),waiting=opened.filter(r=>!sale.has(r));
  const line=(code:string)=>{const m=regionMeasure(code,c.rates);return `- ${nameOf(code)} : ${pct(m.rate)} relues sur 14 jours, département le plus bas ${pct(m.lowest)}`};
  const text=[
   ...(closed.length?['Région(s) repassée(s) sous le seuil — les nouvelles souscriptions en ligne sont arrêtées, les abonnements en cours ne changent pas :',...closed.map(line),'']:[]),
   // Owner decision (21 Dec. 2026): reaching the threshold sells a region online only if it is in the sale list.
   ...(sellable.length?['Région(s) ayant atteint le seuil — désormais proposée(s) en libre-service :',...sellable.map(line),'']:[]),
   ...(waiting.length?['Région(s) ayant atteint le seuil, pas encore dans la liste des régions ouvertes à la vente (ajout par une PR, avec votre accord) :',...waiting.map(line),'']:[]),
   'Seuil : au moins 80 % des annonces des 14 derniers jours relues au registre dans la région, aucun département sous 70 %.',
  ].join('\n');
  alerted=await o.notifyAdmin({subject:closed.length?`Veille : ${closed.length} région(s) fermée(s) à la souscription en ligne`:sellable.length?`Veille : ${sellable.length} région(s) ouverte(s) à la souscription en ligne`:`Veille : ${waiting.length} région(s) au seuil de couverture, à ajouter à la liste des régions ouvertes`,text});
 }
 return {open:c.regions,france:c.france,closed,opened,alerted};
}

// Freshness (owner decision, 14 Dec. 2026): if the daily check failed or is older than 26 hours, the administrator is told
// by e-mail and in the cockpit feed — otherwise a silent failure would block the online sale, Île-de-France included.
// Read by the daily cockpit job (an hour after the coverage check). It only warns: nothing is sent to a customer, nothing
// is published, no subscription changes.
export const COVERAGE_STALE_HOURS=26;
export function coverageStaleness(status:unknown,now:Date):'FRESH'|'NEVER'|'STALE'{
 const at=status&&typeof status==='object'?(status as {open_checked_at?:unknown}).open_checked_at:null;
 const t=typeof at==='string'?Date.parse(at):NaN;
 if(!Number.isFinite(t))return 'NEVER';
 return now.getTime()-t>COVERAGE_STALE_HOURS*3600_000?'STALE':'FRESH';
}
const MAIL_STALE={subject:'Veille : mesure de couverture trop ancienne — vente en ligne peut-être bloquée',
 text:['La vérification quotidienne de la couverture de la veille n’a pas eu lieu depuis plus de 26 heures (ou jamais).',
  'Tant qu’elle n’est pas refaite, les régions proposées en ligne peuvent être fausses ou absentes, Île-de-France comprise.',
  'Rien n’a été envoyé aux clients ni modifié dans les abonnements. À vérifier : la tâche /api/cron/watch/coverage (7 h 37, heure de Paris).'].join('\n')};
export const MAIL_COVERAGE_FAILED={subject:'Veille : la mesure de couverture a échoué — vente en ligne peut-être bloquée',
 text:['La vérification quotidienne de la couverture de la veille a échoué.',
  'Si la mesure ne peut pas être lue, aucune région n’est proposée en ligne, Île-de-France comprise.',
  'Rien n’a été envoyé aux clients ni modifié dans les abonnements. La tâche réessaiera demain à 7 h 37 (heure de Paris).'].join('\n')};
export async function runCoverageFreshnessCheck(o:{rpc:Rpc;now:Date;notifyAdmin:(m:{subject:string;text:string})=>Promise<boolean>}){
 let state:'FRESH'|'NEVER'|'STALE'|'UNREADABLE';
 try{state=coverageStaleness(await o.rpc('watch_coverage_status',{}),o.now)}catch{state='UNREADABLE'}
 if(state==='FRESH')return {state,alerted:false};
 try{await o.rpc('record_collect_failure',{p_job:'watch-coverage',p_code:'COVERAGE_STALE'})}catch{}
 return {state,alerted:await o.notifyAdmin(MAIL_STALE).catch(()=>false)};
}
