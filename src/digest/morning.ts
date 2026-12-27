// Morning recap email (migration 040). Pure: configuration, the signed unsubscribe link, the start of the day in Paris,
// and the plain-text email. The cron route (app/api/cron/morning-digest) claims the subscribers and sends; the account
// route (src/digest/api.ts) stores each member's own choice; the public unsubscribe route checks the link.
// What the email says is what the database holds: new PENDING_REVIEW signals with their official source, never a
// verdict, never a contact detail, never a person's data. Nothing is sent to someone who did not enable it.
import {moveSentence,type Move} from '../transfer-origin/format.ts';
import type {LeadLines} from '../transfer-origin/lead.ts';
import {createHmac,timingSafeEqual} from 'node:crypto';
import {smtpConfig,type Env} from '../mail/config.ts';
import {isCreationNotice,isOfficialNotice} from '../domain/creation-notice.ts';

const on=(v:string|undefined)=>{const x=(v??'').trim().toLowerCase();return x==='true'||x==='1'};
// The secret that signs unsubscribe links: at least 32 characters, or the feature is off.
export const digestSecret=(env:Env)=>{const s=env.MORNING_DIGEST_SECRET??'';return s.length>=32?s:null};
// Sending needs the flag, the signing secret and a complete SMTP configuration — all three, or no code path sends.
export const morningDigestAvailable=(env:Env)=>on(env.MORNING_DIGEST_ENABLED)&&!!digestSecret(env)&&!!smtpConfig(env);

const UUID=/^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;
export function unsubscribeToken(secret:string,userId:string):string{
 return createHmac('sha256',secret).update(`morning-digest:unsubscribe:${userId.toLowerCase()}`).digest('base64url').slice(0,32);
}
export function verifyUnsubscribe(secret:string|null,userId:unknown,token:unknown):string|null{
 if(!secret||typeof userId!=='string'||!UUID.test(userId)||typeof token!=='string'||!/^[A-Za-z0-9_-]{32}$/.test(token))return null;
 const a=Buffer.from(unsubscribeToken(secret,userId)),b=Buffer.from(token);
 return a.length===b.length&&timingSafeEqual(a,b)?userId.toLowerCase():null;
}
export const UNSUBSCRIBE_PATH='/api/public/recap/desabonnement';
export const unsubscribeUrl=(siteUrl:string,secret:string,userId:string)=>`${siteUrl}${UNSUBSCRIBE_PATH}?u=${encodeURIComponent(userId)}&t=${unsubscribeToken(secret,userId)}`;

// Midnight in Paris today, as an instant: a subscriber is claimed once per Paris day.
export function parisDayStart(now:Date):Date{
 const parts=Object.fromEntries(new Intl.DateTimeFormat('en-GB',{timeZone:'Europe/Paris',year:'numeric',month:'2-digit',day:'2-digit',hour:'2-digit',minute:'2-digit',second:'2-digit',hourCycle:'h23'})
  .formatToParts(now).filter(p=>p.type!=='literal').map(p=>[p.type,Number(p.value)]));
 const asUtc=Date.UTC(parts.year!,parts.month!-1,parts.day!,parts.hour!,parts.minute!,parts.second!);
 const offset=asUtc-Math.floor(now.getTime()/1000)*1000;
 return new Date(Date.UTC(parts.year!,parts.month!-1,parts.day!)-offset);
}

// move: a head-office move's former and new place (migration 079), said with the app's own sentence (one formatter).
export type DigestSignal={project_name:string;prospect_name:string;signal_type:string;title:string;excerpt:string;source_url:string;published_at:string|null;move?:Move;
 // lead: the event's own words (src/transfer-origin/lead.ts), the very ones of the Today card. confirmed (owner decision,
 // 22 Dec. 2026): the verification CONFIRMED this very notice — only then is the company said « à appeler ».
 signal_id?:string;lead?:LeadLines;confirmed?:boolean;age?:string;
 // address_flag (A, migration 086): the notice's address is a group's administrative move or a probable domiciliation.
 // address_unread: that reading failed. company_key: the company's SIREN, or its record without one (src/digest/prospectable.ts).
 address_flag?:'GROUP'|'DOMICILIATION';address_unread?:boolean;company_key?:string};
// One line, no control characters: the subject and every value stay single-line text (no header injection).
const line=(v:unknown,max:number)=>typeof v==='string'?v.replace(/[\u0000-\u001f\u007f\u2028\u2029]+/g,' ').replace(/\s+/g,' ').trim().slice(0,max):'';
const safeUrl=(v:string)=>/^https?:\/\/[^\s]+$/.test(v)?v:'';

