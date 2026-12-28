// Owner request (25 Dec. 2026): a company that refused prospecting no longer appears in any list, demo, recap, export or
// delivery, and the refusal is checked again when a screen is opened and before each sending — not only when the company is
// added. (A company added on 21 Dec. and opposed since was still listed on 23 Dec.: only its mark was read, and only by
// some screens.)
//
// Two facts, either one is enough to set the company apart:
//  - the mark kept on the record (migrations 063 / 068: prospects.registry_exclusion);
//  - the register's latest reading (public.company_cache), refreshed every night for every listed company
//    (src/collect/listed.ts) and read live before a sending when it is older than a day.
// Reading the register's record needs the server's privileged client; it is only ever asked about companies the caller
// already reads under the database's own rules. No migration: nothing here changes the database.
import type {SupabaseClient} from '@supabase/supabase-js';
import {REGISTRY_OPPOSITION,UNIDENTIFIED_COMPANY,isIdentifiedCompany} from '../outreach/workflow.ts';
import {shownName} from '../domain/shown-name.ts';

export type Refusal='OPPOSED'|'SOLE_TRADER'|'CEASED';
// name: the company's legal name in the register; absent for a sole trader (it would be a person's name) or when not read.
export type RegisterFact={reason:Refusal|null;fetched_at:string;name?:string};
export type RegisterFacts=Map<string,RegisterFact>;
export type ReadFacts=(sirens:string[])=>Promise<RegisterFacts>;
export type Listed={siren?:string|null;registry_exclusion?:string|null;registry_excluded_at?:string|null;registry_opposition_at?:string|null};

const SIREN=/^\d{9}$/;
const CHUNK=200;
export const REGISTER_FRESH_MS=24*3600_000;

export const refusalOf=(c:{opposition:boolean;individual:boolean;active:boolean}):Refusal|null=>
 c.opposition?'OPPOSED':c.individual?'SOLE_TRADER':!c.active?'CEASED':null;

// The register's latest reading of these companies, whatever its age. A company never read is absent from the map.
export function registerFacts(admin:()=>SupabaseClient):ReadFacts{
 return async sirens=>{
  const wanted=[...new Set(sirens.filter(s=>SIREN.test(s)))];const out:RegisterFacts=new Map();
  if(!wanted.length)return out;
  const db=admin();
  for(let i=0;i<wanted.length;i+=CHUNK){
   const {data,error}=await db.from('company_cache').select('siren,name,opposition,individual,active,fetched_at').in('siren',wanted.slice(i,i+CHUNK));
   if(error)throw Error('DATABASE_REQUEST_FAILED');
   for(const c of (data??[]) as {siren:string;name?:string|null;opposition:boolean;individual:boolean;active:boolean;fetched_at:string}[])
    out.set(c.siren,{reason:refusalOf(c),fetched_at:c.fetched_at,...(c.name&&!c.individual?{name:c.name}:{})});
  }
  return out;
 };
}

export const isRefused=(p:Listed)=>!!(p.registry_exclusion||p.registry_excluded_at||p.registry_opposition_at);

// The record as it stands now: a refusal read since the record was marked is written over the row (never the reverse — a
// mark is only lifted by the database, src: sync_registry_opposition).
export function markedWith<T extends Listed>(rows:T[],facts:RegisterFacts):T[]{
 return rows.map(p=>{
  if(isRefused(p)||!p.siren)return p;
  const f=facts.get(p.siren);
  return f?.reason?{...p,registry_exclusion:f.reason,registry_excluded_at:f.fetched_at,registry_opposition_at:f.fetched_at}:p;
 });
}
// For a screen: a register that cannot be read leaves the marks alone in charge (the screen still opens).
export async function markedNow<T extends Listed>(rows:T[],read:ReadFacts):Promise<T[]>{
 const ask=rows.filter(p=>!isRefused(p)&&p.siren).map(p=>p.siren!);
 if(!ask.length)return rows;
 try{return markedWith(rows,await read(ask))}catch{return rows}
}

// The Prospects screen and its export: the marks, and the name each company is shown under (src/domain/shown-name.ts).
// A company set apart keeps the name the team knows. A register that cannot be read leaves the known names in place.
// stored_name: the name the team typed or imported, when another one is shown — only the search of the list reads it.
export async function shownNow<T extends Listed&{name:string;website?:string|null}>(rows:T[],read:ReadFacts):Promise<(T&{stored_name?:string})[]>{
 const ask=rows.map(p=>p.siren).filter((s):s is string=>!!s);let facts:RegisterFacts=new Map();
 if(ask.length)try{facts=await read(ask)}catch{/* names and marks already known */}
 return markedWith(rows,facts).map(p=>{if(isRefused(p))return p;const name=shownName(p,facts.get(p.siren??'')?.name);return name===p.name?p:{...p,name,stored_name:p.name}});
}

// Rows that point to a record (recommendations…): those of a refused company are dropped. The records are read as the
// member; a record the member cannot read is dropped too.
export async function keepProspectable<T extends {prospect_id:string}>(db:SupabaseClient,rows:T[],read:ReadFacts):Promise<T[]>{
 const ids=[...new Set(rows.map(r=>r.prospect_id))];if(!ids.length)return rows;
 const kept=new Set<string>();const records:(Listed&{id:string})[]=[];
 for(let i=0;i<ids.length;i+=CHUNK){
  const {data,error}=await db.from('prospects').select('id,siren,registry_exclusion').in('id',ids.slice(i,i+CHUNK));
  if(error)throw Error('DATABASE_REQUEST_FAILED');
  records.push(...(data??[]) as (Listed&{id:string})[]);
 }
 for(const p of await markedNow(records,read))if(!isRefused(p))kept.add(p.id);
 return rows.filter(r=>kept.has(r.prospect_id));
}

