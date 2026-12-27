// The client's own site, read once when the person gives its address (owner decisions of 23 Dec. 2026). Up to four pages: the
// home page, one « services / métiers / prestations » page it links to, and its legal notice (the company's number).
// Every protection of src/discovery/safe-fetch.ts is kept (public addresses only, robots.txt, same domain, no downgrade).
//  - 4 MB at most for the home page and 1.5 MB for each of the others (a heavier page is read up to there), 7 seconds for the
//    whole site (owner decision, 27 Dec. 2026; the answer itself comes within 10, src/onboarding/api.ts): the other pages are
//    asked together, and one that fails or comes too late is simply not read;
//  - one redirect to another public domain is followed, once, and that domain then goes through the same checks;
//  - the text of a site is data: it is compared with words, never run nor obeyed; nothing is stored.
import {createSafeFetch,registrableDomainOf,OutsideRedirect,type SafeFetchOptions} from '../discovery/safe-fetch.ts';
import {attribute,elements} from '../discovery/html-scan.ts';
import {isDirectorySite,legalNoticeLinks,pageText,type Page} from '../discovery/legal-notice.ts';

export const SITE_LIMITS=Object.freeze({homeBytes:4_000_000,pageBytes:1_500_000,homeMs:6_000,totalMs:7_000,redirects:3});
const MARGIN_MS=400;
export type SitePage=Page&{role:'home'|'services'|'legal'};
// What the recognition reads: without a role, the first page is the home page and the others are its legal notice.
export type ReadPage=Page&{role?:SitePage['role']};
type SafeFetch=ReturnType<typeof createSafeFetch>;

// The page that says what the company does, the most telling name first. Same domain, one page.
const SERVICE_NAMES=[/\bm[ée]tiers?\b/i,/\b(?:services?|prestations?)\b/i,/\bactivit[ée]s?\b/i,/\bexpertises?\b/i,/\bsavoir[- ]?faire\b/i,/\bsolutions?\b/i,/\b(?:offres?|produits?)\b/i];
const NOT_SERVICES=/recrut|emploi|carri|offre-d|actualit|blog|contact|mention|confidential|cookie|cgv|cgu|service-client|apres-vente|login|connexion|panier|\.(?:pdf|jpe?g|png|webp|zip|docx?)(?:$|\?)/i;
export function servicesLink(html:string,base:string):string|null{
 const here=new URL(base),domain=registrableDomainOf(here.hostname);let best:{rank:number;length:number;url:string}|null=null;
 for(const a of elements(html,'a')){
  const href=attribute(a.tag,'href');if(!href||href.includes('#'))continue;
  let u:URL;try{u=new URL(href,base)}catch{continue}
  if((u.protocol!=='https:'&&u.protocol!=='http:')||registrableDomainOf(u.hostname)!==domain)continue;
  u.hash='';if(here.protocol==='https:'&&!u.port)u.protocol='https:';if(u.pathname===here.pathname||u.pathname==='/')continue;
  const path=decodeSafe(u.pathname).replace(/[/_.-]+/g,' '),text=pageText(a.inner).trim();
  if(NOT_SERVICES.test(u.href)||text.length>60)continue;
  const rank=SERVICE_NAMES.findIndex(re=>re.test(path)||re.test(text));if(rank<0)continue;
  if(!best||rank<best.rank||(rank===best.rank&&u.pathname.length<best.length))best={rank,length:u.pathname.length,url:u.href};
 }
 return best?.url??null;
}
const decodeSafe=(s:string)=>{try{return decodeURIComponent(s)}catch{return s}};

export function siteReader(safeFetch:SafeFetch,now=Date.now){
 // ms: what is left for the answer; the site stops a little before, so that the pages already read are kept.
 return async(website:string,ms=Infinity):Promise<SitePage[]>=>{
  const end=now()+Math.min(SITE_LIMITS.totalMs,ms-MARGIN_MS);
  const policy=(domain:string,maxBytes:number=SITE_LIMITS.homeBytes):SafeFetchOptions=>({allowedHosts:[domain],registrableDomain:domain,forbidHttpsDowngrade:true,respectRobots:true,truncate:true,
   maxBytes,maxRedirects:SITE_LIMITS.redirects,timeoutMs:Math.max(1,Math.min(SITE_LIMITS.homeMs,end-now()))});
  const start=new URL(/^https?:\/\//i.test(website.trim())?website.trim():`https://${website.trim()}`);
  let domain=registrableDomainOf(start.hostname);if(!domain)return [];
  let home:{url:string;html:string};
  try{home=await safeFetch(start.href,{...policy(domain),reportOutsideRedirect:true})}
  catch(e){
   if(!(e instanceof OutsideRedirect))throw e;
   // Once only: a second redirect out of the new domain is refused by the ordinary policy.
   // A site that forwards to a directory (Pages Jaunes…) is a directory page: its company number is not the client's.
   domain=registrableDomainOf(new URL(e.target).hostname);if(!domain||isDirectorySite(e.target))throw e;
   home=await safeFetch(e.target,policy(domain));
  }
  const pages:SitePage[]=[{url:home.url,html:home.html,role:'home'}],asked=new Set([home.url]),legal=legalNoticeLinks(home.html,home.url);
  const wanted:[string|null|undefined,SitePage['role']][]=[[servicesLink(home.html,home.url),'services'],[legal[0]??new URL('/mentions-legales',home.url).href,'legal'],[legal[1],'legal']];
  const read=await Promise.all(wanted.map(async([url,role]):Promise<SitePage|null>=>{
   if(!url||asked.has(url)||end-now()<1000)return null;asked.add(url);
   try{const r=await safeFetch(url,policy(domain!,SITE_LIMITS.pageBytes));return {url:r.url,html:r.html,role}}catch{return null/* not read */}
  }));
  for(const p of read)if(p&&!pages.some(x=>x.url===p.url))pages.push(p);
  return pages;
 };
}

// The same site asked twice in ten minutes (the person picks its company among the candidates) is neither read nor cut up twice.
// In memory only, a few sites, their words and company numbers — never their pages; forgotten after ten minutes.
const KEEP_MS=600_000,KEEP=20;
const keyOf=(w:string)=>w.trim().toLowerCase().replace(/^https?:\/\//,'').replace(/\/+$/,'');
export function shortMemory<T>(now=Date.now){
 const recent=new Map<string,{at:number;value:T}>();
 const forget=()=>{for(const [k,v] of recent)if(now()-v.at>=KEEP_MS)recent.delete(k);while(recent.size>KEEP)recent.delete(recent.keys().next().value!)};
 return {size:()=>recent.size,known:(w:string)=>{forget();return recent.has(keyOf(w))},
  remember:async(w:string,read:()=>Promise<T|null>):Promise<T|null>=>{forget();const k=keyOf(w),hit=recent.get(k);if(hit)return hit.value;
   const value=await read();if(value!==null){recent.delete(k);recent.set(k,{at:now(),value});forget()}return value}};
}
