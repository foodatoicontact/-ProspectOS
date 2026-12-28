// D2 — Identifier une fiche par les mentions légales de son propre site (owner decision, 6 Dec. 2026).
// A prospect's SIREN is written automatically ONLY when two independent sources agree:
//  1. the prospect's own website publishes the number under a label (SIREN, SIRET, RCS, or an intra-community VAT number
//     whose FR key is valid), outside any hosting / web-agency block, with a valid Luhn key;
//  2. the register (API Recherche d'entreprises) knows that SIREN, as an ACTIVE company, whose name, acronym, sign or trade
//     name is EQUAL to the prospect's name once accents, case, punctuation and the legal form are removed.
// Anything else is a question to a person (candidates), never a guess:
//  - several different valid numbers matching the name → ambiguous;
//  - a number whose company has another name → candidate; a name that is only close → candidate;
//  - no number on the site → the name search's candidates (even an exact unique match is not automatic here).
// The register wins: a sole trader, an objection to prospecting, a non-diffusible or ceased company, or an unknown status
// excludes the prospect even when the legal notice agrees (src/domain/prospecting-consent.ts).
// Polite reading: the prospect's own registrable domain only, robots.txt respected, an identifying user agent
// (safe-fetch.ts), at most one request per second per host; the register under its rate limit, retried on 429.
// No personal data: an excluded company is reported by its reason only; no executive is read.
import {attribute,characterOf,elements,withoutBlocks,withoutTags} from './html-scan.ts';
import {lookup as dnsLookup} from 'node:dns/promises';
import {createSafeFetch,nativeRequest,registrableDomainOf} from './safe-fetch.ts';
import {comparableName,namesOf,resolveCompany,PublicRecordsError,SIRENE_SEARCH,SIREN,type SireneCompany,type RegistryCandidate} from './public-records.ts';
import {isOpposed,isSoleTrader} from '../domain/prospecting-consent.ts';

// Hosting and website-builder companies registered in France, read from the register itself (API Recherche
// d'entreprises, 6 Dec. 2026: name, head office and activity checked). Their number is never the prospect's.
// Hostinger, Wix, Squarespace, Webflow (Inc.), Vercel, Netlify, Infomaniak, Jimdo and Automattic have no French
// registration found: their foreign identifiers are not SIREN-shaped, and the hosting-block rule covers their mentions.
export const HOSTING_SIRENS:Readonly<Record<string,string>>=Object.freeze({
 '424761419':'OVH','510909807':'O2SWITCH','431303775':'IONOS SARL','423093459':'GANDI','433115904':'SCALEWAY',
 '851993683':'LIGNE WEB SERVICES (LWS)','443061841':'GOOGLE FRANCE','881721583':'GOOGLE CLOUD FRANCE',
 '831001334':'AMAZON WEB SERVICES EMEA SARL','824031090':'AMAZON DATA SERVICES FRANCE','902633577':'SHOPIFY COMMERCE FRANCE'});

// A number in a block about who hosts, built or designed the site is not the publisher's.
// Narrow on purpose: « hébergement » or « conception » alone can be the prospect's own trade (a hotel, a kitchen designer).
const PROVIDER=/h[eé]bergeur|h[eé]berg[eé]e?s? (?:par|chez)|h[eé]bergement\s*(?::|du site|web|internet)|r[eé]alisation\s*(?::|du site|par|web)|r[eé]alis[eé]e? par|conception\s*(?::|du site|par|et r[eé]alisation|graphique|web)|con[cç]ue? par|cr[eé]ation du site|site (?:internet |web )?(?:cr[eé][eé]|r[eé]alis[eé]|con[cç]u|d[eé]velopp[eé])|d[eé]velopp[eé]e? par|webmaster|web ?design|agence web|prestataire technique/gi;
const PUBLISHER=/[eé]diteur|[eé]dit[eé] par|propri[eé]taire du site|raison sociale|d[eé]nomination|(?:responsable|directeur|directrice) de (?:la )?publication/gi;
const CONTEXT=300;

