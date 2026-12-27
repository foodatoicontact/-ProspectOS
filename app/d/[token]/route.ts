import {after} from 'next/server';
import {randomBytes,randomUUID} from 'node:crypto';
import {createAdminClient} from '../../../src/server/admin-client';
import {isDemoToken,demoTokenHash} from '../../../src/demo-share/token';
import {isPreviewBot,isPrefetch} from '../../../src/demo-share/bots';
import {createRateLimiter,clientKey} from '../../../src/demo-share/rate-limit';
import {DemoViewSchema,demoCompanies} from '../../../src/demo-share/view';
import {demoTargetView} from '../../../src/demo-share/target';
import {renderDemoPage,renderDemoUnavailable} from '../../../src/demo-share/page';
import {notifyFirstView} from '../../../src/demo-share/notify';
import {demoTodayView} from '../../../src/demo-share/today';
import {renderDemoTodayPage,demoTodayCtaPath} from '../../../src/demo-share/today-page';
import {demoListNow,demoTodayNow} from '../../../src/demo-share/prospectable';
import {registerFacts} from '../../../src/server/opposition';
import {boampWatchEnabled} from '../../../src/tenders/watch-api';
import {smtpConfig} from '../../../src/mail/config';
import {smtpTransportFrom} from '../../../src/mail/transport';
import {SITE_URL} from '../../../src/domain/seo';
// Public demo link (migration 042, src/demo-share): a read-only page of ONE project's companies, opened without an
// account by whoever holds the link. The token is checked on the server by its SHA-256, with expiry and revocation; an
// unknown, expired or revoked link gets the same neutral page. Nothing here accepts an action: GET and HEAD only.
// Loading the page changes nothing but the view counter, and link-preview robots are served without being counted.
export const runtime='nodejs';
export const dynamic='force-dynamic';
export const maxDuration=30;
// 30 pages a minute per address and server instance: far above a person reading, far below a scan.
const limiter=createRateLimiter({limit:30,windowMs:60000});
function html(body:string,status:number,nonce:string|null,extra:Record<string,string>={}){
 return new Response(body,{status,headers:{'content-type':'text/html; charset=utf-8','cache-control':'private, no-store','x-robots-tag':'noindex, nofollow, noarchive',
  'referrer-policy':'no-referrer','x-content-type-options':'nosniff','x-frame-options':'DENY',
  'content-security-policy':`default-src 'none'; style-src 'unsafe-inline'; ${nonce?`script-src 'nonce-${nonce}'; `:''}img-src 'self' data:; base-uri 'none'; form-action 'none'; frame-ancestors 'none'`,...extra}});
}
const unavailable=()=>html(renderDemoUnavailable('invalid'),404,null);

export async function GET(request:Request,context:{params:Promise<{token:string}>}){
 const limit=limiter.hit(clientKey(request.headers));
 if(!limit.allowed)return html(renderDemoUnavailable('busy'),429,null,{'retry-after':String(limit.retryAfterSeconds)});
 const {token}=await context.params;
 if(!isDemoToken(token))return unavailable();
 const hash=demoTokenHash(token);
 let admin;try{admin=createAdminClient()}catch{return html(renderDemoUnavailable('unavailable'),503,null)}
 // A link « Aujourd'hui » (migration 087): the project's Today, read-only. Checked by the database on every load (expiry,
 // revocation, kind) — a revoked link shows « Lien expiré ou invalide » at once: nothing is cached (no-store).
 const {data:today,error:todayError}=await admin.rpc('read_demo_today',{p_token_hash:hash,p_with_tenders:boampWatchEnabled(process.env)});
 if(todayError)return html(renderDemoUnavailable('unavailable'),503,null);
 // Owner request (25 Dec. 2026): the refusal of prospecting is checked again when the link is opened.
 const facts=registerFacts(()=>admin);
 let todayView:ReturnType<typeof demoTodayView>=null;
 try{if(today)todayView=demoTodayView(await demoTodayNow(admin,hash,today,facts))}catch{return html(renderDemoUnavailable('unavailable'),503,null)}
 if(today&&!todayView)return unavailable();
 let view:ReturnType<typeof DemoViewSchema.safeParse>|null=null;
 if(!todayView){
  const {data,error}=await admin.rpc('read_demo_share',{p_token_hash:hash});
  if(error)return html(renderDemoUnavailable('unavailable'),503,null);
  view=DemoViewSchema.safeParse(data);
  if(!data||!view.success)return unavailable();
  try{view={...view,data:await demoListNow(admin,hash,view.data,facts)}}catch{return html(renderDemoUnavailable('unavailable'),503,null)}
 }
 // A person opening the link: counted once per load, after the page is sent. A preview robot or a prefetch: not counted.
 if(!isPreviewBot(request.headers.get('user-agent'))&&!isPrefetch(request.headers)){
  after(async()=>{
   try{
    const {data:seen,error:countError}=await admin.rpc('record_demo_share_view',{p_token_hash:hash});
    if(countError||!seen?.first)return;
    const cfg=smtpConfig(process.env);
    const outcome=cfg?await notifyFirstView({to:seen.owner_email??null,projectName:seen.project_name??null,viewedAt:new Date(seen.viewed_at??Date.now()),siteUrl:SITE_URL,
     messageDomain:cfg.fromEmail.split('@')[1]!,transport:async()=>smtpTransportFrom(cfg,await import('nodemailer')),id:randomUUID}):'SKIPPED';
    console.info(JSON.stringify({event:'demo_share_first_view',notification:outcome}));
   }catch{/* the page was already served; a failed count never surfaces to the visitor */}
  });
 }
 if(todayView)return html(renderDemoTodayPage(todayView,{author:process.env.DEMO_SHARE_AUTHOR,ctaPath:demoTodayCtaPath(process.env)}),200,null);
 // « Votre cible », read-only (migration 077): the same token, checked again by the database (expired or revoked → null).
 // Counts only. Missing or failing: the page is served without this section, never an error for the visitor.
 let target=null;
 try{const {data:t,error:te}=await admin.rpc('read_demo_target',{p_token_hash:hash});if(!te)target=demoTargetView(t,{projectName:view!.data!.project.name,shown:demoCompanies(view!.data!)})}catch{/* section left out */}
 const nonce=randomBytes(16).toString('base64');
 return html(renderDemoPage(view!.data!,{token,nonce,author:process.env.DEMO_SHARE_AUTHOR,target}),200,nonce);
}
// HEAD answers the headers of the neutral page shape without reading or counting anything.
export async function HEAD(){return new Response(null,{status:200,headers:{'content-type':'text/html; charset=utf-8','cache-control':'private, no-store','x-robots-tag':'noindex, nofollow, noarchive'}})}
