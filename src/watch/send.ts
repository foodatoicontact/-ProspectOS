// Veille en libre-service — the customer's e-mail after « Valider l'envoi » (best effort: the delivery is already SENT and
// visible in the app). The SMTP transport is built only when the SMTP configuration is complete; the owner's address is
// read on the server (auth admin), never sent by the browser. No company is named in the e-mail.
import {randomUUID} from 'node:crypto';
import {smtpConfig} from '../mail/config.ts';
import {smtpTransportFrom} from '../mail/transport.ts';
import {SITE_URL} from '../domain/seo.ts';
import {createAdminClient} from '../server/admin-client.ts';
import {customerDeliveryEmail,scopeLabel} from './model.ts';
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
