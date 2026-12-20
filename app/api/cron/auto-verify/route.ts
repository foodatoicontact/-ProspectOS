import {createAdminClient} from '../../../../src/server/admin-client';
import {cronAuthorized} from '../../../../src/signals/monitor';
import {autoVerifyPending} from '../../../../src/autoverify/run';
import {trialAutofillEnabled} from '../../../../src/trial/model';
// Vérification automatique officielle (migration 076) — every night after the signals job (vercel.json crons), before the
// morning recap. Same authorization as the other jobs. Only counts are logged (never a name or a SIREN). Nothing is sent.
export const runtime='nodejs';
export const maxDuration=60;
export const dynamic='force-dynamic';
const json=(value:unknown,status=200)=>Response.json(value,{status,headers:{'Cache-Control':'no-store'}});
export async function GET(request:Request){
 const auth=cronAuthorized(request.headers.get('authorization'),process.env.CRON_SECRET);
 if(auth==='not_configured')return json({error:'Contrôle non configuré.',code:'CRON_NOT_CONFIGURED'},503);
 if(auth!=='ok')return json({error:'Non autorisé.'},401);
 let admin;try{admin=createAdminClient()}catch{return json({error:'Configuration serveur incomplète.',code:'CONFIGURATION_REQUIRED'},503)}
 const started=Date.now();
 // Migration 093: nightly top-up of trial projects (at most 10 per ISO week each), before verification so the new rows
 // are verified tonight. Only with TRIAL_AUTOFILL_ENABLED (owner decision, 20 Dec. 2026). Counts only. A failure never blocks the verification.
 const topup={projects:0,added:0,failed:0};
 if(trialAutofillEnabled(process.env))try{const{data}=await admin.rpc('trial_topup_projects');for(const id of (Array.isArray(data)?data:[]) as unknown[]){
  if(typeof id!=='string')continue;topup.projects++;
  const r=await admin.rpc('trial_topup',{p_project:id});if(r.error){topup.failed++;continue}
  const added=Number((r.data as {added?:number}|null)?.added??0);if(Number.isFinite(added))topup.added+=added}}catch{topup.failed++}
 const report=await autoVerifyPending(admin,{limit:150});
 console.info(JSON.stringify({event:'auto_verify',...report,trial_topup:topup,ms:Date.now()-started}));
 return json({...report,trial_topup:topup});
}
