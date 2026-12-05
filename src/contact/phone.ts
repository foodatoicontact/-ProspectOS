// PR B2, time 1 — the company's telephone from its OWN official site (owner decisions, 5 Dec. 2026). Server only.
// - Only the site on the prospect's record, through the safe reader (https/http public hosts only, robots.txt respected,
//   bounded size and time, no redirect to another registrable domain): the home page, its « contact » page and its
//   « mentions légales » page — 3 pages at most, all on the company's domain.
// - Numbers: `tel:` links and the `telephone` of the page's structured data (schema.org JSON-LD, never a Person).
//   French numbers only, premium-rate 089x refused; the structured data first, then the most frequent link; 2 at most.
//   A mobile (06/07) is shown too — the company publishes it on its own site for that — with its own mention.
// - Same company, same place: a number is shown only if the pages carry the company's SIREN, or its name AND the head
//   office's commune or postal code from the register. Otherwise « aucun numéro sûr trouvé ».
// - Nothing is kept: the pages and the numbers live in this request only (src/contact/phone-api.ts never logs them).
import {comparableName,namesOf,type SireneCompany} from '../discovery/public-records.ts';
import {normText} from '../discovery/strategies/icp-intents.ts';
import {registrableDomainOf} from '../discovery/safe-fetch.ts';

export type FoundPhone={number:string;display:string;mobile:boolean;source_url:string};
export type SitePhoneResult={status:'FOUND';phones:FoundPhone[]}|{status:'NOT_FOUND';reason:'NO_WEBSITE'|'UNREADABLE'|'NO_NUMBER'|'IDENTITY_UNCONFIRMED'};
export type PageFetcher=(url:string,policy:{allowedHosts:string[];registrableDomain:string})=>Promise<{url:string;html:string}>;
export const MAX_PAGES=3,MAX_PHONES=2;

