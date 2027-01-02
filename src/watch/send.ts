// Veille en libre-service — the customer's e-mail after « Valider l'envoi » (best effort: the delivery is already SENT and
// visible in the app). The SMTP transport is built only when the SMTP configuration is complete; the owner's address is
// read on the server (auth admin), never sent by the browser. No company is named in the e-mail.
import {randomUUID} from 'node:crypto';
import {smtpConfig} from '../mail/config.ts';
import {smtpTransportFrom} from '../mail/transport.ts';
import {SITE_URL} from '../domain/seo.ts';
import {createAdminClient} from '../server/admin-client.ts';
import {EDITOR} from '../domain/legal.ts';
import {dedicatedNotifyEmail} from '../dedicated/flag.ts';
import {customerDeliveryEmail,scopeLabel} from './model.ts';
import {sendWatchMails} from './outbox.ts';
export async function notifyWatchCustomer(v:{owner_user_id:string;week_start:string;count:number;subscription_id:string},env=process.env):Promise<void>{
 const cfg=smtpConfig(env);
 if(!cfg){console.info(JSON.stringify({event:'watch_delivery_mail',sent:false,reason:'SMTP_NOT_CONFIGURED'}));return}
 const admin=createAdminClient();
 const [u,w]=await Promise.all([admin.auth.admin.getUserById(v.owner_user_id),
  admin.from('watch_subscriptions').select('scope,regions').eq('id',v.subscription_id).single()]);
 const to=u.data?.user?.email;if(!to||w.error)return;
 const mail=customerDeliveryEmail({week:v.week_start,count:v.count,scope:scopeLabel(w.data as {scope:string;regions:string[]}),siteUrl:SITE_URL});
 const t=smtpTransportFrom(cfg,await import('nodemailer'));
 try{const r=await t.send({to,subject:mail.subject,text:mail.text,messageId:`<watch-${randomUUID()}@${cfg.fromEmail.split('@')[1]}>`});
  console.info(JSON.stringify({event:'watch_delivery_mail',sent:r.kind==='SENT'}))}
 finally{await t.close().catch(()=>{})}
}

// The e-mails owed after a subscription, a refused payment or a cancellation (migration 098, src/watch/outbox.ts). Called after a
// Stripe event, when the customer opens « Votre veille » and by the daily jobs: each call sends what is still waiting. Without a mail setting
// (every Preview) nothing is claimed. Never throws: an e-mail never changes a payment, an answer to Stripe or a page.
export async function sendOwedWatchMails(env=process.env):Promise<{sent:number;later:number;lost:number}|null>{
 const cfg=smtpConfig(env);if(!cfg)return null;
 try{
  const admin=createAdminClient();
  const t=smtpTransportFrom(cfg,await import('nodemailer'));
  try{
   const r=await sendWatchMails({
    rpc:async(name,args)=>{const {data,error}=await admin.rpc(name,args);if(error)throw Error('DATABASE_REQUEST_FAILED');return data},
    addressOf:async id=>{const {data,error}=await admin.auth.admin.getUserById(id);if(error)throw Error('DATABASE_REQUEST_FAILED');return data.user?.email??null},
    send:m=>t.send(m),adminTo:dedicatedNotifyEmail(env,EDITOR.legalEmail),contact:EDITOR.legalEmail,siteUrl:SITE_URL,mailDomain:cfg.fromEmail.split('@')[1]!});
   if(r.sent||r.later||r.lost)console.info(JSON.stringify({event:'watch_mails',...r}));
   return r;
  }finally{await t.close().catch(()=>{})}
 }catch{console.warn('watch: e-mails not sent this time');return null}
}
