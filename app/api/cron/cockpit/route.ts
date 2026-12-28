import {after} from 'next/server';
import {createAdminClient} from '../../../../src/server/admin-client';
import {cronAuthorized} from '../../../../src/signals/monitor';
import {sendPendingPush} from '../../../../src/cockpit/dispatch';
import {sendQueuedWebPush} from '../../../../src/pwa/send';
import {randomUUID} from 'node:crypto';
import {smtpConfig} from '../../../../src/mail/config';
import {smtpTransportFrom} from '../../../../src/mail/transport';
import {EDITOR} from '../../../../src/domain/legal';
import {dedicatedNotifyEmail} from '../../../../src/dedicated/flag';
import {sendOwedWatchMails} from '../../../../src/watch/send';
import {runCoverageFreshnessCheck} from '../../../../src/watch/coverage';
// Cockpit administrateur (migration 056) — daily (vercel.json crons): records the trials that ended (TRIAL_ENDED, read from
// the end date of each trial), then sends the push notifications still waiting (a backstop: they are normally sent right
// after the request, the Stripe event or the statement that queued them). Same authorization as the other jobs.
// It also checks that the watch's daily coverage check (migration 091) ran within 26 hours, and warns the administrator
// (e-mail and feed) if not — a warning only, never a customer mail.
export const runtime='nodejs';
export const maxDuration=60;
export const dynamic='force-dynamic';
const json=(value:unknown,status=200)=>Response.json(value,{status,headers:{'Cache-Control':'no-store'}});
export async function GET(request:Request){
 const auth=cronAuthorized(request.headers.get('authorization'),process.env.CRON_SECRET);
 if(auth==='not_configured')return json({error:'Cockpit non configuré.',code:'CRON_NOT_CONFIGURED'},503);
 if(auth!=='ok')return json({error:'Non autorisé.'},401);
 let admin;try{admin=createAdminClient()}catch{return json({error:'Configuration serveur incomplète.',code:'CONFIGURATION_REQUIRED'},503)}
 const {data,error}=await admin.rpc('sweep_admin_events');
 if(error)return json({error:'Cockpit momentanément indisponible.',code:'COCKPIT_SWEEP_FAILED'},500);
 const cfg=smtpConfig(process.env);
 const notifyAdmin=async(mail:{subject:string;text:string})=>{
  if(!cfg)return false;
  const t=smtpTransportFrom(cfg,await import('nodemailer'));
  try{return (await t.send({to:dedicatedNotifyEmail(process.env,EDITOR.legalEmail),subject:mail.subject,text:mail.text,messageId:`<coverage-${randomUUID()}@${cfg.fromEmail.split('@')[1]}>`})).kind==='SENT'}catch{return false}finally{await t.close().catch(()=>{})}
 };
 const rpc=async(name:string,args:Record<string,unknown>)=>{const r=await admin.rpc(name,args);if(r.error)throw Error('DATABASE_REQUEST_FAILED');return r.data};
 const coverage=await runCoverageFreshnessCheck({rpc,now:new Date(),notifyAdmin}).catch(()=>({state:'UNREADABLE',alerted:false}));
 // The e-mails after a watch subscription still waiting (migration 098), once this job has answered.
 after(async()=>{await sendOwedWatchMails()});
 const push=await sendPendingPush(admin);
 // The end-of-trial web push queued by the sweep (migration 057), and any other still waiting.
 const webPush=await sendQueuedWebPush(admin);
 console.info(JSON.stringify({event:'admin_cockpit',...(data as Record<string,unknown>),push,webPush,coverage}));
 return json({...(data as Record<string,unknown>),push,webPush,coverage});
}
