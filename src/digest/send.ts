// Morning recap — one batch (app/api/cron/morning-digest). Claims today's subscribers (migration 040), reads each one's
// new signals, sends one email when there is something new, records the result. A failed send is not recorded as sent:
// the same signals are offered again the next morning. An SMTP authorization problem stops the batch at once.
import {randomUUID} from 'node:crypto';
import type {MailTransport} from '../mail/transport.ts';
import {digestEmail,parisDayStart,unsubscribeUrl,type DigestSignal} from './morning.ts';
import {noticeIdOf,type Move} from '../transfer-origin/format.ts';
import {leadLines,ageFr} from '../transfer-origin/lead.ts';
import type {LeadFact} from '../transfer-origin/facts.ts';
import {isAddressFlag} from '../nba/address-flags.ts';
import {ageInParisDays} from '../domain/paris-day.ts';
import {isCreationNotice} from '../domain/creation-notice.ts';
import type {Prospectable} from './prospectable.ts';

export type Rpc=(name:string,args:Record<string,unknown>)=>Promise<unknown>;
// A (owner decision, 12 Dec. 2026, migration 086): a move to a group's or a domiciliation's address comes last in the
// recap, its explanation in place of the « pourquoi maintenant » (the card's formatter). A failed read: the addresses are not
// known, so no company of this recap is said « à appeler ».
export async function withAddressFlags(rpc:Rpc,signals:DigestSignal[]):Promise<DigestSignal[]>{
 const ids=[...new Set(signals.map(s=>noticeIdOf(s.source_url)).filter((x):x is string=>!!x))];
 if(!ids.length)return signals;
 let map:Record<string,unknown>={};
 try{const m=await rpc('address_flags',{p_notice_ids:ids});if(m&&typeof m==='object'&&!Array.isArray(m))map=m as Record<string,unknown>}catch{return signals.map(s=>({...s,address_unread:true}))}
 const out=signals.map(s=>{const id=noticeIdOf(s.source_url);const f=id?map[id]:undefined;return isAddressFlag(f)?{...s,address_flag:f}:s});
 return [...out.filter(s=>!s.address_flag),...out.filter(s=>s.address_flag)];
}
type Claimed={user_id:string;email:string;since:string;claimed_at:string};
export type DigestSummary={claimed:number;sent:number;nothing_new:number;failed:number;stopped:string|null};
const EMAIL=/^[^\s@<>()",;:]+@[^\s@<>()",;:]+\.[a-z]{2,}$/i;

// B (owner decision, 12 Dec. 2026): a head-office move in the recap says where from, as on the card. Read-only, one call
// per recipient; a failure sends the recap as before (« a transféré son siège à … » is never invented, only omitted).
export async function withMoves(rpc:Rpc,signals:DigestSignal[]):Promise<DigestSignal[]>{
 const ids=[...new Set(signals.map(s=>noticeIdOf(s.source_url)).filter((x):x is string=>!!x))];
 if(!ids.length)return signals;
 let map:Record<string,Move>={};
 try{const m=await rpc('transfer_origins',{p_notice_ids:ids});if(m&&typeof m==='object'&&!Array.isArray(m))map=m as Record<string,Move>}catch{/* recap unchanged */}
 return signals.map(s=>{const id=noticeIdOf(s.source_url);const m=id?map[id]:undefined;return m?{...s,move:m}:s});
}

