// The register read NOW for a few companies, before a sending (owner request, 25 Dec. 2026, src/server/opposition.ts):
// the same reader, the same common limit and the same cache as the night's passes. Server only.
import type {SupabaseClient} from '@supabase/supabase-js';
import type {Refresh} from '../server/opposition.ts';
import {readCompanies,type Fetcher} from './run.ts';

export const fetchRegisterJson:Fetcher=async(url,timeoutMs)=>{
 const res=await fetch(url,{signal:AbortSignal.timeout(timeoutMs),headers:{accept:'application/json'},redirect:'error'});
 if(!res.ok)throw Error(`HTTP_${res.status}`);return res.json();
};
// A company the register always knows (La Poste), asked only when nothing answered twice: it tells a register that is down
// from one that fails on a single company. Its record is not kept.
export const CONTROL_SIREN='356000000';
// deadline: no read starts after it, both tries together (turn). What is left unread is « silent »: said by the caller, never sent.
export function refreshNow(admin:()=>SupabaseClient,deadline:()=>number,fetchJson:Fetcher=fetchRegisterJson):Refresh{
 return async(sirens,turn)=>{
  const db=admin();const until=turn.deadline??=deadline();turn.tries=(turn.tries??0)+1;
  const rpc=async(name:string,args:Record<string,unknown>)=>{const {data,error}=await db.rpc(name,args);if(error)throw Error('DATABASE_REQUEST_FAILED');return data};
  const heard=new Set<string>();const counted:Fetcher=async(url,ms)=>{const r=await fetchJson(url,ms);heard.add(new URL(url).searchParams.get('q')??'');return r};
  const pace={deadline:until,now:Date.now,sleep:(ms:number)=>new Promise<void>(r=>setTimeout(r,ms))};
  await readCompanies(rpc,counted,sirens,pace,{enriched:0,enrichFailed:0});
  const silent=sirens.filter(s=>!heard.has(s));
  if(heard.size)turn.heard=true;
  if(!turn.heard&&turn.tries>1){
   await readCompanies(async(name,args)=>name==='upsert_company_cache'?null:rpc(name,args),counted,[CONTROL_SIREN],pace,{enriched:0,enrichFailed:0});
   if(heard.size)turn.heard=true;
  }
  return {silent,down:!turn.heard};
 };
}
