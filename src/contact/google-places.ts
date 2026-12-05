// PR B2, time 2 — Google Places as a fallback when the official site gives no safe number (owner decisions, 5 Dec. 2026).
// OFF unless GOOGLE_PLACES_API_KEY is set: no key → never called, no error, no message. Server only.
// - Platform-wide ceiling: GOOGLE_PLACES_DAILY_MAX calls a day (default 30, ≈ the free monthly allowance), taken from the
//   database before each call (migration 064, google_places_take); a ceiling that cannot be read means NO call.
// - Same company, same place: the listing's name matches the register's and its postal code is the head office's.
// - Kept: the place ID only (company_places, by SIREN), as Google's terms allow. The number is never stored.
// - Shown with the attribution « Google Maps ».
import {comparableName,namesOf,type SireneCompany} from '../discovery/public-records.ts';
import {normalizeFrenchPhone,displayPhone,isMobile,type FoundPhone} from './phone.ts';

export const PLACES_SEARCH='https://places.googleapis.com/v1/places:searchText';
export const PLACES_DETAILS=(id:string)=>`https://places.googleapis.com/v1/places/${encodeURIComponent(id)}`;
const FIELDS='id,displayName,nationalPhoneNumber,addressComponents,googleMapsUri';
export const DEFAULT_DAILY_MAX=30;

export type GoogleConfig={key:string;dailyMax:number};
export function googlePlacesConfig(env:Record<string,string|undefined>):GoogleConfig|null{
 const key=(env.GOOGLE_PLACES_API_KEY??'').trim();if(!key)return null;
 const n=Number(env.GOOGLE_PLACES_DAILY_MAX);
 return {key,dailyMax:Number.isInteger(n)&&n>=1&&n<=10000?n:DEFAULT_DAILY_MAX};
}
export type GoogleDeps={config:GoogleConfig;fetch:typeof fetch;take:(max:number)=>Promise<boolean>;
 placeId:{get:(siren:string)=>Promise<string|null>;set:(siren:string,id:string)=>Promise<void>}};
export type GoogleResult={status:'FOUND';phone:FoundPhone}|{status:'NOT_FOUND'}|{status:'CAPPED'}|{status:'UNAVAILABLE'};
type Place={id?:string;displayName?:{text?:string};nationalPhoneNumber?:string;googleMapsUri?:string;addressComponents?:Array<{longText?:string;types?:string[]}>};

export function placeMatches(p:Place,company:SireneCompany):boolean{
 const cp=(company.siege?.code_postal??'').trim();
 const postal=p.addressComponents?.find(a=>a.types?.includes('postal_code'))?.longText?.trim();
 if(!/^\d{5}$/.test(cp)||postal!==cp)return false;
 const name=comparableName(p.displayName?.text??'');if(name.length<3)return false;
 return namesOf(company).some(n=>n.length>=3&&(name===n||` ${name} `.includes(` ${n} `)||` ${n} `.includes(` ${name} `)));
}

async function call(d:GoogleDeps,url:string,init:RequestInit):Promise<unknown|'CAPPED'|null>{
 let allowed=false;try{allowed=await d.take(d.config.dailyMax)}catch{return 'CAPPED'}
 if(!allowed)return 'CAPPED';
 try{
  const res=await d.fetch(url,{...init,redirect:'error',signal:AbortSignal.timeout(8000),headers:{...(init.headers as Record<string,string>),'X-Goog-Api-Key':d.config.key,'X-Goog-FieldMask':init.method==='POST'?FIELDS.split(',').map(f=>`places.${f}`).join(','):FIELDS}});
  if(!res.ok){await res.body?.cancel().catch(()=>{});return null}
  return await res.json();
 }catch{return null}
}

export async function lookupGooglePhone(company:SireneCompany,d:GoogleDeps):Promise<GoogleResult>{
 const name=(company.nom_raison_sociale||company.nom_complet||'').trim();const commune=(company.siege?.libelle_commune??'').trim();
 if(!name||!commune)return {status:'NOT_FOUND'};
 let place:Place|null=null;
 const known=await d.placeId.get(company.siren).catch(()=>null);
 if(known){const r=await call(d,PLACES_DETAILS(known),{method:'GET'});if(r==='CAPPED')return {status:'CAPPED'};if(r&&placeMatches(r as Place,company))place=r as Place}
 if(!place){
  const r=await call(d,PLACES_SEARCH,{method:'POST',headers:{'content-type':'application/json'},body:JSON.stringify({textQuery:`${name} ${commune}`,languageCode:'fr',regionCode:'FR',pageSize:3})});
  if(r==='CAPPED')return {status:'CAPPED'};if(r===null)return {status:'UNAVAILABLE'};
  place=((r as {places?:Place[]}).places??[]).find(p=>placeMatches(p,company))??null;
  if(place?.id)await d.placeId.set(company.siren,place.id).catch(()=>{});
 }
 const n=place?.nationalPhoneNumber?normalizeFrenchPhone(place.nationalPhoneNumber):null;
 // A mobile is shown only when the company publishes it on its OWN site (owner decision 1): never from a listing.
 if(!place||!n||isMobile(n))return {status:'NOT_FOUND'};
 const source=place.googleMapsUri&&/^https:\/\/(maps\.google\.com|www\.google\.com\/maps|maps\.app\.goo\.gl)\//.test(place.googleMapsUri)?place.googleMapsUri:'https://www.google.com/maps';
 return {status:'FOUND',phone:{number:n,display:displayPhone(n),mobile:false,source_url:source}};
}