// B (owner decision, 12 Dec. 2026): the recap says a company's event with the card's own formatter. facts reads the proofs, the
// confirmations and the watch profile already stored (server read, the signals chosen for this member only); a failure, or no
// reader, sends the recap as before. Owner decision (22 Dec. 2026): a creation and a repreneur's purchase say why to call too,
// once the verification CONFIRMED that very notice — never guessed from its title.
export type DigestFacts=(items:{signal_id:string;notice_id:string}[])=>Promise<Record<string,LeadFact>>;
const EVENT_LABEL:Record<string,string>={TRANSFERT:'Transfert de siège',REPRISE:'Reprise d’un fonds de commerce',CREATION:'Création d’entreprise'};
export async function withLeads(facts:DigestFacts|undefined,signals:DigestSignal[],now:Date):Promise<DigestSignal[]>{
 const aged=signals.map(s=>{const d=ageInParisDays(s.published_at,now);return d===null?s:{...s,age:ageFr(d)}});
 const items=aged.flatMap(s=>{const n=s.signal_id?noticeIdOf(s.source_url):null;return n?[{signal_id:s.signal_id!,notice_id:n}]:[]});
 if(!facts||!items.length)return aged;
 let f:Record<string,LeadFact>={};try{f=await facts(items)}catch{return aged}
 return aged.map(s=>{
  const x=s.signal_id?f[s.signal_id]:undefined,confirmed=x?.event&&EVENT_LABEL[x.event]?x.event:null;
  // A move's places are read from the notices themselves (079); its card has always said them, confirmed or not.
  // An official creation notice says its trade's reason too (owner decision, 27 Dec. 2026); « à appeler » still needs the verification.
  const event=confirmed??(s.move?'TRANSFERT':isCreationNotice(s)?'CREATION':null);if(!event)return s;
  const move=event==='TRANSFERT'?s.move??null:null;
  return {...s,...(confirmed?{confirmed:true}:{}),lead:leadLines({name:s.prospect_name,eventLabel:EVENT_LABEL[event]!,naf:x?.naf??null,move,ageDays:ageInParisDays(s.published_at,now),
   tradeKey:x?.trade_key??null,eventKey:event,verifiedAt:x?.verified_at??null,addressFlag:s.address_flag??null})};
 });
}

// prospectable (owner request, 25 Dec. 2026): the refusal of prospecting checked again just before the e-mail is written. A check
// that fails sends nothing and records nothing: the same signals are offered again the next morning.
export async function runMorningDigest(d:{rpc:Rpc;facts?:DigestFacts;prospectable?:Prospectable;transport:()=>Promise<MailTransport>;secret:string;siteUrl:string;contact:string;messageDomain:string;
 now:()=>Date;batch?:number;budgetMs?:number;log?:(e:Record<string,string|number|null>)=>void}):Promise<DigestSummary>{
 const started=Date.now(),budget=d.budgetMs??45000;
 const claimed=await d.rpc('claim_morning_digests',{p_limit:d.batch??50,p_day_start:parisDayStart(d.now()).toISOString()}) as Claimed[]|null;
 const rows=Array.isArray(claimed)?claimed:[];
 const summary:DigestSummary={claimed:rows.length,sent:0,nothing_new:0,failed:0,stopped:null};
 if(!rows.length)return summary;
 let transport:MailTransport|null=null;
 try{
  for(const r of rows){
   if(Date.now()-started>=budget){summary.stopped='TIME_BUDGET_REACHED';break}
   let fresh=(await d.rpc('morning_digest_signals',{p_user:r.user_id,p_since:r.since,p_limit:30}) as DigestSignal[]|null)??[];
   if(d.prospectable&&fresh.length)try{fresh=await d.prospectable(fresh)}catch{summary.failed++;d.log?.({event:'morning_digest_check_failed'});continue}
   const signals=await withLeads(d.facts,await withAddressFlags(d.rpc,await withMoves(d.rpc,fresh)),d.now());
   const mail=EMAIL.test(r.email)?digestEmail(signals,{siteUrl:d.siteUrl,unsubscribe:unsubscribeUrl(d.siteUrl,d.secret,r.user_id),contact:d.contact}):null;
   // Nothing new (or no usable address): checked, no email.
   if(!mail){await d.rpc('mark_morning_digest',{p_user:r.user_id,p_checked_at:r.claimed_at,p_sent:false});summary.nothing_new++;continue}
   transport??=await d.transport();
   const res=await transport.send({to:r.email,subject:mail.subject,text:mail.text,messageId:`<recap-${randomUUID()}@${d.messageDomain}>`,unsubscribeUrl:unsubscribeUrl(d.siteUrl,d.secret,r.user_id)});
   if(res.kind==='SENT'){await d.rpc('mark_morning_digest',{p_user:r.user_id,p_checked_at:r.claimed_at,p_sent:true});summary.sent++;continue}
   summary.failed++;d.log?.({event:'morning_digest_send_failed',kind:res.kind,code:'code' in res?res.code:null});
   if(res.kind==='AUTH'){summary.stopped='SMTP_AUTH';break}
  }
 }finally{await transport?.close()}
 return summary;
}
