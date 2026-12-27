// GET /prospects/:id/phone — PR B2, « Afficher le téléphone » (owner decisions, 5 Dec. 2026). On the person's click only.
// Order: the record (opposed or without SIREN → refused, nothing consumed) → the day's quota (reached → refused before any
// reading) → the register, live (only a company that may be prospected: a legal person, public data, active, not opposed)
// → the official site (time 1) → Google Places when configured (time 2, off without its key). A number SHOWN is counted
// (migration 064, phone_quota_consume); a click without a number costs nothing. The number is never stored nor logged:
// the log line and the measurement event say only the outcome. A reading (GET): it stays open once a trial has ended.
import {z} from 'zod';
import type {SupabaseClient} from '@supabase/supabase-js';
import {resolveCompany,PublicRecordsError,type SireneCompany} from '../discovery/public-records.ts';
import {consentOf} from '../domain/prospecting-consent.ts';
import {parseCompany} from '../collect/enrich.ts';
import {dayNumber,parisDay} from '../domain/paris-day.ts';
import {REGISTRY_OPPOSITION} from '../outreach/workflow.ts';
import {lookupSitePhone,type FoundPhone,type PageFetcher} from './phone.ts';
import {lookupGooglePhone,type GoogleDeps} from './google-places.ts';
import type {ProductKind} from '../analytics/product-events.ts';

type Json=(data:unknown,status?:number)=>Response;
export type PhoneDeps={fetchPage:PageFetcher;fetch?:typeof fetch;google:GoogleDeps|null;
 writeCompanyCache?:(rows:unknown[])=>Promise<unknown>;event?:(kind:ProductKind,projectId:string)=>Promise<unknown>;
 log?:(e:Record<string,string|number|null>)=>void;now?:()=>Date};
export type PhoneAnswer=
 |{status:'FOUND';source:'site'|'google';phones:FoundPhone[];quota:{limit:number;used:number}}
 |{status:'NOT_FOUND';reason:'NO_WEBSITE'|'UNREADABLE'|'NO_NUMBER'|'IDENTITY_UNCONFIRMED';created_days:number|null;address:string|null}
 |{status:'GOOGLE_CAPPED';address:string|null};
export const PHONE_REFUSALS={
 REGISTRY_IDENTITY_REQUIRED:['Identifiez d’abord l’entreprise au registre (bouton « Registres publics ») : le téléphone n’est cherché que pour une entreprise identifiée.',409],
 NOT_PROSPECTABLE:['Aucun téléphone pour cette entreprise : données non publiques, entreprise fermée ou entreprise individuelle.',409],
 CONSENT_UNKNOWN:['Le registre ne dit pas si cette entreprise s’est opposée à la prospection. Par prudence, nous ne cherchons pas son numéro.',503],
 PUBLIC_RECORDS_UNAVAILABLE:['Registre public momentanément indisponible. Réessayez dans un instant.',503],
 COMPANY_NOT_FOUND:['Aucune entreprise ne porte ce SIREN dans le registre.',404],
 PHONE_QUOTA_REACHED:['Plafond du jour atteint : vous avez affiché tous les numéros autorisés aujourd’hui. Réessayez demain.',429],
} as const satisfies Record<string,readonly [string,number]>;
type Refusal=keyof typeof PHONE_REFUSALS;
const uuid=z.string().uuid();
const quotaOf=(d:unknown)=>{const q=d as {limit?:unknown;used?:unknown;allowed?:unknown}|null;return {limit:Number(q?.limit)||0,used:Number(q?.used)||0,allowed:q?.allowed===true}};

