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
import {siteWords} from './trade.ts';
import {passages,type Passage} from './recognise.ts';
import type {ReadPage} from './site-reader.ts';

export type Establishment={commune:string|null;postal_code:string|null;department:string|null;lat:number|null;lon:number|null};
export type ClientIdentity={siren:string;name:string;naf:string|null;city:string|null;department:string|null;establishments:Establishment[];source_url:string|null;excerpt:string|null};
export type Identify=
 |{outcome:'IDENTIFIED';client:ClientIdentity;words:string;said:Passage[]}
 |{outcome:'CANDIDATES';reason:'SEVERAL_NUMBERS'|'NAME_ONLY';candidates:ClientIdentity[];words:string;said:Passage[];hint:{name:string|null;place:string|null}}
 |{outcome:'NOT_FOUND';reason:'DIRECTORY_SITE'|'SITE_UNREADABLE'|'NO_MATCH';words:string;said:Passage[]};
export type IdentifyDeps={readPages:(website:string)=>Promise<ReadPage[]>;fetch:typeof fetch};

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
 const og=/<meta[^>]+property=["']og:site_name["'][^>]*content=["']([^"']{2,80})["']/i.exec(html)?.[1];
 const title=/<title[^>]*>([\s\S]{2,200}?)<\/title>/i.exec(html)?.[1]?.split(/\s[|–—-]\s/)[0];
 const name=(og??title??'').replace(/&[a-z#0-9]+;/gi,' ').replace(/\s+/g,' ').trim().slice(0,80)||null;
 const text=pageText(html);
 const m=/\b((?:0[1-9]|[1-8]\d|9[0-5]|97)\d{3})\s+([A-ZÀ-Ý][A-Za-zÀ-ÿ'’ -]{1,40})/.exec(text);
 return {name,place:m?m[2]!.trim().split(/\s{2,}/)[0]!.slice(0,40):null,postal_code:m?m[1]!:null};
}

export async function identifyClient(website:string,d:IdentifyDeps):Promise<Identify>{
 if(isDirectorySite(website))return {outcome:'NOT_FOUND',reason:'DIRECTORY_SITE',words:'',said:[]};
 let pages:ReadPage[]=[];try{pages=await d.readPages(website)}catch{/* unreadable */}
 if(!pages.length)return {outcome:'NOT_FOUND',reason:'SITE_UNREADABLE',words:'',said:[]};
 const words=siteWords(pages[0]!.html),said=passages(pages);
 const numbers=new Map<string,{url:string;excerpt:string}>();
 for(const p of pages)for(const f of registryNumbers(pageText(p.html)).found)if(!numbers.has(f.siren))numbers.set(f.siren,{url:p.url,excerpt:f.excerpt});
 if(numbers.size){
  const found:ClientIdentity[]=[];
  for(const [siren,src] of [...numbers].slice(0,3)){const hit=(await registry(siren,d.fetch)).find(c=>c.siren===siren);if(hit)found.push(identityOf(hit,src))}
  if(found.length===1)return {outcome:'IDENTIFIED',client:found[0]!,words,said};
  if(found.length>1)return {outcome:'CANDIDATES',reason:'SEVERAL_NUMBERS',candidates:found,words,said,hint:{name:null,place:null}};
 }
 // No usable number: the name displayed by the site, narrowed by its postal code (or city), 2–3 candidates.
 const hint=siteHint(pages[0]!.html);
 if(!hint.name)return {outcome:'NOT_FOUND',reason:'NO_MATCH',words,said};
 const extra:Record<string,string>={etat_administratif:'A'};if(hint.postal_code)extra.code_postal=hint.postal_code;
 let hits=await registry(hint.name,d.fetch,extra);
 if(!hits.length&&hint.postal_code)hits=await registry(`${hint.name} ${hint.place??''}`.trim(),d.fetch,{etat_administratif:'A'});
 const candidates=hits.slice(0,3).map(c=>identityOf(c,null));
 return candidates.length?{outcome:'CANDIDATES',reason:'NAME_ONLY',candidates,words,said,hint:{name:hint.name,place:hint.place}}:{outcome:'NOT_FOUND',reason:'NO_MATCH',words,said};
}
// A candidate the person clicked: read again from the register by its SIREN (never trusted from the browser).
export async function identityBySiren(siren:string,f:typeof fetch):Promise<ClientIdentity|null>{
 if(!/^\d{9}$/.test(siren))return null;
 const hit=(await registry(siren,f)).find(c=>c.siren===siren);
 return hit?identityOf(hit,null):null;
}
