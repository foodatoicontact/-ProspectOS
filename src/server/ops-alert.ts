// Owner request (27 Dec. 2026): the owner is told when a list « Aujourd'hui » could not be entirely saved
// (src/nba/api.ts, saveEach). Three traces, from the surest to the quickest:
//  1. a line in the append-only journal public.events (kind « ops.today_list_refused »);
//  2. an error line in the server's log;
//  3. an e-mail to the owner's own address: OPS_ALERT_EMAIL, else the address that already receives the statements.
// Counts, database codes and the project's id only: never a company, a person, an account or an e-mail address.
// At most one alert an hour per project; one e-mail an hour for the lists that could not be saved at all, one for the others —
// counted by the database (migration 047), and by this server when the database does not answer. Never throws.
import {randomUUID} from 'node:crypto';
import type {SupabaseClient} from '@supabase/supabase-js';
import type {ListAlert} from '../nba/api.ts';
import {EDITOR} from '../domain/legal.ts';
import {dedicatedNotifyEmail} from '../dedicated/flag.ts';
import {smtpConfig} from '../mail/config.ts';
import {smtpTransportFrom,type MailTransport} from '../mail/transport.ts';
import {hitForAddress} from './rate-limit.ts';

export const LIST_ALERT_KIND='ops.today_list_refused';
const EMAIL=/^[^\s@<>()",;:]+@[^\s@<>()",;:]+\.[a-z]{2,}$/i;
export function opsAddress(env:Record<string,string|undefined>):string{
 const v=(env.OPS_ALERT_EMAIL??'').trim();return EMAIL.test(v)?v:dedicatedNotifyEmail(env,EDITOR.legalEmail);
}
export function listAlertMail(e:ListAlert):{subject:string;text:string}{
 const what=e.saved===0?'La liste « Aujourd’hui » d’un projet n’a pas pu être enregistrée. Le client voit « Nous préparons votre liste, revenez dans quelques minutes. »'
  :`${e.refused} fiche${e.refused>1?'s':''} n’${e.refused>1?'ont':'a'} pas pu être enregistrée${e.refused>1?'s':''} dans une liste « Aujourd’hui ». Les ${e.saved} autres sont enregistrées.`;
 return {subject:e.saved===0?'ProspectOS : une liste n’a pas pu être préparée':'ProspectOS : des fiches n’ont pas pu être enregistrées',
  text:`Bonjour,\n\n${what}\n\nProjet : ${e.project_id}\nMotif donné par la base : ${e.codes.join(', ')||'inconnu'}\n\nUn seul message par heure, même si cela se répète.\n`};
}
const mailedAt=new Map<string,number>();
export type AlertDeps={admin:()=>SupabaseClient|null;env:Record<string,string|undefined>;now?:()=>number;log:(line:Record<string,unknown>)=>void;
 transport?:()=>Promise<MailTransport|null>};
export async function alertListRefused(e:ListAlert,d:AlertDeps):Promise<{traced:boolean;mailed:boolean}>{
 const out={traced:false,mailed:false};
 try{
  d.log({component:'today-list',event:'refused',refused:e.refused,saved:e.saved,codes:e.codes});
  const admin=d.admin();if(!admin)return out;
  const once=async(bucket:string,key:string)=>(await hitForAddress((fn,args)=>admin.rpc(fn,args),{bucket,limit:1,windowSeconds:3600},key,d.log)).allowed;
  if(!await once('today_list',e.project_id))return out;
  const {data}=await admin.from('projects').select('organization_id').eq('id',e.project_id).maybeSingle();
  const org=(data as {organization_id?:string}|null)?.organization_id;
  if(org){const {error}=await admin.from('events').insert({organization_id:org,prospect_id:null,actor_id:null,kind:LIST_ALERT_KIND,payload:{schema:1,refused:e.refused,saved:e.saved,codes:e.codes}});out.traced=!error}
  const which=e.saved===0?'whole':'part',now=(d.now??Date.now)();if(now-(mailedAt.get(which)??-Infinity)<3_600_000||!await once('today_list_mail',which))return out;
  const cfg=smtpConfig(d.env);
  const transport=d.transport?await d.transport():cfg?smtpTransportFrom(cfg,await import('nodemailer')):null;if(!transport){d.log({component:'today-list',event:'mail_not_configured'});return out}
  try{const r=await transport.send({to:opsAddress(d.env),...listAlertMail(e),messageId:`<today-list-${randomUUID()}@${cfg?.fromEmail.split('@')[1]??'prospectos.fr'}>`});out.mailed=r.kind==='SENT';if(out.mailed)mailedAt.set(which,now);else d.log({component:'today-list',event:'mail_not_sent'})}
  finally{await transport.close().catch(()=>{})}
 }catch{d.log({component:'today-list',event:'alert_failed'})}
 return out;
}

// « Envoyer une alerte de test » (owner request, 27 Dec. 2026): the same address, configuration and transport as a real alert,
// so that its arrival proves the alerts work. Sent only from the cockpit (src/cockpit/api.ts, administrator only), three an
// hour at most. No figure, no project, no company. The address is never returned nor logged.
// Without a valid OPS_ALERT_EMAIL the test sends nothing and says so: the weekly alert (api/cron/bodacc-quality) has no other
// address, so a message received elsewhere would prove nothing. UNSURE: the message was handed over, its fate is unknown.
export type TestAlert='SENT'|'TOO_MANY'|'NO_ADDRESS'|'NOT_CONFIGURED'|'UNSURE'|'NOT_SENT';
export const TEST_ALERTS_AN_HOUR=3;
export function testAlertMail(now:Date):{subject:string;text:string}{
 const at=new Intl.DateTimeFormat('fr-FR',{timeZone:'Europe/Paris',day:'numeric',month:'long',year:'numeric',hour:'2-digit',minute:'2-digit'}).format(now);
 return {subject:'Test : alerte ProspectOS',
  text:`Bonjour,\n\nCeci est un test, demandé depuis le cockpit le ${at} (heure de Paris). Il n’y a aucun problème et rien à faire.\n\nSi vous lisez ce message, les alertes de ProspectOS arrivent bien à cette adresse.\n`};
}
export async function sendTestAlert(d:AlertDeps):Promise<TestAlert>{
 const not=(answer:TestAlert,code?:string):TestAlert=>{d.log({component:'test-alert',event:answer.toLowerCase(),...(code?{code}:{})});return answer};
 try{
  if(!EMAIL.test((d.env.OPS_ALERT_EMAIL??'').trim()))return not('NO_ADDRESS');
  const admin=d.admin();if(!admin)return not('NOT_CONFIGURED');// a real alert sends no e-mail either without it
  if(!(await hitForAddress((fn,args)=>admin.rpc(fn,args),{bucket:'test_alert',limit:TEST_ALERTS_AN_HOUR,windowSeconds:3600},'cockpit',d.log)).allowed)return 'TOO_MANY';
  const cfg=smtpConfig(d.env);
  const transport=d.transport?await d.transport():cfg?smtpTransportFrom(cfg,await import('nodemailer')):null;if(!transport)return not('NOT_CONFIGURED');
  try{const r=await transport.send({to:opsAddress(d.env),...testAlertMail(new Date((d.now??Date.now)())),messageId:`<test-alert-${randomUUID()}@${cfg?.fromEmail.split('@')[1]??'prospectos.fr'}>`});
   return r.kind==='SENT'?'SENT':not(r.kind==='UNCERTAIN'?'UNSURE':'NOT_SENT',r.code)}
  finally{await transport.close().catch(()=>{})}
 }catch{return not('NOT_SENT','EXCEPTION')}
}
