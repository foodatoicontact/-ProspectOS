// Tells the owner that somebody has just filled a public form (owner request, 2 Jan. 2027: a real request had stayed a day without them
// knowing, and nothing kept what had become of the notice). The phone first (src/cockpit/push.ts), then one short e-mail to ProspectOS's
// own mailbox. What became of both is written in the journal public.events, under the administrator's own organization (like the counts
// of src/server/public-events.ts): the form, the outcome, a code. Never a name, an e-mail, a phone nor a text. Never throws.
import {randomUUID} from 'node:crypto';
import type {SupabaseClient} from '@supabase/supabase-js';
import {PROSPECT_REQUEST_TO} from '../domain/prospect-request.ts';
import {smtpConfig} from '../mail/config.ts';
import {smtpTransportFrom,type MailTransport} from '../mail/transport.ts';
import {COCKPIT_URL,sendPendingPush} from '../cockpit/dispatch.ts';
import {pushConfig,sendOnePush} from '../cockpit/push.ts';
import {adminOrganization,PUBLIC_EVENT_PREFIX} from './public-events.ts';

export const NOTICE_KIND=`${PUBLIC_EVENT_PREFIX}request_notice`;
export type NoticeForm='prospects'|'veille'|'rencontre';
export type MailOutcome='SENT'|'NOT_CONFIGURED'|'UNSURE'|'NOT_SENT';
export type PhoneOutcome='SENT'|'NOT_CONFIGURED'|'NOT_SENT'|'NONE';
export type NoticeOutcome={mail:MailOutcome;phone:PhoneOutcome;code:string|null};
export type NoticeDeps={admin:SupabaseClient|null;env:Record<string,string|undefined>;log:(line:Record<string,unknown>)=>void;
 push?:(admin:SupabaseClient)=>Promise<{sent:number;failed:number;skipped?:string}>;transport?:()=>Promise<MailTransport|null>;
 pushOne?:()=>Promise<'SENT'|'NOT_CONFIGURED'|'NOT_SENT'>};

export async function tellOwner(form:NoticeForm,mail:{subject:string;text:string},d:NoticeDeps):Promise<NoticeOutcome>{
 const out:NoticeOutcome={mail:'NOT_SENT',phone:'NONE',code:null};
 if(d.admin){const p=await (d.push??(a=>sendPendingPush(a,d.env)))(d.admin).catch(()=>({sent:0,failed:1,skipped:undefined as string|undefined}));
  out.phone=p.skipped==='PUSH_NOT_CONFIGURED'?'NOT_CONFIGURED':p.failed||p.skipped?'NOT_SENT':p.sent?'SENT':'NONE'}
 // Migration 056 queues the quote requests (and /rencontre, stored the same way), never the requests for prospects: sent directly.
 if(form==='prospects')out.phone=await (d.pushOne??(()=>sendOnePush(pushConfig(d.env),COCKPIT_URL,'WATCH_REQUEST')))().catch(()=>'NOT_SENT' as const);
 try{
  const cfg=smtpConfig(d.env);
  const transport=d.transport?await d.transport():cfg?smtpTransportFrom(cfg,await import('nodemailer')):null;
  if(!transport)out.mail='NOT_CONFIGURED';
  else try{
   const send=()=>transport.send({to:PROSPECT_REQUEST_TO,...mail,messageId:`<${form}-${randomUUID()}@${cfg?.fromEmail.split('@')[1]??'prospectos.fr'}>`});
   let r=await send();
   // Refused for now and surely not accepted: one more try at once. A message whose fate is unknown is never sent twice.
   if(r.kind==='RETRY')r=await send();
   out.mail=r.kind==='SENT'?'SENT':r.kind==='UNCERTAIN'?'UNSURE':'NOT_SENT';out.code=r.kind==='SENT'?null:r.code;
  }finally{await transport.close().catch(()=>{})}
 }catch{out.code='EXCEPTION'}
 d.log({component:'request-notice',form,...out});
 try{
  const org=d.admin&&await adminOrganization(d.admin);
  if(org)await d.admin!.from('events').insert({organization_id:org,prospect_id:null,actor_id:null,kind:NOTICE_KIND,payload:{schema:1,form,...out}});
 }catch{/* the request itself is stored: the cockpit shows it */}
 return out;
}

// What the cockpit says about the alerts: whether each channel is set on this site, and what became of the last notice.
export type AlertStatus={phone:boolean;email:boolean;last:{at:string;mail:MailOutcome;phone:PhoneOutcome}|null};
export async function lastNotice(db:SupabaseClient):Promise<AlertStatus['last']>{
 const {data}=await db.from('events').select('created_at,payload').eq('kind',NOTICE_KIND).order('created_at',{ascending:false}).limit(1).maybeSingle();
 const r=data as {created_at?:string;payload?:{mail?:MailOutcome;phone?:PhoneOutcome}}|null;
 return r?.created_at&&r.payload?.mail?{at:r.created_at,mail:r.payload.mail,phone:r.payload.phone??'NONE'}:null;
}