// « +33 (0)1 23 45 67 89 », « 0033 1… », « 01.23.45.67.89 » → « 0123456789 »; anything else (foreign, short, premium) → null.
export function normalizeFrenchPhone(raw:string):string|null{
 let d=raw.replace(/\(0\)/g,'').replace(/[^\d+]/g,'');
 if(d.startsWith('+33'))d='0'+d.slice(3);else if(d.startsWith('0033'))d='0'+d.slice(4);
 if(!/^0[1-9]\d{8}$/.test(d))return null;
 if(/^089/.test(d))return null;// premium rate (0890–0899)
 return d;
}
// « https://wa.me/33612345678 », « wa.me/+33… », « api.whatsapp.com/send?phone=0612… », « …phone=612345678 » → « 0612345678 ».
export function whatsappNumber(link:string):string|null{
 const m=link.match(/^(?:https?:\/\/)?(?:www\.)?(?:wa\.me\/|(?:api\.whatsapp\.com\/send\/?|whatsapp:\/\/send\/?)\?(?:[^\s"'<>&]*&)*phone=)(?:\+|%2[Bb])?([0-9]{6,15})(?![0-9])/i);
 if(!m)return null;let d=m[1];
 if(d.startsWith('33'))d='0'+d.slice(2);else if(/^[1-9]\d{8}$/.test(d))d='0'+d;
 return normalizeFrenchPhone(d);
}
export const displayPhone=(n:string)=>n.replace(/(\d{2})(?=\d)/g,'$1 ').trim();
export const isMobile=(n:string)=>/^0[67]/.test(n);

const decode=(s:string)=>s.replace(/&amp;/g,'&').replace(/&#0*43;|&plus;/g,'+').replace(/%20/g,' ').replace(/&nbsp;|&#160;/g,' ');
// The numbers a page publishes: JSON-LD `telephone` (not a Person's) first, then each `tel:` link (counted).
export function phonesOf(html:string):{structured:string[];links:Map<string,number>}{
 const structured:string[]=[];const links=new Map<string,number>();
 for(const m of html.matchAll(/<script[^>]*type=["']application\/ld\+json["'][^>]*>([\s\S]*?)<\/script>/gi)){
  let data:unknown;try{data=JSON.parse(m[1])}catch{continue}
  const visit=(v:unknown,depth:number)=>{
   if(depth>6||!v||typeof v!=='object')return;
   if(Array.isArray(v)){for(const x of v)visit(x,depth+1);return}
   const o=v as Record<string,unknown>;const type=String(o['@type']??'');
   if(/^Person$/i.test(type))return;
   for(const t of [o.telephone].flat())if(typeof t==='string'){const n=normalizeFrenchPhone(t);if(n&&!structured.includes(n))structured.push(n)}
   for(const [k,x] of Object.entries(o))if(k!=='telephone')visit(x,depth+1);
  };
  visit(data,0);
 }
 for(const m of html.matchAll(/href\s*=\s*["']\s*tel:([^"']{4,40})["']/gi)){const n=normalizeFrenchPhone(decode(m[1]));if(n)links.set(n,(links.get(n)??0)+1)}
 // A WhatsApp link with a number (wa.me/33…, api.whatsapp.com/send?phone=…) is the company's number too (owner decision,
 // 5 Dec. 2026): it is read here, on request, like a `tel:` link — and masked anywhere it would be stored (066).
 for(const m of html.matchAll(/href\s*=\s*["']([^"']{8,300})["']/gi)){const n=whatsappNumber(decode(m[1]));if(n)links.set(n,(links.get(n)??0)+1)}
 return {structured,links};
}

// Links of the home page to its contact and legal pages, on the same host only.
export function companyPages(html:string,base:string):string[]{
 const home=new URL(base);const out:string[]=[];
 const pick=(re:RegExp)=>{
  for(const m of html.matchAll(/<a\b[^>]*href\s*=\s*["']([^"'#]+)["'][^>]*>([\s\S]*?)<\/a>/gi)){
   const text=normText(m[2].replace(/<[^>]+>/g,' '));let u:URL;try{u=new URL(decode(m[1]),home)}catch{continue}
   if(u.host!==home.host||!/^https?:$/.test(u.protocol))continue;
   // A link to the privacy policy is not the legal notice (seen on real sites during C0).
   if(re.test(`${text} ${normText(u.pathname)}`)&&!/confidentialite|privacy|cookies|rgpd/.test(normText(u.pathname))){const s=u.href.split('#')[0];if(!out.includes(s)&&s!==home.href)out.push(s);return}
  }
 };
 pick(/\bcontact/);pick(/mentions[\s-]*legales|informations[\s-]*legales/);
 return out;
}

const text=(html:string)=>normText(html.replace(/<script[\s\S]*?<\/script>|<style[\s\S]*?<\/style>/gi,' ').replace(/<[^>]+>/g,' ').replace(/&nbsp;|&#160;/g,' '));
// Same company (SIREN, or name) and same place (head office's commune or postal code), read on the company's own pages.
export function sameCompany(pagesHtml:string[],company:SireneCompany):boolean{
 const all=pagesHtml.map(text).join(' ');
 const digits=all.replace(/[\s.]/g,'');
 if(digits.includes(company.siren))return true;
 const flat=` ${comparableName(all)} `;
 const named=namesOf(company).some(n=>n.length>=3&&flat.includes(` ${n} `));
 if(!named)return false;
 const commune=comparableName(company.siege?.libelle_commune??'');const cp=(company.siege?.code_postal??'').trim();
 return (commune.length>=2&&flat.includes(` ${commune} `))||(/^\d{5}$/.test(cp)&&all.includes(cp));
}

export async function lookupSitePhone(website:string|null|undefined,company:SireneCompany,fetchPage:PageFetcher):Promise<SitePhoneResult>{
 let home:URL;try{home=new URL(String(website??''));if(!/^https?:$/.test(home.protocol))throw 0}catch{return {status:'NOT_FOUND',reason:'NO_WEBSITE'}}
 const domain=registrableDomainOf(home.hostname);if(!domain)return {status:'NOT_FOUND',reason:'NO_WEBSITE'};
 const bare=home.hostname.replace(/^www\./,'');const policy={allowedHosts:[bare,`www.${bare}`],registrableDomain:domain};
 const pages:{url:string;html:string}[]=[];
 try{pages.push(await fetchPage(home.href,policy))}catch{return {status:'NOT_FOUND',reason:'UNREADABLE'}}
 for(const u of companyPages(pages[0].html,pages[0].url).slice(0,MAX_PAGES-1)){try{pages.push(await fetchPage(u,policy))}catch{/* that page only */}}
 const structured:{n:string;url:string}[]=[];const links=new Map<string,{count:number;url:string}>();
 for(const p of pages){const f=phonesOf(p.html);for(const n of f.structured)if(!structured.some(s=>s.n===n))structured.push({n,url:p.url});
  for(const [n,c] of f.links){const was=links.get(n);links.set(n,{count:(was?.count??0)+c,url:was?.url??p.url})}}
 const ranked=[...structured.map(s=>({n:s.n,url:s.url})),...[...links.entries()].sort((a,b)=>b[1].count-a[1].count).map(([n,v])=>({n,url:v.url}))];
 const unique=ranked.filter((r,i)=>ranked.findIndex(x=>x.n===r.n)===i).slice(0,MAX_PHONES);
 if(!unique.length)return {status:'NOT_FOUND',reason:'NO_NUMBER'};
 if(!sameCompany(pages.map(p=>p.html),company))return {status:'NOT_FOUND',reason:'IDENTITY_UNCONFIRMED'};
 return {status:'FOUND',phones:unique.map(r=>({number:r.n,display:displayPhone(r.n),mobile:isMobile(r.n),source_url:r.url}))};
}
