// Vérification des fiches d'essai dès le remplissage (migration 094, owner decisions of 20 Dec. 2026). Right after
// « C'est bon » filled « Aujourd'hui » (093), the trial's companies are verified in the background with the same engine as
// the night (src/autoverify/run.ts), so they arrive « à contacter » (or « à surveiller ») with their reason to call instead
// of waiting for 6 h 03. Two limits:
//  - ONE run at a time per project (public.claim_trial_verify): a double click or a reload never starts a second one;
//  - ONE limit of register reads shared by every server and the nightly pass (public.take_register_read, 5 per second).
// Bounded in time (TRIAL_VERIFY_BUDGET_MS, well under the function's 60 s): what is left stays « à confirmer » and the
// nightly pass takes it. Counts only are logged, never a name or a SIREN. Service role (the caller passes the admin client).
import type {SupabaseClient} from '@supabase/supabase-js';
import {autoVerifySignal,createPace,registerGate,type AutoDeps} from '../autoverify/run.ts';

export const TRIAL_VERIFY_BUDGET_MS=35000,TRIAL_VERIFY_DEADLINE_MS=40000;
export type TrialVerifyReport={claimed:boolean;checked:number;verified:number;remaining:number;unavailable:number;register_reads:number;register_refused:number};

export async function verifyTrialFill(db:SupabaseClient,projectId:string,deps:AutoDeps&{clock?:()=>number}={}):Promise<TrialVerifyReport>{
 const clock=deps.clock??Date.now;const started=clock();
 const report:TrialVerifyReport={claimed:false,checked:0,verified:0,remaining:0,unavailable:0,register_reads:0,register_refused:0};
 const {data:claimed,error:ce}=await db.rpc('claim_trial_verify',{p_project:projectId});
 if(ce||claimed!==true)return report;
 report.claimed=true;
 const pace=deps.pace??createPace({deadline:started+TRIAL_VERIFY_DEADLINE_MS,gate:registerGate(db)});
 let ids:string[]=[];let seen=0;
 try{
  const {data}=await db.from('signals').select('id,raw_metadata').eq('project_id',projectId).eq('provider','bodacc').eq('status','PENDING_REVIEW')
   .order('created_at',{ascending:true}).limit(40);
  ids=((data??[]) as {id:string;raw_metadata:{origin?:unknown}|null}[]).filter(s=>s.raw_metadata?.origin==='trial_fill'||s.raw_metadata?.origin==='trial_topup').map(s=>s.id);
  for(const id of ids){
   if(clock()-started>TRIAL_VERIFY_BUDGET_MS)break;
   const r=await autoVerifySignal(db,id,{...deps,pace});seen++;
   if(r.reason==='ALREADY_REVIEWED'||r.reason==='NOT_PENDING')continue;// verified (or refused) before: nothing to do
   report.checked++;if(r.ok)report.verified++;else if(r.reason==='REGISTER_UNAVAILABLE')report.unavailable++;
  }
 }finally{
  // Left for the night: not reached in time, or the register did not answer. A notice the rules refused is not « left ».
  report.remaining=Math.max(0,ids.length-seen)+report.unavailable;
  report.register_reads=pace.sent;report.register_refused=pace.refused;
  try{await db.rpc('finish_trial_verify',{p_project:projectId,p_checked:report.checked,p_verified:report.verified,p_remaining:report.remaining})}catch{/* the run expires by itself after 3 minutes */}
  deps.log?.({component:'trial_verify',checked:report.checked,verified:report.verified,remaining:report.remaining,register_reads:report.register_reads,register_refused:report.register_refused});
 }
 return report;
}