export async function handlePhone(request:Request,path:string[],db:SupabaseClient,json:Json,deps:PhoneDeps):Promise<Response|null>{
 const [resource,id,action]=path;
 if(resource!=='prospects'||action!=='phone'||request.method!=='GET')return null;
 if(!uuid.safeParse(id).success)return json({error:'Identifiant invalide'},400);
 const {data:p,error}=await db.from('prospects').select('id,project_id,siren,website,registry_opposition_at').eq('id',id).maybeSingle();
 if(error)throw Error('DATABASE_REQUEST_FAILED');
 if(!p)return json({error:'Prospect introuvable'},404);
 const log=(outcome:string)=>deps.log?.({component:'phone',outcome});
 const event=(kind:ProductKind)=>deps.event?deps.event(kind,p.project_id).catch(()=>{}):undefined;
 const refuse=(r:Refusal)=>{log(r);return json({error:PHONE_REFUSALS[r][0],code:r},PHONE_REFUSALS[r][1])};
 if(p.registry_opposition_at){log('REGISTRY_OPPOSITION');return json({error:REGISTRY_OPPOSITION.error,code:REGISTRY_OPPOSITION.code},409)}
 if(typeof p.siren!=='string'||!/^\d{9}$/.test(p.siren))return refuse('REGISTRY_IDENTITY_REQUIRED');
 const status=await db.rpc('phone_quota_status');if(status.error)throw Error('DATABASE_REQUEST_FAILED');
 const before=quotaOf(status.data);if(before.used>=before.limit)return refuse('PHONE_QUOTA_REACHED');
 let company:SireneCompany;
 try{company=await resolveCompany({name:'',city:null,siren:p.siren},deps.fetch??fetch)}
 catch(e){if(e instanceof PublicRecordsError&&e.message==='COMPANY_NOT_FOUND')return refuse('COMPANY_NOT_FOUND');if(e instanceof PublicRecordsError)return refuse('PUBLIC_RECORDS_UNAVAILABLE');throw e}
 const verdict=consentOf(company as never);
 if(verdict==='OPPOSED'){
  if(deps.writeCompanyCache){try{const row=parseCompany(company.siren,{results:[company]});if(row){await deps.writeCompanyCache([row]);await db.rpc('sync_registry_opposition',{p_prospect_id:p.id,p_siren:company.siren})}}catch{/* unchanged */}}
  log('REGISTRY_OPPOSITION');return json({error:REGISTRY_OPPOSITION.error,code:REGISTRY_OPPOSITION.code},409);
 }
 if(verdict==='UNKNOWN')return refuse('CONSENT_UNKNOWN');
 if(verdict!=='PROSPECTABLE')return refuse('NOT_PROSPECTABLE');
 const address=company.siege?.adresse?.replace(/\s+/g,' ').trim()||null;
 const show=async(source:'site'|'google',phones:FoundPhone[])=>{
  const c=await db.rpc('phone_quota_consume');if(c.error)throw Error('DATABASE_REQUEST_FAILED');
  const q=quotaOf(c.data);if(!q.allowed)return refuse('PHONE_QUOTA_REACHED');
  log(source==='site'?'FOUND_SITE':'FOUND_GOOGLE');await event(source==='site'?'phone_found_site':'phone_found_google');
  return json({status:'FOUND',source,phones,quota:{limit:q.limit,used:q.used}} satisfies PhoneAnswer);
 };
 const site=await lookupSitePhone(p.website,company,deps.fetchPage);
 if(site.status==='FOUND')return show('site',site.phones);
 if(deps.google){
  const g=await lookupGooglePhone(company,deps.google);
  if(g.status==='FOUND')return show('google',[g.phone]);
  if(g.status==='CAPPED'){log('GOOGLE_CAPPED');await event('phone_not_found');return json({status:'GOOGLE_CAPPED',address} satisfies PhoneAnswer)}
 }
 const created=company.date_creation&&/^\d{4}-\d{2}-\d{2}$/.test(company.date_creation)?dayNumber(parisDay(deps.now?.()??new Date()))-dayNumber(company.date_creation):null;
 log(`NOT_FOUND_${site.reason}`);await event('phone_not_found');
 return json({status:'NOT_FOUND',reason:site.reason,created_days:created!==null&&created>=0?created:null,address} satisfies PhoneAnswer);
}
