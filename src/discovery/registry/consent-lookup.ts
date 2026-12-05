// Owner rule (5 Dec. 2026): the register's verdict on prospecting for companies found elsewhere (the BODACC buyers), read
// by SIREN. First what the server already knows (public.company_cache, through the reader the server registers), then the
// register itself for the rest — few requests, spaced, bounded in time; whatever stays unanswered is UNKNOWN and never
// proposed (it is tried again at the next search). Nothing is written. This module is also part of the browser's bundle:
// it never imports the privileged client (src/discovery/sellers-reader.server.ts registers the cache reader).
import {consentOf,type ConsentVerdict} from '../../domain/prospecting-consent.ts';

export const CONSENT_LOOKUP_ENDPOINT='https://recherche-entreprises.api.gouv.fr/search';
export const CONSENT_LIVE_MAX=25;// register requests per search at most
export const CONSENT_INTERVAL_MS=200;// the API allows 7 requests per second; the server's egress IP is shared
export const CONSENT_TIMEOUT_MS=8000;
export const CONSENT_BUDGET_MS=12000;
const SIREN=/^\d{9}$/;

export type CachedConsentReader=(sirens:string[])=>Promise<Record<string,ConsentVerdict>>;
let registeredCache:CachedConsentReader|null=null;
export function registerCachedConsentReader(fn:CachedConsentReader){registeredCache=fn}

type Options={cache?:CachedConsentReader|null;fetch?:typeof fetch;wait?:(ms:number)=>Promise<void>;now?:()=>number;liveMax?:number};
export async function lookupConsent(sirens:readonly string[],o:Options={}):Promise<Map<string,ConsentVerdict>>{
 const wanted=[...new Set(sirens.filter(s=>SIREN.test(s)))];
 const out=new Map<string,ConsentVerdict>(wanted.map(s=>[s,'UNKNOWN']));
 if(!wanted.length)return out;
 const cache=o.cache===undefined?registeredCache:o.cache;
 if(cache){try{const known=await cache(wanted);for(const s of wanted){const v=known?.[s];if(v==='PROSPECTABLE'||v==='OPPOSED'||v==='EXCLUDED')out.set(s,v)}}catch{/* the register below */}}
 const request=o.fetch??fetch,wait=o.wait??(ms=>new Promise(r=>setTimeout(r,ms))),now=o.now??Date.now,started=now();
 let sent=0;
 for(const s of wanted){
  if(out.get(s)!=='UNKNOWN')continue;
  if(sent>=(o.liveMax??CONSENT_LIVE_MAX)||now()-started>=CONSENT_BUDGET_MS)break;
  if(sent)await wait(CONSENT_INTERVAL_MS);
  sent++;
  try{
   const url=new URL(CONSENT_LOOKUP_ENDPOINT);url.searchParams.set('q',s);url.searchParams.set('per_page','1');
   const res=await request(url,{headers:{accept:'application/json'},signal:AbortSignal.timeout(CONSENT_TIMEOUT_MS),redirect:'error'});
   if(!res.ok){await res.body?.cancel().catch(()=>{});continue}
   const body=await res.json() as {results?:Array<Record<string,unknown>>};
   const c=Array.isArray(body?.results)?body.results.find(r=>r?.siren===s):undefined;
   out.set(s,consentOf(c as never));
  }catch{/* stays UNKNOWN */}
 }
 return out;
}