// Owner decision (22 Dec. 2026, audit of the screens): the recap reads like the record — « N entreprises à appeler aujourd'hui »,
// then three lines per company: the event and when, why to call, the official notice. No internal word (« signal »), no raw quote
// of the notice (its link is there). A company is « à appeler » only when its event was confirmed and its new address is a real one;
// the others come after, « à regarder ensuite », and the subject never counts them as companies to call.
export const MAX_SIGNALS_IN_EMAIL=15;
const official=(s:DigestSignal)=>isOfficialNotice(s.source_url);
const toCall=(s:DigestSignal)=>!!s.confirmed&&!s.address_flag&&!s.address_unread;
const company=(s:DigestSignal)=>s.company_key||`${line(s.project_name,80)}\u0000${line(s.prospect_name,120).toLowerCase()}`;
const companies=(n:number)=>`${n} entreprise${n>1?'s':''}`;
// The heads of the official register that say nothing to a reader (« Modifications diverses »), and every page outside it (its
// title may name a person): the kind of news in plain words instead.
const KIND:Record<string,string>={hiring_role:'Recrutement',leadership_change:'Changement de dirigeant',funding:'Augmentation de capital',acquisition:'Vente ou reprise d’un fonds',
 new_site:'Nouvelle implantation',expansion:'Développement',product_launch:'Lancement',partnership:'Partenariat',certification:'Certification',tech_change:'Changement d’outil',
 public_contract_won:'Marché public remporté',headcount_growth:'Croissance des effectifs',incident_cyber:'Incident',event:'Événement'};
const VAGUE=/^(modifications? diverses?|ventes? et cessions?|cr[ée]ations?|immatriculations?|annonce bodacc|annonce publiée au bodacc)$/i;
function officialHead(title:string):string|null{
 const head=title.split(' — ')[0]!.replace(/ \(BODACC [A-C]\)$/i,'');
 return !head||VAGUE.test(head)?null:head.replace(/ publiée? au BODACC$/i,'');
}
// Owner decision (27 Dec. 2026): « Création » is said of an official creation notice only, never of a page of a website; a
// « Modifications » notice of that kind is a change of the head office's address (src/signals/providers/bodacc.ts).
const kindOf=(s:DigestSignal)=>isCreationNotice(s)?'Création d’entreprise':official(s)&&s.signal_type==='new_site'&&/^modification/i.test(s.title)?'Changement d’adresse':KIND[s.signal_type];
// What happened, in a few words: the confirmed event as the card says it, else the notice's own head, else the kind of news.
function eventOf(s:DigestSignal):string{
 const said=s.lead?.move??(s.move?moveSentence(s.move):null);
 if(said)return line(said,200);
 const what=s.lead?.event??(official(s)?officialHead(line(s.title,200)):null)??kindOf(s)??'Actualité';
 return [line(what,200),s.age].filter(Boolean).join(' · ');
}
export function digestEmail(signals:readonly DigestSignal[],o:{siteUrl:string;unsubscribe:string;contact:string}):{subject:string;text:string}|null{
 const usable=signals.filter(s=>safeUrl(s.source_url)),seen=new Set<string>();
 // One block per company, those to call first; a company announced twice, or followed in two projects, is said once.
 const all=[...usable.filter(toCall),...usable.filter(s=>!toCall(s))].filter(s=>!seen.has(company(s))&&!!seen.add(company(s)));
 if(!all.length)return null;// nothing new: no email
 const shown=all.slice(0,MAX_SIGNALS_IN_EMAIL),call=all.filter(toCall).length,rest=all.length-shown.length;
 const projects=(s:DigestSignal)=>[...new Set(usable.filter(x=>company(x)===company(s)).map(x=>line(x.project_name,80)))];
 const several=new Set(shown.flatMap(projects)).size>1;
 const block=(s:DigestSignal,i:number)=>[`${i+1}. ${line(s.prospect_name,120)}${several?` (${projects(s).join(', ')})`:''} · ${eventOf(s)}`,
  ...(s.lead?.whyNow?[`   ${line(s.lead.whyNow,400)}`]:[]),
  `   ${official(s)?'Voir l’annonce':'Voir la source'} : ${safeUrl(s.source_url)}`,''];
 const first=shown.filter(toCall),then=shown.filter(s=>!toCall(s)),left=call-first.length,look=rest-left;
 const others=(n:number,what:string)=>`${n} autre${n>1?'s':''}${what}`;
 const text=[
  'Bonjour,',
  '',
  ...(first.length?[`Voici ${call===1?'l’entreprise':left?`${first.length} des ${call} entreprises`:`les ${call} entreprises`} à appeler aujourd’hui, et pourquoi maintenant.`,'',...first.flatMap(block)]:[]),
  ...(then.length?[first.length?'À regarder ensuite : ouvrez l’annonce avant d’appeler.':`${companies(all.length)} à regarder : ouvrez l’annonce avant d’appeler.`,'',...then.flatMap((s,i)=>block(s,first.length+i))]:[]),
  ...(rest?[`Et ${call?[left?others(left,' à appeler'):'',look?others(look,' à regarder'):''].filter(Boolean).join(' et '):others(rest,'')} dans ProspectOS.`,'']:[]),
  `Les ouvrir dans ProspectOS : ${o.siteUrl}/`,
  '',
  '—',
  'Vous recevez ce récap parce que vous l’avez activé dans ProspectOS (écran « Aujourd’hui »). Pas d’email les jours sans nouveauté.',
  `Ne plus le recevoir, en un clic : ${o.unsubscribe}`,
  `ProspectOS · ${o.contact}`,
 ].join('\n');
 return {subject:`${companies(call||all.length)} à ${call?'appeler':'regarder'} aujourd’hui`,text};
}