export function luhn(digits:string):boolean{
 if(!/^\d+$/.test(digits))return false;
 let sum=0;for(let i=0;i<digits.length;i++){let d=Number(digits[digits.length-1-i]);if(i%2===1){d*=2;if(d>9)d-=9}sum+=d}
 return sum%10===0;
}
export const vatKey=(siren:string)=>(12+3*(Number(siren)%97))%97;
const validSiren=(s:string)=>SIREN.test(s)&&luhn(s)&&s!=='000000000';
// La Poste's establishments (SIREN 356000000) are the one documented exception to the SIRET key.
const validSiret=(s:string)=>/^\d{14}$/.test(s)&&validSiren(s.slice(0,9))&&(luhn(s)||s.startsWith('356000000'));

const ENTITIES:Record<string,string>={nbsp:' ',amp:'&',lt:'<',gt:'>',quot:'"',apos:"'",eacute:'é',egrave:'è',ecirc:'ê',agrave:'à',ccedil:'ç',ocirc:'ô',ucirc:'û',icirc:'î',rsquo:'’',laquo:'«',raquo:'»',deg:'°',ordm:'º'};
// The visible text of a page, one block per line. Read once from left to right (src/discovery/html-scan.ts): a page made to
// slow the reading down costs no more than another.
const NEW_LINE=/^<(?:br\s*\/?>|\/?(?:p|div|li|ul|ol|tr|td|th|table|h[1-6]|section|article|footer|header|address|dd|dt|dl|blockquote)\b)/i;
export function pageText(html:string):string{
 return withoutTags(withoutBlocks(html),tag=>NEW_LINE.test(tag)?'\n':' ')
  .replace(/&(#x[0-9a-f]+|#\d+|[a-z]+);/gi,(m,e:string)=>e[0]==='#'?characterOf(e[1]==='x'||e[1]==='X'?parseInt(e.slice(2),16):parseInt(e.slice(1),10)):ENTITIES[e.toLowerCase()]??m)
  .replace(/[ \t   ]+/g,' ').split('\n').map(l=>l.trim()).filter(Boolean).join('\n');
}

export type NumberLabel='SIREN'|'SIRET'|'RCS'|'TVA';
export type FoundNumber={siren:string;label:NumberLabel;excerpt:string};
export type Rejected={label:NumberLabel;reason:'INVALID_KEY'|'PROVIDER_BLOCK'|'HOSTING_SIREN';siren:string|null};
const DIGITS='([0-9][0-9 .\\u00a0\\u202f]{7,22}[0-9])';
const LABELLED:Array<[NumberLabel,RegExp]>=[
 ['SIRET',new RegExp(`\\bsiret\\b[^0-9\\n]{0,25}?${DIGITS}`,'gi')],
 ['SIREN',new RegExp(`\\bsiren\\b[^0-9\\n]{0,25}?${DIGITS}`,'gi')],
 ['RCS',new RegExp(`\\br\\.?\\s?c\\.?\\s?s\\.?(?![a-z])[^0-9\\n]{0,60}?${DIGITS}`,'gi')],
];
const VAT=/\b(?:tva|vat)\b[^\n]{0,50}?\bFR[ . ]?([0-9]{2})[ . ]?([0-9](?:[ . ]?[0-9]){8})(?![0-9])/gi;
const lastIndex=(re:RegExp,s:string)=>{let i=-1;re.lastIndex=0;for(const m of s.matchAll(re))i=m.index!;return i};
// The excerpt kept as the source: the label and the number exactly as the page writes them, nothing else — never the
// rest of the line, which often names a person (the publisher, the director of publication). Owner rule, 6 Dec. 2026.
const excerptOf=(label:NumberLabel,number:string)=>`${label} ${number.replace(/[\s\u00a0\u202f]+/g,' ').trim()}`.slice(0,40);
export function inProviderBlock(text:string,at:number):boolean{
 const before=text.slice(Math.max(0,at-CONTEXT),at);
 return lastIndex(PROVIDER,before)>lastIndex(PUBLISHER,before);
}

// Every labelled registry number of a page's text: kept (valid, the publisher's) or rejected (with its reason).
export function registryNumbers(text:string):{found:FoundNumber[];rejected:Rejected[]}{
 const found:FoundNumber[]=[],rejected:Rejected[]=[];
 const take=(label:NumberLabel,siren:string|null,at:number,number:string)=>{
  if(!siren||!validSiren(siren)){rejected.push({label,reason:'INVALID_KEY',siren:null});return}
  if(HOSTING_SIRENS[siren]){rejected.push({label,reason:'HOSTING_SIREN',siren});return}
  if(inProviderBlock(text,at)){rejected.push({label,reason:'PROVIDER_BLOCK',siren});return}
  found.push({siren,label,excerpt:excerptOf(label,number)});
 };
 for(const [label,re] of LABELLED)for(const m of text.matchAll(re)){
  const d=m[1].replace(/\D/g,'');
  const siren=d.length===14?(validSiret(d)?d.slice(0,9):null):d.length===9?d:null;
  take(label,label==='SIRET'&&d.length!==14?null:siren,m.index!,m[1]);
 }
 for(const m of text.matchAll(VAT)){
  const key=Number(m[1]),siren=m[2].replace(/\D/g,'');
  take('TVA',validSiren(siren)&&vatKey(siren)===key?siren:null,m.index!,m[0].slice(m[0].search(/FR[ . ]?[0-9]{2}[ . ]?[0-9]/i)));
 }
 return {found,rejected};
}

// Links of the home page to its legal notice, on the site itself.
const LEGAL_LINK=/mentions?[\s_-]*l[eé]gales?|informations?[\s_-]*l[eé]gales?|legal[\s_-]*notice|\blegal\b|impressum|imprint/i;
export function legalNoticeLinks(html:string,base:string):string[]{
 const out=new Set<string>();const domain=registrableDomainOf(new URL(base).hostname);
 for(const a of elements(html,'a')){
  const href=attribute(a.tag,'href');if(!href||href.includes('#')||!LEGAL_LINK.test(href)&&!LEGAL_LINK.test(pageText(a.inner)))continue;
  try{const u=new URL(href,base);if((u.protocol==='https:'||u.protocol==='http:')&&registrableDomainOf(u.hostname)===domain){u.hash='';out.add(u.href)}}catch{/* not a URL */}
 }
 return [...out].slice(0,2);
}

// ——— the decision ———
export type ExclusionReason='OPPOSED'|'SOLE_TRADER'|'CEASED'|'NOT_DIFFUSIBLE'|'UNKNOWN_STATUS';
export function exclusionOf(c:SireneCompany&{nature_juridique?:string|null;complements?:{est_entrepreneur_individuel?:boolean|null}|null}):ExclusionReason|null{
 if(isOpposed(c))return 'OPPOSED';
 if(isSoleTrader(c))return 'SOLE_TRADER';
 if(c.etat_administratif!=='A')return 'CEASED';
 if(c.statut_diffusion!=='O')return 'NOT_DIFFUSIBLE';
 if(typeof c.opposition_diffusion_commerciale!=='boolean')return 'UNKNOWN_STATUS';
 return null;
}
export const sameName=(prospectName:string,c:SireneCompany)=>{const t=comparableName(prospectName);return !!t&&namesOf(c).includes(t)};

export type Source={url:string;excerpt:string;label:NumberLabel};
// Counts of distinct numbers (a number repeated as SIRET, RCS and VAT counts once); invalid = mentions with a wrong key.
// site: what the record's website is — its own site, a directory/register page (never read as the company's own), none.
export type Stats={pages:number;numbers:number;invalid:number;provider_rejected:number;hosting_rejected:number;site:'own'|'directory'|'none'};
export type Identification=
 |{outcome:'IDENTIFIED';company:SireneCompany;source:Source;stats:Stats}
 |{outcome:'EXCLUDED';reason:ExclusionReason;company:SireneCompany;source:Source;stats:Stats}
 |{outcome:'CANDIDATES';reason:'AMBIGUOUS'|'NAME_MISMATCH'|'NAME_ONLY';candidates:RegistryCandidate[];stats:Stats}
 |{outcome:'NOT_FOUND';reason:'NO_WEBSITE'|'SITE_UNREADABLE'|'NO_MATCH';stats:Stats};

// Registers, directories and platforms: never the company's own site (their pages carry other companies' numbers).
export const DIRECTORY_DOMAINS=['data.gouv.fr','gouv.fr','societe.com','pappers.fr','infogreffe.fr','verif.com','manageo.fr','pagesjaunes.fr','kompass.com',
 'annuaire-entreprises.fr','sirene.fr','insee.fr','entreprises.lefigaro.fr','lefigaro.fr','corporama.com','score3.fr','bodacc.fr','linkedin.com','facebook.com','instagram.com',
 'google.com','goo.gl','yelp.fr','tripadvisor.fr','doctolib.fr','leboncoin.fr','wixsite.com','business.site'];
export function isDirectorySite(website:string):boolean{
 try{const d=registrableDomainOf(new URL(/^https?:\/\//i.test(website.trim())?website.trim():`https://${website.trim()}`).hostname);return !d||DIRECTORY_DOMAINS.includes(d)}catch{return true}
}
export type Page={url:string;html:string};
export type IdentifyDeps={readPages:(website:string)=>Promise<Page[]>;fetch:typeof fetch};
const candidate=(c:SireneCompany):RegistryCandidate=>({siren:c.siren,name:(c.nom_raison_sociale||c.nom_complet||c.siren).trim(),city:c.statut_diffusion==='O'?c.siege?.libelle_commune??null:null,naf:c.activite_principale??null});

export async function identifyFromLegalNotice(p:{name:string;city:string|null;website:string|null},d:IdentifyDeps):Promise<Identification>{
 const stats:Stats={pages:0,numbers:0,invalid:0,provider_rejected:0,hosting_rejected:0,site:'none'};
 const nameCandidates=async(reason:'NAME_ONLY'|'NAME_MISMATCH',extra:SireneCompany[]=[]):Promise<Identification>=>{
  let found:RegistryCandidate[]=[];
  try{found=[candidate(await resolveCompany({name:p.name,city:p.city},d.fetch))]}
  catch(e){if(!(e instanceof PublicRecordsError)||e.message!=='REGISTRY_IDENTITY_REQUIRED')throw e;found=e.candidates}
  const all=new Map<string,RegistryCandidate>();for(const c of [...extra.map(candidate),...found])all.set(c.siren,c);
  return all.size?{outcome:'CANDIDATES',reason,candidates:[...all.values()].slice(0,8),stats}:{outcome:'NOT_FOUND',reason:'NO_MATCH',stats};
 };
 if(!p.website?.trim())return nameCandidates('NAME_ONLY').then(r=>r.outcome==='NOT_FOUND'?{...r,reason:'NO_WEBSITE'}:r);
 // A register or directory page is one source (the register itself), not the company's own legal notice.
 if(isDirectorySite(p.website)){stats.site='directory';return nameCandidates('NAME_ONLY').then(r=>r.outcome==='NOT_FOUND'?{...r,reason:'NO_WEBSITE'}:r)}
 stats.site='own';
 let pages:Page[]=[];
 try{pages=await d.readPages(p.website)}catch{/* unreadable site: the name search only */}
 stats.pages=pages.length;
 if(!pages.length)return nameCandidates('NAME_ONLY').then(r=>r.outcome==='NOT_FOUND'?{...r,reason:'SITE_UNREADABLE'}:r);
 const numbers=new Map<string,Source>(),provider=new Set<string>(),hosting=new Set<string>();
 for(const page of pages){
  const {found,rejected}=registryNumbers(pageText(page.html));
  for(const r of rejected){if(r.reason==='INVALID_KEY')stats.invalid++;else (r.reason==='HOSTING_SIREN'?hosting:provider).add(r.siren!)}
  for(const f of found)if(!numbers.has(f.siren))numbers.set(f.siren,{url:page.url,excerpt:f.excerpt,label:f.label});
 }
 // The publisher's number stays the publisher's even if a provider block repeats it.
 for(const s of numbers.keys())provider.delete(s);
 stats.numbers=numbers.size;stats.provider_rejected=provider.size;stats.hosting_rejected=hosting.size;
 if(!numbers.size)return nameCandidates('NAME_ONLY');
 const companies:Array<{c:SireneCompany;source:Source}>=[];
 for(const [siren,source] of numbers){
  try{companies.push({c:await resolveCompany({name:p.name,city:p.city,siren},d.fetch),source})}
  catch(e){if(!(e instanceof PublicRecordsError)||e.message!=='COMPANY_NOT_FOUND')throw e}
 }
 const matching=companies.filter(x=>sameName(p.name,x.c));
 if(matching.length>1)return {outcome:'CANDIDATES',reason:'AMBIGUOUS',candidates:matching.map(x=>candidate(x.c)),stats};
 if(matching.length===0)return nameCandidates('NAME_MISMATCH',companies.map(x=>x.c));
 const {c,source}=matching[0];const reason=exclusionOf(c);
 return reason?{outcome:'EXCLUDED',reason,company:c,source,stats}:{outcome:'IDENTIFIED',company:c,source,stats};
}

// ——— polite transports ———
const sleep=(ms:number)=>new Promise(r=>setTimeout(r,ms));
// safeFetch whose every request (pages, redirects, robots.txt) waits until the host's last request is minIntervalMs old.
export function createPoliteSafeFetch(minIntervalMs=1000,now=Date.now){
 const last=new Map<string,number>();const queue=new Map<string,Promise<void>>();
 const gate=(host:string)=>{const prev=queue.get(host)??Promise.resolve();
  const next=prev.then(async()=>{const wait=(last.get(host)??0)+minIntervalMs-now();if(wait>0)await sleep(wait);last.set(host,now())});
  queue.set(host,next.catch(()=>{}));return next};
 return createSafeFetch({
  resolve:async h=>(await dnsLookup(h,{all:true,verbatim:true})).map(a=>({address:a.address,family:a.family as 4|6})),
  request:async input=>{await gate(input.url.hostname.toLowerCase());return nativeRequest(input)},
  now,
 });
}
// The register's API (7 requests per second): one request every minIntervalMs, a 429 waits (Retry-After) and retries.
export function createPoliteRegistryFetch(base:typeof fetch=fetch,minIntervalMs=250,retries=4):typeof fetch{
 let chain=Promise.resolve(),last=0;
 const slot=()=>{const next=chain.then(async()=>{const wait=last+minIntervalMs-Date.now();if(wait>0)await sleep(wait);last=Date.now()});chain=next.catch(()=>{});return next};
 return (async(input:RequestInfo|URL,init?:RequestInit)=>{
  const url=String(input instanceof Request?input.url:input);
  if(!url.startsWith(SIRENE_SEARCH))throw new Error('Registry host only');
  for(let attempt=0;;attempt++){
   await slot();const res=await base(input,init);
   if(res.status!==429||attempt>=retries)return res;
   const after=Number(res.headers.get('retry-after'));await res.body?.cancel().catch(()=>{});
   await sleep(Number.isFinite(after)&&after>0?Math.min(after,30)*1000:1000*2**attempt);
  }
 }) as typeof fetch;
}
// The pages read for one prospect: its home page, then up to two legal-notice pages it links to (or /mentions-legales).
export function pageReader(safeFetch:ReturnType<typeof createSafeFetch>){
 return async(website:string):Promise<Page[]>=>{
  const home=new URL(/^https?:\/\//i.test(website.trim())?website.trim():`https://${website.trim()}`);
  const domain=registrableDomainOf(home.hostname);if(!domain)return [];
  const policy={allowedHosts:[domain],registrableDomain:domain,forbidHttpsDowngrade:true,respectRobots:true,maxBytes:1_000_000,timeoutMs:12000,maxRedirects:3};
  const pages:Page[]=[];
  const first=await safeFetch(home.href,policy);pages.push({url:first.url,html:first.html});
  const links=legalNoticeLinks(first.html,first.url);
  for(const url of links.length?links:[new URL('/mentions-legales',first.url).href]){
   if(pages.some(p=>p.url===url))continue;
   try{const r=await safeFetch(url,policy);pages.push({url:r.url,html:r.html})}catch{/* no legal page there */}
  }
  return pages;
 };
}
// The step « Registres publics » runs before its name search (public-records.ts), with the polite transports.
export function legalNoticeStep(){
 const read=pageReader(createPoliteSafeFetch()),registryFetch=createPoliteRegistryFetch();
 return (p:{name:string;city:string|null;website:string|null})=>identifyFromLegalNotice(p,{readPages:read,fetch:registryFetch});
}
