// Veille en libre-service — sends the e-mails the database says are owed (migration 098, public.claim_watch_mails): the watch is
// already active, or already canceled, when this runs. Whatever happens here, the subscription is never touched.
// Each e-mail is claimed by one caller, sent once, and its result written down: refused before leaving → tried again later;
// perhaps gone → never again (the administrator reads it in the cockpit). Nothing is claimed without a working mail setting.
import {watchMail,WATCH_MAIL_KINDS,type WatchMailFacts} from './mails.ts';
import type {OutgoingMail,SendResult} from '../mail/transport.ts';

export type OwedMail=WatchMailFacts&{id:number;owner_user_id:string|null};
export type OutboxDeps={rpc:(name:string,args:Record<string,unknown>)=>Promise<unknown>;
 // The customer's address, read when it is needed: null = the account has none; a failure is tried again.
 addressOf:(userId:string)=>Promise<string|null>;
 send:(m:OutgoingMail)=>Promise<SendResult>;now?:()=>number;adminTo:string;contact:string;siteUrl:string;mailDomain:string};
// One e-mail is claimed at a time, five at most, none after 20 seconds: a server stopped in between leaves at most one e-mail unsure,
// never those it had not begun.
export const OUTBOX_MAX=5,OUTBOX_MS=20_000;

// Refused by the mail server's sign-in: nothing left, and it will not be better in five minutes.
const AUTH_WAIT=3600;
type Finish={result:'SENT'|'RETRY'|'FAILED'|'UNCERTAIN';code:string|null;wait?:number};
const code=(c:string)=>/^[A-Z0-9_]{2,60}$/.test(c)?c:'UNKNOWN';
function finished(r:SendResult):Finish{
 if(r.kind==='SENT')return {result:'SENT',code:null};
 if(r.kind==='RETRY')return {result:'RETRY',code:code(r.code),wait:r.retryAfterSeconds};
 if(r.kind==='AUTH')return {result:'RETRY',code:code(r.code),wait:AUTH_WAIT};
 return {result:r.kind==='UNCERTAIN'?'UNCERTAIN':'FAILED',code:code(r.code)};
}

export async function sendWatchMails(d:OutboxDeps):Promise<{sent:number;later:number;lost:number}>{
 const now=d.now??Date.now,start=now();
 const out={sent:0,later:0,lost:0};
 for(let i=0;i<OUTBOX_MAX&&now()-start<OUTBOX_MS;i++){
  const owed=await d.rpc('claim_watch_mails',{p_limit:1}) as OwedMail[];
  const m=Array.isArray(owed)?owed[0]:undefined;if(!m)break;
  let f:Finish;
  try{
   const to=!WATCH_MAIL_KINDS.includes(m.kind)?null:m.kind==='CUSTOMER_ACTIVE'?(m.owner_user_id?await d.addressOf(m.owner_user_id):null):d.adminTo;
   if(!to)f={result:'FAILED',code:'NO_ADDRESS'};
   else{
    const mail=watchMail(m,d.siteUrl,d.contact);
    // The same identifier for every try of the same e-mail.
    const sending={to,...mail,replyTo:d.contact,transactional:true,messageId:`<watch-mail-${m.id}@${d.mailDomain}>`};
    f=finished(await d.send(sending).catch(():SendResult=>({kind:'UNCERTAIN',code:'SEND_FAILED'})));
   }
  }catch{f={result:'RETRY',code:'NOT_READY',wait:900}}
  if(f.result==='SENT')out.sent++;else if(f.result==='RETRY')out.later++;else out.lost++;
  // Not written down: the row stays claimed and becomes « perhaps sent » after ten minutes. Never a second message.
  await d.rpc('finish_watch_mail',{p_id:m.id,p_result:f.result,p_code:f.code,p_retry_seconds:f.wait??900}).catch(()=>{});
  // The mail server does not answer, or refuses the sign-in: the others wait for the next time, untouched.
  if(f.result==='RETRY'&&!/^(SMTP_\d+|NOT_READY)$/.test(f.code??''))break;
 }
 return out;
}
