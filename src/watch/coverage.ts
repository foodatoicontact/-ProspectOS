import {WATCH_REGIONS} from '../domain/billing-catalog.ts';
import {openCoverage,coverageOf,ratesFrom,coverageChanges,regionMeasure,saleOpenCodes,DEPARTMENT_ALERT_RATE,NO_COVERAGE,type Coverage} from '../domain/watch-coverage.ts';
// Couverture mesurée de la veille (migration 096). Any failure means « nothing open »: a zone is never sold on a doubt.
//
// Owner decision (24 Dec. 2026): what is sold is decided once a day, after the night's re-reads (runCoverageCheck). The
// notices of the day before arrive around 4:40 (Paris) and are re-read until about 7:30: measured in between, a healthy
// region looks badly read (24 Dec., 4:45: Normandie 78.7 %, one department at 57.1 %; 8:00: 96.3 % and 93.7 %). /veille and
// the checkout therefore read the stored decision of the day, never a measure taken during the arrival. Without a decision
// of the last 26 hours (task not run, or a Preview, where no scheduled task runs), the measure itself is used, computed by
// the database at most once an hour (watch_department_rates(60)).
type Rpc=(name:string,args:Record<string,unknown>)=>Promise<unknown>;
type AdminLike={rpc:(name:string,args:Record<string,unknown>)=>PromiseLike<{data:unknown;error:unknown}>};
export const COVERAGE_MAX_AGE_MINUTES=60;
export async function coverageFrom(rpc:Rpc,listed:readonly string[],maxAge=COVERAGE_MAX_AGE_MINUTES):Promise<Coverage&{rates:ReturnType<typeof ratesFrom>}>{
 const rates=ratesFrom(await rpc('watch_department_rates',{p_max_age_minutes:maxAge}));
 return {...openCoverage(listed,rates),rates};
}
export async function loadWatchCoverage(admin:()=>AdminLike,listed:readonly string[],now=new Date()):Promise<Coverage>{
 try{
  const client=admin();
  const rpc:Rpc=async(name,args)=>{const {data,error}=await client.rpc(name,args);if(error)throw Error('DATABASE_REQUEST_FAILED');return data};
  const status=await rpc('watch_coverage_status',{});
  if(coverageStaleness(status,now)==='FRESH'){
   const open=(status as {open_regions?:unknown}).open_regions;
   return coverageOf(listed,r=>Array.isArray(open)&&open.includes(r));
  }
  const {regions,france}=await coverageFrom(rpc,listed);return {regions,france};
 }catch{return NO_COVERAGE}
}
const nameOf=(code:string)=>WATCH_REGIONS.find(r=>r.code===code)?.name??code;
const pct=(x:number)=>`${Math.round(x*100)} %`;
// The daily check (cron /api/cron/watch/coverage, in the hour after the night's last re-reads): fresh measure, open regions
// stored — that is the decision of the day read by loadWatchCoverage — and a mail to the administrator the same day when a
// region on sale is paused (new purchases stop; existing subscriptions are never touched), is back, or has a department
// under 75 % (every day while it lasts). Nothing is e-mailed when nothing changed.
export async function runCoverageCheck(o:{rpc:Rpc;listed:readonly string[];notifyAdmin:(m:{subject:string;text:string})=>Promise<boolean>}){
 const c=await coverageFrom(o.rpc,o.listed,0);
 const before=await o.rpc('watch_record_open_regions',{p_regions:c.regions});
 const prev=Array.isArray(before)?before.filter((x):x is string=>typeof x==='string'):[];
 const {closed,opened}=coverageChanges(prev,c.regions);
 const sale=saleOpenCodes(),onSale=(r:string)=>sale.includes(r);
 // A region outside the sale list that falls back is no news for the sale: nothing is sold there.
 const paused=closed.filter(onSale),sellable=opened.filter(onSale),waiting=opened.filter(r=>!onSale(r));
 const low=c.regions.filter(r=>onSale(r)&&regionMeasure(r,c.rates).lowest<DEPARTMENT_ALERT_RATE);
 const still=sale.filter(r=>!c.regions.includes(r)&&!paused.includes(r));
 let alerted=false;
 // In the cockpit feed too: the alert is not lost if the e-mail cannot leave.
 if(paused.length)try{await o.rpc('record_collect_failure',{p_job:'watch-coverage',p_code:'REGION_SALE_PAUSED'})}catch{}
 if(paused.length||sellable.length||waiting.length||low.length){
  const line=(code:string)=>{const m=regionMeasure(code,c.rates);return `- ${nameOf(code)} : ${pct(m.rate)} relues sur 14 jours, département le plus bas ${pct(m.lowest)}`};
  const block=(title:string,codes:string[])=>codes.length?[title,...codes.map(line),'']:[];
  const text=[
   ...block('Région(s) repassée(s) sous le seuil — les nouvelles souscriptions en ligne sont arrêtées, les abonnements en cours ne changent pas. La vente reprendra seule, le matin où les seuils sont repassés :',paused),
   ...block('Région(s) en vente, à surveiller : un département est sous 75 %. La vente continue ; elle s’arrête sous 70 % :',low),
   // Owner decision (21 Dec. 2026): reaching the threshold sells a region online only if it is in the sale list.
   ...block('Région(s) ayant atteint le seuil — désormais proposée(s) en libre-service :',sellable),
   ...(sellable.length?['Si des personnes ont laissé une demande pour cette région, prévenez-les.','']:[]),
   ...block('Région(s) ayant atteint le seuil, pas encore dans la liste des régions ouvertes à la vente (ajout par une PR, avec votre accord) :',waiting),
   ...block('Pour rappel, région(s) dont la vente en ligne reste arrêtée :',still),
   'Seuil : au moins 80 % des annonces des 14 derniers jours relues au registre dans la région, aucun département sous 70 %.',
  ].join('\n');
  alerted=await o.notifyAdmin({subject:paused.length?`Veille : ${paused.length} région(s) fermée(s) à la souscription en ligne`
   :low.length?`Veille : ${low.length} région(s) en vente à surveiller, un département sous 75 %`
   :sellable.length?`Veille : ${sellable.length} région(s) ouverte(s) à la souscription en ligne`
   :`Veille : ${waiting.length} région(s) au seuil de couverture, à ajouter à la liste des régions ouvertes`,text});
 }
 return {open:c.regions,france:c.france,closed,opened,low,alerted};
}

