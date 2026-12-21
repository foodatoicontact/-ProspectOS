// Day-6 reminder of the watch trial (migration 093). One e-mail only, never a follow-up, never to demo projects nor to
// internal or test accounts (claim_trial_day6 filters them with measured_org and digest_excluded_at). The unsubscribe link
// is signed with its own purpose, so a morning-recap link can never unsubscribe from this e-mail and conversely.
// Sending needs TRIAL_REMINDER_ENABLED, the signing secret (MORNING_DIGEST_SECRET) and SMTP: all three, or nothing is claimed.
import {createHmac,timingSafeEqual} from 'node:crypto';
import {smtpConfig} from '../mail/config.ts';
import type {MailTransport} from '../mail/transport.ts';
import {priceShown,watchCta} from './model.ts';
type Env=Record<string,string|undefined>;
const on=(v:string|undefined)=>['1','true','yes','on'].includes(String(v??'').trim().toLowerCase());
export const reminderSecret=(env:Env)=>{const s=env.MORNING_DIGEST_SECRET??'';return s.length>=32?s:null};
export const trialReminderAvailable=(env:Env)=>on(env.TRIAL_REMINDER_ENABLED)&&!!reminderSecret(env)&&!!smtpConfig(env);
const UUID=/^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;
export function reminderToken(secret:string,userId:string){return createHmac('sha256',secret).update(`trial-day6:unsubscribe:${userId.toLowerCase()}`).digest('base64url').slice(0,32)}
export function verifyReminderUnsubscribe(secret:string|null,userId:unknown,token:unknown):string|null{
 if(!secret||typeof userId!=='string'||!UUID.test(userId)||typeof token!=='string'||!/^[A-Za-z0-9_-]{32}$/.test(token))return null;
 const a=Buffer.from(reminderToken(secret,userId)),b=Buffer.from(token);
 return a.length===b.length&&timingSafeEqual(a,b)?userId.toLowerCase():null;
}
export const REMINDER_UNSUBSCRIBE_PATH='/api/public/essai/desabonnement';
export const reminderUnsubscribeUrl=(site:string,secret:string,userId:string)=>`${site}${REMINDER_UNSUBSCRIBE_PATH}?u=${encodeURIComponent(userId)}&t=${reminderToken(secret,userId)}`;
export type Day6Claim={organization_id:string;user_id:string;email:string;expires_at:string;departments:string[]};
// Owner decision (20 Dec. 2026): the watch first, at 179 € per month per region only where the region is open to sale;
// Solo and Pro as the option for those who prefer to search themselves. No long dash.
export function day6Mail(c:Day6Claim,read:readonly string[],site:string,unsubscribe:string){
 const price=priceShown(c.departments,read);
 const dep=c.departments[0];
 const demo=`${site}/demande-veille${dep?`?departement=${encodeURIComponent(dep)}`:''}`;
 const lines=['Bonjour,','','Votre essai de ProspectOS se termine dans 2 jours.','',
  price?'Pour continuer à recevoir chaque lundi les entreprises à appeler dans votre zone : la veille, 179 € par mois par région, sans engagement.'
   :'Pour continuer à recevoir chaque lundi les entreprises à appeler dans votre zone : la veille.',
  `${watchCta(c.departments,read)} : ${demo}`,'',
  `Je préfère chercher moi-même : Solo ou Pro, à partir de 49 € par mois : ${site}/tarifs`,'',
  `Vos entreprises de la zone : ${site}/app#aujourdhui`,'',
  'Vos entreprises, leurs sources et vos statuts sont conservés après l’essai.','',
  `Vous ne recevrez pas d’autre e-mail sur cet essai. Pour ne plus recevoir ce type de message : ${unsubscribe}`];
 return {subject:'Votre essai se termine dans 2 jours',text:lines.join('\n'),price};
}
export type ReminderDeps={rpc:(name:string,args:Record<string,unknown>)=>Promise<unknown>;transport:()=>Promise<MailTransport>;secret:string;site:string;
 read:readonly string[];messageDomain:string;now:()=>Date;log?:(e:Record<string,unknown>)=>void};
export async function runTrialDay6(d:ReminderDeps,limit=50){
 const claims=((await d.rpc('claim_trial_day6',{p_limit:limit}))??[]) as Day6Claim[];
 const out={claimed:claims.length,sent:0,failed:0};
 if(!claims.length)return out;
 const t=await d.transport();
 try{for(const c of claims){
  const mail=day6Mail({...c,departments:Array.isArray(c.departments)?c.departments.map(String):[]},d.read,d.site,reminderUnsubscribeUrl(d.site,d.secret,c.user_id));
  const unsubscribeUrl=reminderUnsubscribeUrl(d.site,d.secret,c.user_id);
  const r=await t.send({to:c.email,subject:mail.subject,text:mail.text,messageId:`<trial-day6.${c.organization_id}.${d.now().getTime()}@${d.messageDomain}>`,unsubscribeUrl});
  const sent=r.kind==='SENT';sent?out.sent++:out.failed++;
  await d.rpc('finish_trial_day6',{p_org:c.organization_id,p_sent:sent});
 }}finally{await t.close()}
 d.log?.({event:'trial_day6',...out});
 return out;
}
