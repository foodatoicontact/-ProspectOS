// The register read NOW for a few companies, before a sending (owner request, 25 Dec. 2026, src/server/opposition.ts):
// the same reader, the same common limit and the same cache as the night's passes. Server only.
import type {SupabaseClient} from '@supabase/supabase-js';
import type {Refresh} from '../server/opposition.ts';
import {readCompanies,type Fetcher} from './run.ts';

export const fetchRegisterJson:Fetcher=async(url,timeoutMs)=>{
 const res=await fetch(url,{signal:AbortSignal.timeout(timeoutMs),headers:{accept:'application/json'},redirect:'error'});
 if(!res.ok)throw Error(`HTTP_${res.status}`);return res.json();
};
// deadline: no read starts after it. What is left unread is said by the caller, never sent.
export function refreshNow(admin:()=>SupabaseClient,deadline:()=>number,fetchJson:Fetcher=fetchRegisterJson):Refresh{
 return async sirens=>{
  const db=admin();
  const rpc=async(name:string,args:Record<string,unknown>)=>{const {data,error}=await db.rpc(name,args);if(error)throw Error('DATABASE_REQUEST_FAILED');return data};
  let answered=0;const counted:Fetcher=async(url,ms)=>{const r=await fetchJson(url,ms);answered++;return r};
  await readCompanies(rpc,counted,sirens,{deadline:deadline(),now:Date.now,sleep:ms=>new Promise(r=>setTimeout(r,ms))},{enriched:0,enrichFailed:0});
  return {answered};
 };
}
