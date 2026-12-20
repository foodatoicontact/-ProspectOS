import {createAdminClient} from '../../../../src/server/admin-client';
import {cronAuthorized} from '../../../../src/signals/monitor';
import {reminderSecret,runTrialDay6,trialReminderAvailable} from '../../../../src/trial/reminder';
import {enrichDepartments} from '../../../../src/collect/config';
import {smtpConfig} from '../../../../src/mail/config';
import {smtpTransportFrom} from '../../../../src/mail/transport';
import {sendQueuedWebPush} from '../../../../src/pwa/send';
import {SITE_URL} from '../../../../src/domain/seo';
// Day-6 reminder of the watch trial (migration 093) — daily. One e-mail per trial, never a follow-up; the push queued by
// claim_trial_day6 goes only to users who enabled notifications. Without TRIAL_REMINDER_ENABLED, the signing secret and
// SMTP, nothing is claimed: no e-mail and no push. Only counts are logged.
export const runtime='nodejs';
export const maxDuration=60;
export const dynamic='force-dynamic';
const json=(value:unknown,status=200)=>Response.json(value,{status,headers:{'Cache-Control':'no-store'}});
export async function GET(request:Request){
 const auth=cronAuthorized(request.headers.get('authorization'),process.env.CRON_SECRET);
 if(auth==='not_configured')return json({error:'Rappel non configuré.',code:'CRON_NOT_CONFIGURED'},503);
 if(auth!=='ok')return json({error:'Non autorisé.'},401);
 const secret=reminderSecret(process.env),cfg=smtpConfig(process.env);
 if(!trialReminderAvailable(process.env)||!secret||!cfg)return json({skipped:'TRIAL_REMINDER_DISABLED'});
 let admin;try{admin=createAdminClient()}catch{return json({error:'Configuration serveur incomplète.',code:'CONFIGURATION_REQUIRED'},503)}
 const rpc=async(name:string,args:Record<string,unknown>)=>{const {data,error}=await admin.rpc(name,args);if(error)throw Error('DATABASE_REQUEST_FAILED');return data};
 try{
  const summary=await runTrialDay6({rpc,secret,site:SITE_URL,read:enrichDepartments(process.env),messageDomain:cfg.fromEmail.split('@')[1]!,now:()=>new Date(),
   transport:async()=>smtpTransportFrom(cfg,await import('nodemailer')),log:e=>console.info(JSON.stringify(e))});
  const push=await sendQueuedWebPush(admin);
  return json({...summary,push});
 }catch{return json({error:'Rappel momentanément indisponible.',code:'TRIAL_REMINDER_FAILED'},500)}
}
