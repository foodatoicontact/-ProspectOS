import {randomUUID} from 'node:crypto';
import {createAdminClient} from '../../../../../src/server/admin-client';
import {cronAuthorized} from '../../../../../src/signals/monitor';
import {smtpConfig} from '../../../../../src/mail/config';
import {smtpTransportFrom} from '../../../../../src/mail/transport';
import {SITE_URL} from '../../../../../src/domain/seo';
import {EDITOR} from '../../../../../src/domain/legal';
import {dedicatedNotifyEmail} from '../../../../../src/dedicated/flag';
import {mondayOf,customerDeliveryEmail,scopeLabel} from '../../../../../src/watch/model';
import {enrichDepartments} from '../../../../../src/collect/config';
import {runCoverageCheck,MAIL_COVERAGE_FAILED} from '../../../../../src/watch/coverage';
import {registerFacts,checkBeforeSending} from '../../../../../src/server/opposition';
import {refreshNow} from '../../../../../src/collect/refresh';
import {runWatchPrepare,runWatchRemind,watchDeliveryDirect} from '../../../../../src/watch/run';
// Veille en libre-service (migration 090, src/watch): « prepare » on Monday morning, « remind » around noon (Paris).
// The reminder runs from two UTC slots, « remind » and « noon » (summer/winter time) and only acts from 12:00 Paris; each list is reminded once
// (claim_watch_reminders). « coverage » runs every day after the night's re-reads (migration 091). Nothing is ever sent to a customer here while VEILLE_DELIVERY_DIRECT is absent.
export const runtime='nodejs';
// 300 s: the companies of the lists are read again in the register, at the common limit of 6 a second.
export const maxDuration=300;
export const dynamic='force-dynamic';
const json=(value:unknown,status=200)=>Response.json(value,{status,headers:{'Cache-Control':'no-store'}});
const parisHour=(d:Date)=>Number(new Intl.DateTimeFormat('en-GB',{timeZone:'Europe/Paris',hour:'2-digit',hour12:false}).format(d));
export async function GET(request:Request,{params}:{params:Promise<{step:string}>}){
 const auth=cronAuthorized(request.headers.get('authorization'),process.env.CRON_SECRET);
 if(auth==='not_configured')return json({error:'Veille non configurée.',code:'CRON_NOT_CONFIGURED'},503);
 if(auth!=='ok')return json({error:'Non autorisé.'},401);
 const {step}=await params;
 if(step!=='prepare'&&step!=='remind'&&step!=='noon'&&step!=='coverage')return json({error:'Introuvable.'},404);
 let admin;try{admin=createAdminClient()}catch{return json({error:'Configuration serveur incomplète.',code:'CONFIGURATION_REQUIRED'},503)}
 const rpc=async(name:string,args:Record<string,unknown>)=>{const {data,error}=await admin.rpc(name,args);if(error)throw Error('DATABASE_REQUEST_FAILED');return data};
 const cfg=smtpConfig(process.env);
 const send=async(to:string,mail:{subject:string;text:string})=>{
  if(!cfg)return false;
  const t=smtpTransportFrom(cfg,await import('nodemailer'));
  try{return (await t.send({to,subject:mail.subject,text:mail.text,messageId:`<watch-${randomUUID()}@${cfg.fromEmail.split('@')[1]}>`})).kind==='SENT'}catch{return false}finally{await t.close().catch(()=>{})}
 };
 const notifyAdmin=(mail:{subject:string;text:string})=>send(dedicatedNotifyEmail(process.env,EDITOR.legalEmail),mail);
 const now=new Date();const week=mondayOf(now);
 try{
  if(step==='coverage'){
   // Couverture mesurée (migration 091), daily after the night's re-reads: the administrator is told when a region
   // closes (new subscriptions stop, existing ones untouched) or opens.
   // It only warns the administrator: nothing is sent to a customer, nothing is published, no subscription changes.
   try{
    const r=await runCoverageCheck({rpc,listed:enrichDepartments(process.env),notifyAdmin});
    console.info(JSON.stringify({event:'watch_coverage',...r}));return json(r);
   }catch{
    try{await rpc('record_collect_failure',{p_job:'watch-coverage',p_code:'COVERAGE_FAILED'})}catch{}
    await notifyAdmin(MAIL_COVERAGE_FAILED);
    return json({error:'Mesure de couverture momentanément indisponible.',code:'COVERAGE_FAILED'},500);
   }
  }
  if(step==='remind'||step==='noon'){
   if(parisHour(now)<12)return json({skipped:'BEFORE_NOON',week});
   const r=await runWatchRemind({rpc,week,notifyAdmin,siteUrl:SITE_URL});
   console.info(JSON.stringify({event:'watch_remind',...r}));return json(r);
  }
  const deadline=now.getTime()+240_000;
  const check=(sirens:string[])=>checkBeforeSending(sirens,{read:registerFacts(()=>admin),refresh:refreshNow(()=>admin,()=>deadline),now:()=>new Date()});
  const r=await runWatchPrepare({rpc,week,check,direct:watchDeliveryDirect(process.env),notifyAdmin,siteUrl:SITE_URL,
   notifyCustomers:async prepared=>{for(const p of prepared){
    const u=await admin.auth.admin.getUserById(p.watch.owner_user_id).catch(()=>null);const to=u?.data?.user?.email;
    if(to)await send(to,customerDeliveryEmail({week,count:p.count,scope:scopeLabel(p.watch),siteUrl:SITE_URL}));
   }}});
  console.info(JSON.stringify({event:'watch_prepare',...r}));return json(r);
 }catch{return json({error:'Veille momentanément indisponible.',code:'WATCH_JOB_FAILED'},500)}
}
