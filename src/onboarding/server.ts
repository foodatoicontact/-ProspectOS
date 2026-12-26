// The transports of C1 (server only): the client's site read politely (src/onboarding/site-reader.ts: robots.txt, bounded),
// the register through the polite registry transport, and the communes of France from geo.api.gouv.fr — one fixed host,
// bounded in time and size, kept in memory for a day (the list changes once a year).
import {createPoliteSafeFetch,createPoliteRegistryFetch} from '../discovery/legal-notice.ts';
import {siteReader,shortMemory} from './site-reader.ts';
import type {SiteFacts} from './identify.ts';
import type {OnboardingDeps} from './api.ts';
import type {Commune} from './zone.ts';

export const GEO_ALL_COMMUNES='https://geo.api.gouv.fr/communes?fields=nom,code,codeDepartement,centre&format=json';
// The 45 municipal arrondissements of Paris, Lyon and Marseille (C1-bis), with their postal codes.
export const GEO_ARRONDISSEMENTS='https://geo.api.gouv.fr/communes?type=arrondissement-municipal&fields=nom,code,codeDepartement,codesPostaux,centre&format=json';
const caches=new Map<string,{at:number;rows:Commune[]}>();
async function geoList(url:string,f:typeof fetch,now:()=>number):Promise<Commune[]>{
 const hit=caches.get(url);if(hit&&now()-hit.at<86_400_000)return hit.rows;
 const r=await f(url,{headers:{accept:'application/json'},redirect:'error',signal:AbortSignal.timeout(15_000)});
 if(!r.ok)throw Error('GEO_UNAVAILABLE');
 const text=await r.text();if(text.length>12_000_000)throw Error('GEO_TOO_LARGE');
 const rows=(JSON.parse(text) as unknown[]).filter((c):c is Commune=>!!c&&typeof (c as Commune).nom==='string'&&typeof (c as Commune).codeDepartement==='string');
 caches.set(url,{at:now(),rows});return rows;
}
export const allCommunes=(f:typeof fetch=fetch,now=Date.now)=>geoList(GEO_ALL_COMMUNES,f,now);
export const allArrondissements=(f:typeof fetch=fetch,now=Date.now)=>geoList(GEO_ARRONDISSEMENTS,f,now);
// `allowed`: ten sites read an hour and per account (owner decision, 23 Dec. 2026), counted by the database; a site read a
// moment ago is not read again and does not count.
const sites=shortMemory<SiteFacts>();
// At most eight small requests on the client's own site, at its request: three tenths of a second apart, so that they fit in the
// seven seconds of src/onboarding/site-reader.ts.
const SITE_INTERVAL_MS=300;
export function onboardingDeps(allowed?:()=>Promise<boolean>):OnboardingDeps{
 return {readPages:siteReader(createPoliteSafeFetch(SITE_INTERVAL_MS)),remember:sites.remember,mayRead:async website=>sites.known(website)||!allowed||await allowed(),fetch:createPoliteRegistryFetch(),
  communes:()=>allCommunes(),arrondissements:()=>allArrondissements()};
}
