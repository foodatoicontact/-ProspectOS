import {randomUUID} from 'node:crypto';
import {after} from 'next/server';
import {PROSPECT_REQUEST_TO,createThrottle,cleanLine} from '../../../../src/domain/prospect-request';
import {RENCONTRE_RULE,RENCONTRE_THANKS,parseRencontre,rencontreMap,rencontreRow} from '../../../../src/domain/rencontre';
import {smtpConfig} from '../../../../src/mail/config';
import {createAdminClient} from '../../../../src/server/admin-client';
import {hitForAddress} from '../../../../src/server/rate-limit';
import {smtpTransportFrom} from '../../../../src/mail/transport';
import {sendPendingPush,COCKPIT_URL} from '../../../../src/cockpit/dispatch';

// « On s'est rencontrés à Toulouse » (src/domain/rencontre.ts, owner request of 2 Jan. 2027). Stored like a quote request, with the same
// protections (same-origin posts only, small bodies, a trap for robots, a shared limit): only the limit is wider, 60 an hour for one
// connection, because a whole room shares the same Wi-Fi. The person gets the answer as soon as the request is stored; the owner is told
// right after (a push without personal data, and a short notice to ProspectOS's own mailbox). Nothing is ever sent to the person.
// The same route answers the plain HTML form, for a phone that sends it before the page's script is there.
export const dynamic='force-dynamic';
export const runtime='nodejs';
const throttle=createThrottle({max:RENCONTRE_RULE.limit,windowMs:RENCONTRE_RULE.windowSeconds*1000});
const json=(status:number,body:Record<string,unknown>)=>new Response(JSON.stringify(body),{status,headers:{'content-type':'application/json','cache-control':'no-store'}});
const HELP=`La demande n’a pas pu être envoyée. Revenez à la page précédente et réessayez, ou écrivez à ${PROSPECT_REQUEST_TO}.`;

export async function POST(request:Request){
 const plain=(request.headers.get('content-type')??'').startsWith('application/x-www-form-urlencoded');
 const refused=(status:number,error:string)=>plain?new Response(HELP,{status,headers:{'content-type':'text/plain; charset=utf-8','cache-control':'no-store'}}):json(status,{error});
 const done=(code:string)=>plain?new Response(null,{status:303,headers:{location:RENCONTRE_THANKS,'cache-control':'no-store'}}):json(200,{ok:true,map:rencontreMap(code)});
 const origin=request.headers.get('origin');
 const host=request.headers.get('host');
 try{if(!origin||!host||new URL(origin).host!==host)return refused(403,'FORBIDDEN')}catch{return refused(403,'FORBIDDEN')}
 const ip=(request.headers.get('x-forwarded-for')??'').split(',')[0]!.trim()||'unknown';
 if(!throttle(ip))return refused(429,'TOO_MANY_REQUESTS');
 let admin:ReturnType<typeof createAdminClient>;try{admin=createAdminClient()}catch{return refused(503,'UNAVAILABLE')}
 const shared=await (async()=>{try{return await hitForAddress((fn,args)=>admin.rpc(fn,args),RENCONTRE_RULE,ip,
  e=>console.warn(JSON.stringify(e)))}catch{return {allowed:true,retryAfter:0}}})();
 if(!shared.allowed)return refused(429,'TOO_MANY_REQUESTS');
 const raw=await request.text();
 if(raw.length>4000)return refused(413,'TOO_LARGE');
 let body:unknown;
 if(plain){const f=Object.fromEntries(new URLSearchParams(raw));body={...f,consent:f.consent==='on'}}
 else try{body=JSON.parse(raw)}catch{return refused(400,'INVALID_REQUEST')}
 const parsed=parseRencontre(body);
 if(!parsed.ok)return parsed.error==='SPAM'?done(''):refused(400,parsed.error);
 const r=parsed.request;
 const {error}=await admin.rpc('submit_contact_request',rencontreRow(r));
 if(error)return refused(503,'UNAVAILABLE');
 after(async()=>{
  await sendPendingPush(admin);
  // What was asked, not who asked: the name, the e-mail and the phone stay in the cockpit.
  const cfg=smtpConfig(process.env);if(!cfg)return;
  const transport=smtpTransportFrom(cfg,await import('nodemailer'));
  try{await transport.send({to:PROSPECT_REQUEST_TO,subject:cleanLine(`[ProspectOS] Rencontre : ${r.activity.slice(0,60)} · ${r.department.name} (${r.department.code})`,180),
   text:`Une personne rencontrée vient de remplir la page /rencontre.\n\nCe qu’elle vend : ${r.activity}\nDépartement : ${r.department.name} (${r.department.code})\n\nPromesse affichée : vous lui écrivez aujourd’hui.\nSon prénom et son adresse sont dans le cockpit : ${COCKPIT_URL}`,
   messageId:`<rencontre-${randomUUID()}@${cfg.fromEmail.split('@')[1]}>`})}catch{console.error(JSON.stringify({event:'rencontre_notice_failed'}))}finally{await transport.close()}
 });
 return done(r.department.code);
}