// Search results kept from an earlier search: a company the register now says opposed is no longer shown. Only results
// identified in the register carry a SIREN (dedupe_key « siren:… »); an accepted one is a record, handled above.
// Two answers carry results: the list read again (GET discovery-runs/:id/results) and a search just made — which may be a
// teammate's earlier one, served again (POST projects/:id/discovery).
export async function withoutRefusedResults(path:string[],response:Response,read:ReadFacts):Promise<Response>{
 const again=path[0]==='discovery-runs'&&path[2]==='results',search=path[0]==='projects'&&path[2]==='discovery';
 if(!again&&!search||!response.ok)return response;
 type Row={dedupe_key?:string|null};
 const body=await response.clone().json().catch(()=>null) as Row[]|{results?:Row[]}|null;
 const rows=Array.isArray(body)?body:body?.results;
 if(!Array.isArray(rows))return response;
 const sirenOf=(r:{dedupe_key?:string|null})=>/^siren:(\d{9})$/.exec(r.dedupe_key??'')?.[1]??null;
 const sirens=rows.map(sirenOf).filter((s):s is string=>!!s);if(!sirens.length)return response;
 let facts:RegisterFacts;try{facts=await read(sirens)}catch{return response}
 const kept=rows.filter(r=>{const s=sirenOf(r);return !s||!facts.get(s)?.reason});
 return kept.length===rows.length?response:Response.json(Array.isArray(body)?kept:{...body,results:kept},{status:response.status,headers:{'Cache-Control':'no-store'}});
}

export const REFUSED={error:REGISTRY_OPPOSITION.error,code:REGISTRY_OPPOSITION.code};

// The two statuses that say « I contact it » are refused for a company set apart, or nobody identified (owner request,
// 26 Dec. 2026: « sans bouton de contact ») — by the server too, not only by the menu. A status already set stays as it is.
const CONTACT_STATUSES=['À contacter','Contacté'];
export async function contactStatusRefusal(db:SupabaseClient,id:string,status:string,read:ReadFacts):Promise<{error:string;code:string}|null>{
 if(!CONTACT_STATUSES.includes(status))return null;
 const {data,error}=await db.from('prospects').select('status,siren,registry_exclusion,registry_excluded_at,registry_opposition_at').eq('id',id).maybeSingle();
 if(error)throw Error('DATABASE_REQUEST_FAILED');if(!data||(data as {status:string}).status===status)return null;
 const [p]=await markedNow([data as Listed],read);
 if(isRefused(p!))return {error:'Cette entreprise ne souhaite pas être prospectée.',code:REGISTRY_OPPOSITION.code};
 return isIdentifiedCompany(p)?null:{error:'Identifiez d’abord cette entreprise : sans son numéro SIREN, on ne peut pas savoir si elle s’est opposée à la prospection.',code:UNIDENTIFIED_COMPANY.code};
}

// ── Before a sending ───────────────────────────────────────────────────────────────────────────────────────────
// The register read less than a day ago, else read now (refresh); a company still not read is not sent.
// Owner request (26 Dec. 2026): « si le registre est en panne, le client garde ses listes à l'écran, et seuls les envois
// attendent ». So « the register did not answer » (silent: error, timeout, no time left) is never confused with « the
// register does not know this company » (unknown without silent).
//  turn   one sending: both tries share it, and its single deadline.
//  down   nothing answered at all, not even the known company asked as a control (src/collect/refresh.ts).
export type Turn={deadline?:number;tries?:number;heard?:boolean};
export type Refresh=(sirens:string[],turn:Turn)=>Promise<{silent:string[];down:boolean}|void>;
export type SendCheck={refused:Set<string>;unknown:Set<string>;silent:Set<string>;down:boolean};
export async function checkBeforeSending(sirens:string[],o:{read:ReadFacts;refresh:Refresh;now:()=>Date}):Promise<SendCheck>{
 const wanted=[...new Set(sirens.filter(s=>SIREN.test(s)))];
 const fresh=(f:RegisterFact|undefined)=>!!f&&o.now().getTime()-Date.parse(f.fetched_at)<REGISTER_FRESH_MS;
 let facts=await o.read(wanted);
 let ask=wanted.filter(s=>!facts.get(s)?.reason&&!fresh(facts.get(s))),down=false;const turn:Turn={};
 for(let i=0;i<2&&ask.length;i++){
  let r:{silent:string[];down:boolean};try{r=(await o.refresh(ask,turn))??{silent:[],down:false}}catch{r={silent:ask,down:true}}
  facts=await o.read(wanted);ask=r.silent.filter(s=>!facts.get(s)?.reason&&!fresh(facts.get(s)));down=r.down&&ask.length>0;
 }
 const refused=new Set<string>(),unknown=new Set<string>();
 for(const s of wanted){const f=facts.get(s);if(f?.reason)refused.add(s);else if(!fresh(f))unknown.add(s)}
 return {refused,unknown,silent:new Set(ask),down};
}