// Freshness (owner decision, 14 Dec. 2026): if the daily check failed or is older than 26 hours, the administrator is told
// by e-mail and in the cockpit feed — otherwise a silent failure would block the online sale, Île-de-France included.
// Read by the daily cockpit job. It only warns: nothing is sent to a customer, nothing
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
  'Tant qu’elle n’est pas refaite, les régions proposées en ligne dépendent d’une mesure prise dans la journée : elles peuvent être fausses ou absentes, Île-de-France comprise.',
  'Rien n’a été envoyé aux clients ni modifié dans les abonnements. À vérifier : la tâche /api/cron/watch/coverage (chaque matin, après la relecture de la nuit).'].join('\n')};
export const MAIL_COVERAGE_FAILED={subject:'Veille : la mesure de couverture a échoué — vente en ligne peut-être bloquée',
 text:['La vérification quotidienne de la couverture de la veille a échoué.',
  'La décision de la veille s’applique jusqu’à 26 heures après sa prise. Ensuite, si la mesure ne peut toujours pas être lue, aucune région n’est proposée en ligne, Île-de-France comprise.',
  'Rien n’a été envoyé aux clients ni modifié dans les abonnements. La tâche réessaiera demain matin.'].join('\n')};
export async function runCoverageFreshnessCheck(o:{rpc:Rpc;now:Date;notifyAdmin:(m:{subject:string;text:string})=>Promise<boolean>}){
 let state:'FRESH'|'NEVER'|'STALE'|'UNREADABLE';
 try{state=coverageStaleness(await o.rpc('watch_coverage_status',{}),o.now)}catch{state='UNREADABLE'}
 if(state==='FRESH')return {state,alerted:false};
 try{await o.rpc('record_collect_failure',{p_job:'watch-coverage',p_code:'COVERAGE_STALE'})}catch{}
 return {state,alerted:await o.notifyAdmin(MAIL_STALE).catch(()=>false)};
}
