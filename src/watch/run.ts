// Veille en libre-service — the Monday jobs (vercel.json crons, Authorization: Bearer <CRON_SECRET>).
//  * prepare (Monday early): one list per active watch, TO_VALIDATE while VEILLE_DELIVERY_DIRECT is absent (owner decision:
//    nothing reaches a customer until the administrator clicks « Valider l'envoi »); one alert to the administrator.
//  * remind (Monday ~12:00 Paris): the lists still to validate are announced once more. Never an automatic send.
import {sendableItems,type WatchSendCheck} from './prospectable.ts';
import {watchQuery,toItem,adminReadyEmail,adminReminderEmail,adminPrepareFailedEmail,type Candidate,type WatchSpec} from './model.ts';
type Rpc=(name:string,args:Record<string,unknown>)=>Promise<unknown>;
type Notify=(mail:{subject:string;text:string})=>Promise<boolean>;
export const watchDeliveryDirect=(env:Record<string,string|undefined>)=>env.VEILLE_DELIVERY_DIRECT==='true';
const addDays=(iso:string,n:number)=>{const d=new Date(`${iso}T00:00:00Z`);d.setUTCDate(d.getUTCDate()+n);return d.toISOString().slice(0,10)};
// Two weeks of notices: a notice published late in the week, or a company whose record arrived late, is not missed; a
// company already delivered by this watch is never delivered again (the database checks it).
export const WATCH_HORIZON_DAYS=14;

export async function runWatchPrepare(o:{rpc:Rpc;week:string;direct:boolean;notifyAdmin:Notify;siteUrl:string;
 // Owner request (25 Dec. 2026): the register read again (less than a day old) before a company enters a list.
 check?:WatchSendCheck;
 notifyCustomers?:(prepared:{id:string;watch:WatchSpec&{id:string;owner_user_id:string};count:number}[])=>Promise<void>}){
 const watches=await o.rpc('watches_to_deliver',{p_week_start:o.week}) as (WatchSpec&{id:string;owner_user_id:string})[];
 const prepared:{id:string;watch:WatchSpec&{id:string;owner_user_id:string};count:number}[]=[];let skipped=0,failed=0,refused=0,unchecked=0;
 for(const w of watches)try{
  const q=watchQuery(w);if(!q){skipped++;continue}
  const cands=await o.rpc('watch_candidates',{p_watch_id:w.id,p_departments:q.departments,p_kinds:q.kinds,p_naf_prefixes:q.nafPrefixes,
   p_since:addDays(o.week,-WATCH_HORIZON_DAYS),p_limit:q.limit}) as Candidate[];
  const s=await sendableItems(cands.map(c=>toItem(c,w.trade_key)),o.check);const items=s.items;refused+=s.refused;unchecked+=s.unchecked;
  const r=await o.rpc('prepare_watch_delivery',{p_watch_id:w.id,p_week_start:o.week,p_items:items,p_direct:o.direct}) as {outcome:string;id?:string;count?:number};
  if(r.outcome==='prepared'&&r.id)prepared.push({id:r.id,watch:w,count:r.count??items.length});
 }catch{failed++}
 // One watch that fails never blocks the others; the administrator is told the same morning (cockpit and e-mail). The job
 // can be run again the same week (only the missing lists are prepared); otherwise next Monday looks back two weeks.
 if(failed){
  try{await o.rpc('record_collect_failure',{p_job:'watch-prepare',p_code:'WATCH_PREPARE_FAILED'})}catch{}
  await o.notifyAdmin(adminPrepareFailedEmail({week:o.week,failed,siteUrl:o.siteUrl})).catch(()=>false);
 }
 let alerted=false;
 if(prepared.length){
  if(o.direct)await o.notifyCustomers?.(prepared);
  else alerted=await o.notifyAdmin(adminReadyEmail({week:o.week,count:prepared.length,total:prepared.reduce((t,p)=>t+p.count,0),siteUrl:o.siteUrl}));
 }
 return {week:o.week,watches:watches.length,prepared:prepared.length,skipped,failed,refused,unchecked,direct:o.direct,alerted};
}

export async function runWatchRemind(o:{rpc:Rpc;week:string;notifyAdmin:Notify;siteUrl:string}){
 const due=await o.rpc('claim_watch_reminders',{p_week_start:o.week}) as {id:string;count:number}[];
 const reminded=due.length?await o.notifyAdmin(adminReminderEmail({week:o.week,count:due.length,siteUrl:o.siteUrl})):false;
 return {week:o.week,to_validate:due.length,reminded};
}
