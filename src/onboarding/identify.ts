// C1, step 1 — « Collez l'adresse de votre site » (owner decisions of 6 Dec. 2026). The client is identified from its OWN
// site, with the safeguards of D2 (src/discovery/legal-notice.ts): numbers read only under a label (SIREN, SIRET, RCS, TVA),
// checked by their key, hosting providers and provider blocks (« site réalisé par … ») set aside, register and directory
// sites refused. Then the register (API Recherche d'entreprises) gives the activity code, the head office and the
// establishments.
//  - one number → the company, shown on the confirmation screen (the person still confirms it);
//  - several numbers → each is a candidate; the person chooses, with one click;
//  - no number → the name the site displays and the postal code or city it shows narrow a register search: 2–3 candidates,
//    the person chooses. Never chosen for them.
// The words of the site (title, meta description, headings) are returned folded; what it says of its trade (`said`,
// src/onboarding/recognise.ts) is returned whatever the register answers: a trade read on the site is never lost (owner
// decision, 23 Dec. 2026).
import {registryNumbers,pageText,isDirectorySite} from '../discovery/legal-notice.ts';
import {SIRENE_SEARCH,type SireneCompany} from '../discovery/public-records.ts';
import {attribute,elements,openTags} from '../discovery/html-scan.ts';
import {siteWords} from './trade.ts';
import {passages,type Passage} from './recognise.ts';
import type {ReadPage} from './site-reader.ts';

export type Establishment={commune:string|null;postal_code:string|null;department:string|null;lat:number|null;lon:number|null};
export type ClientIdentity={siren:string;name:string;naf:string|null;city:string|null;department:string|null;establishments:Establishment[];source_url:string|null;excerpt:string|null};
export type Identify=
 |{outcome:'IDENTIFIED';client:ClientIdentity;words:string;said:Passage[]}
 |{outcome:'CANDIDATES';reason:'SEVERAL_NUMBERS'|'NAME_ONLY';candidates:ClientIdentity[];words:string;said:Passage[];hint:{name:string|null;place:string|null}}
 |{outcome:'NOT_FOUND';reason:'DIRECTORY_SITE'|'SITE_UNREADABLE'|'NO_MATCH';words:string;said:Passage[]};
// What is kept of a site: its words and its company numbers, never its pages.
export type SiteFacts={words:string;said:Passage[];numbers:{siren:string;url:string;excerpt:string}[];hint:ReturnType<typeof siteHint>};
// remember: the facts of a site read a moment ago (src/onboarding/site-reader.ts) — the same site is neither read nor cut up twice.
export type IdentifyDeps={readPages:(website:string,ms?:number)=>Promise<ReadPage[]>;remember?:(website:string,read:()=>Promise<SiteFacts|null>)=>Promise<SiteFacts|null>;fetch:typeof fetch};
export function factsOf(pages:ReadPage[]):SiteFacts|null{
 const home=pages[0];if(!home)return null;
 const numbers:SiteFacts['numbers']=[];
 for(const p of pages)for(const f of registryNumbers(pageText(p.html)).found){if(numbers.length>=10)break;if(!numbers.some(n=>n.siren===f.siren))numbers.push({siren:f.siren,url:p.url,excerpt:f.excerpt})}
 // Written again from scratch: a piece of text cut in a page would keep the whole page in memory.
 return JSON.parse(JSON.stringify({words:siteWords(home.html),said:passages(pages),numbers,hint:siteHint(home.html)})) as SiteFacts;
}
export async function siteFacts(website:string,d:Pick<IdentifyDeps,'readPages'|'remember'>):Promise<SiteFacts|null>{
 const read=async()=>factsOf(await d.readPages(website));
 return d.remember?d.remember(website,read):read();
}

type Loose=SireneCompany&{siege?:SireneCompany['siege']&{latitude?:string|number|null;longitude?:string|number|null};
 matching_etablissements?:Array<{libelle_commune?:string|null;code_postal?:string|null;departement?:string|null;latitude?:string|number|null;longitude?:string|number|null;etat_administratif?:string|null}>|null};
