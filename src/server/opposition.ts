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
import {REGISTRY_OPPOSITION} from '../outreach/workflow.ts';

export type Refusal='OPPOSED'|'SOLE_TRADER'|'CEASED';
export type RegisterFact={reason:Refusal|null;fetched_at:string};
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
   const {data,error}=await db.from('company_cache').select('siren,opposition,individual,active,fetched_at').in('siren',wanted.slice(i,i+CHUNK));
   if(error)throw Error('DATABASE_REQUEST_FAILED');
   for(const c of (data??[]) as {siren:string;opposition:boolean;individual:boolean;active:boolean;fetched_at:string}[])out.set(c.siren,{reason:refusalOf(c),fetched_at:c.fetched_at});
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
export async function withoutRefusedResults(path:string[],response:Response,read:ReadFacts):Promise<Response>{
 if(path[0]!=='discovery-runs'||path[2]!=='results'||!response.ok)return response;
 const rows=await response.clone().json().catch(()=>null) as {dedupe_key?:string|null}[]|null;
 if(!Array.isArray(rows))return response;
 const sirenOf=(r:{dedupe_key?:string|null})=>/^siren:(\d{9})$/.exec(r.dedupe_key??'')?.[1]??null;
 const sirens=rows.map(sirenOf).filter((s):s is string=>!!s);if(!sirens.length)return response;
 let facts:RegisterFacts;try{facts=await read(sirens)}catch{return response}
 const kept=rows.filter(r=>{const s=sirenOf(r);return !s||!facts.get(s)?.reason});
 return kept.length===rows.length?response:Response.json(kept,{status:response.status,headers:{'Cache-Control':'no-store'}});
}

export const REFUSED={error:REGISTRY_OPPOSITION.error,code:REGISTRY_OPPOSITION.code};

// ── Before a sending ──────────────────────────────────────────────────────────────────────────────────────────────────
// The register read less than a day ago, else read now (refresh); a company still not read is not sent.
// answered: how many of these reads the register answered, whatever it said — zero is a register that is down.
export type Refresh=(sirens:string[])=>Promise<{answered:number}|void>;
// waiting (owner request, 26 Dec. 2026: « si le registre est en panne, le client garde ses listes à l'écran, et seuls les
// envois attendent »): asked twice, the register answered nothing at all. One company it fails on is only left out, so a
// single bad answer can never hold a sending back day after day.
export type SendCheck={refused:Set<string>;unknown:Set<string>;waiting?:boolean};
export async function checkBeforeSending(sirens:string[],o:{read:ReadFacts;refresh:Refresh;now:()=>Date}):Promise<SendCheck>{
 const wanted=[...new Set(sirens.filter(s=>SIREN.test(s)))];
 const fresh=(f:RegisterFact|undefined)=>!!f&&o.now().getTime()-Date.parse(f.fetched_at)<REGISTER_FRESH_MS;
 let facts=await o.read(wanted);
 const staleNow=()=>wanted.filter(s=>!facts.get(s)?.reason&&!fresh(facts.get(s)));
 let waiting=false;
 for(let i=0,stale=staleNow();i<2&&stale.length;i++,stale=staleNow()){
  try{waiting=(await o.refresh(stale))?.answered===0}catch{waiting=true}
  facts=await o.read(wanted);if(!waiting)break;
 }
 const refused=new Set<string>(),unknown=new Set<string>();
 for(const s of wanted){const f=facts.get(s);if(f?.reason)refused.add(s);else if(!fresh(f))unknown.add(s)}
 return {refused,unknown,waiting:waiting&&unknown.size>0};
}