const num=(v:unknown)=>{const n=typeof v==='number'?v:typeof v==='string'?Number(v):NaN;return Number.isFinite(n)?n:null};
const dep=(cp:string|null|undefined)=>!cp?null:/^97/.test(cp)?cp.slice(0,3):/^20/.test(cp)?(Number(cp)<20200?'2A':'2B'):cp.slice(0,2);
export function identityOf(c:Loose,source:{url:string;excerpt:string}|null):ClientIdentity{
 const s=c.siege??{};
 const head:Establishment={commune:s.libelle_commune??null,postal_code:s.code_postal??null,department:s.departement??dep(s.code_postal),lat:num(s.latitude),lon:num(s.longitude)};
 const others=(c.matching_etablissements??[]).filter(e=>e.etat_administratif!=='F').map(e=>({commune:e.libelle_commune??null,postal_code:e.code_postal??null,
  department:e.departement??dep(e.code_postal),lat:num(e.latitude),lon:num(e.longitude)}));
 const seen=new Set<string>();const establishments=[head,...others].filter(e=>{const k=`${e.lat},${e.lon},${e.commune}`;if(seen.has(k))return false;seen.add(k);return true}).slice(0,20);
 // A company whose register entry is not public shows no place (statut_diffusion ≠ O).
 const open=c.statut_diffusion==null||c.statut_diffusion==='O';
 return {siren:c.siren,name:(c.nom_raison_sociale||c.nom_complet||c.siren).trim(),naf:c.activite_principale??null,
  city:open?head.commune:null,department:open?head.department:null,establishments:open?establishments:[],source_url:source?.url??null,excerpt:source?.excerpt??null};
}
export const registerSilent=(e:unknown)=>console.warn(JSON.stringify({event:'onboarding.register_silent',reason:(e as Error)?.message==='TOO_LATE'?'TOO_LATE':'UNAVAILABLE'}));
async function registry(q:string,f:typeof fetch,extra:Record<string,string>={}):Promise<Loose[]>{
 const url=new URL(SIRENE_SEARCH);url.searchParams.set('q',q.slice(0,120));url.searchParams.set('per_page','5');
 for(const [k,v] of Object.entries(extra))url.searchParams.set(k,v);
 const r=await f(url.href,{headers:{accept:'application/json'}});
 if(!r.ok)throw Error('REGISTRY_UNAVAILABLE');
 const body=await r.json() as {results?:unknown};
 return Array.isArray(body.results)?body.results as Loose[]:[];
}
// The name the site displays (og:site_name, else the first part of its title) and a postal code + city it shows.
export function siteHint(html:string):{name:string|null;place:string|null;postal_code:string|null}{
 let og='',title='';
 for(const m of openTags(html,'meta'))if(attribute(m.tag,'property').toLowerCase()==='og:site_name'){const v=attribute(m.tag,'content');if(v.length>=2&&v.length<=80){og=v;break}}
 for(const t of elements(html,'title')){if(t.inner.length>=2&&t.inner.length<=200)title=t.inner.split(/\s[|–—-]\s/)[0]!;break}
 const name=(og||title).replace(/&[a-z#0-9]+;/gi,' ').replace(/\s+/g,' ').trim().slice(0,80)||null;
 const text=pageText(html);
 const m=/\b((?:0[1-9]|[1-8]\d|9[0-5]|97)\d{3})\s+([A-ZÀ-Ý][A-Za-zÀ-ÿ'’ -]{1,40})/.exec(text);
 return {name,place:m?m[2]!.trim().split(/\s{2,}/)[0]!.slice(0,40):null,postal_code:m?m[1]!:null};
}

export async function identifyClient(website:string,d:IdentifyDeps):Promise<Identify>{
 if(isDirectorySite(website))return {outcome:'NOT_FOUND',reason:'DIRECTORY_SITE',words:'',said:[]};
 let site:SiteFacts|null=null;try{site=await siteFacts(website,d)}catch{/* unreadable */}
 if(!site)return {outcome:'NOT_FOUND',reason:'SITE_UNREADABLE',words:'',said:[]};
 const {words,said,numbers,hint}=site;
 // A register that does not answer is not a site that says nothing: what was read stays (owner decision, 23 Dec. 2026).
 let silent=false;const ask=async(q:string,extra?:Record<string,string>)=>{try{return await registry(q,d.fetch,extra)}catch(e){registerSilent(e);silent=true;return []}};
 if(numbers.length){
  const found=(await Promise.all(numbers.slice(0,3).map(async({siren,...src})=>{const hit=(await ask(siren)).find(c=>c.siren===siren);return hit?identityOf(hit,src):null}))).filter(c=>c!==null);
  // One company among several numbers, the register silent on another: the person chooses.
  if(found.length===1&&!silent)return {outcome:'IDENTIFIED',client:found[0]!,words,said};
  if(found.length)return {outcome:'CANDIDATES',reason:'SEVERAL_NUMBERS',candidates:found,words,said,hint:{name:null,place:null}};
 }
 // No usable number: the name displayed by the site, narrowed by its postal code (or city), 2–3 candidates.
 if(silent||!hint.name)return {outcome:'NOT_FOUND',reason:'NO_MATCH',words,said};
 const extra:Record<string,string>={etat_administratif:'A'};if(hint.postal_code)extra.code_postal=hint.postal_code;
 let hits=await ask(hint.name,extra);
 if(!hits.length&&hint.postal_code)hits=await ask(`${hint.name} ${hint.place??''}`.trim(),{etat_administratif:'A'});
 const candidates=hits.slice(0,3).map(c=>identityOf(c,null));
 return candidates.length?{outcome:'CANDIDATES',reason:'NAME_ONLY',candidates,words,said,hint:{name:hint.name,place:hint.place}}:{outcome:'NOT_FOUND',reason:'NO_MATCH',words,said};
}
// A candidate the person clicked: read again from the register by its SIREN (never trusted from the browser).
export async function identityBySiren(siren:string,f:typeof fetch):Promise<ClientIdentity|null>{
 if(!/^\d{9}$/.test(siren))return null;
 const hit=(await registry(siren,f)).find(c=>c.siren===siren);
 return hit?identityOf(hit,null):null;
}
