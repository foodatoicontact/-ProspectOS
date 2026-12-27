// GET /prospects/:id/contact — PR B1, « Joindre le décideur » (owner decision, 5 Dec. 2026). The register is read LIVE,
// by the prospect's own SIREN, each time the person asks: the executives (natural persons: first names, last name, office —
// never a date of birth) and the head office's address. Nothing of it is written anywhere: no table, no cache, no log line
// carries a name or an address (the log says only the outcome and how many people were read).
// Only for a company that may be prospected (src/domain/prospecting-consent.ts): public data, active, a legal person, no
// opposition to prospecting. A company found opposed here is recorded as such (migration 063) — best effort — and nothing
// is shown. A reading, so it stays open once a trial has ended (src/server/read-only.ts gates writes only).
import {z} from 'zod';
import type {SupabaseClient} from '@supabase/supabase-js';
import {resolveCompany,executivesOf,PublicRecordsError,SIRENE_PAGE,type SireneCompany} from '../discovery/public-records.ts';
import {consentOf} from '../domain/prospecting-consent.ts';
import {parseCompany} from '../collect/enrich.ts';
import {REGISTRY_OPPOSITION} from '../outreach/workflow.ts';
import type {ContactSheet} from './contact-sheet.ts';

export const CONTACT_PEOPLE_MAX=3;
type Json=(data:unknown,status?:number)=>Response;
export type ContactDeps={fetch?:typeof fetch;writeCompanyCache?:(rows:unknown[])=>Promise<unknown>;log?:(e:Record<string,string|number|null>)=>void};
export const CONTACT_REFUSALS={
 REGISTRY_IDENTITY_REQUIRED:['Identifiez d’abord l’entreprise au registre (bouton « Registres publics ») : le dirigeant est lu à partir de son SIREN.',409],
 NOT_PROSPECTABLE:['Cette entreprise n’est pas prospectable : données non publiques, entreprise fermée ou entreprise individuelle. Aucun contact n’est affiché.',409],
 CONSENT_UNKNOWN:['Le registre n’a pas répondu : nous ne savons pas si cette entreprise s’est opposée à la prospection. Réessayez plus tard.',503],
 PUBLIC_RECORDS_UNAVAILABLE:['Registre public momentanément indisponible. Réessayez dans un instant.',503],
 COMPANY_NOT_FOUND:['Aucune entreprise ne porte ce SIREN dans le registre.',404],
} as const satisfies Record<string,readonly [string,number]>;
type Refusal=keyof typeof CONTACT_REFUSALS;
const uuid=z.string().uuid();

// The sheet a person may see, or why there is none. Pure: the route below and the tests share it.
export function contactSheetOf(company:SireneCompany):{ok:true;sheet:ContactSheet}|{ok:false;reason:'OPPOSED'|'NOT_PROSPECTABLE'|'CONSENT_UNKNOWN'}{
 const verdict=consentOf(company as never);
 if(verdict==='OPPOSED')return {ok:false,reason:'OPPOSED'};
 if(verdict==='UNKNOWN')return {ok:false,reason:'CONSENT_UNKNOWN'};
 if(verdict!=='PROSPECTABLE')return {ok:false,reason:'NOT_PROSPECTABLE'};
 const name=(company.nom_raison_sociale||company.nom_complet||company.siren).replace(/\s+/g,' ').trim();
 const address=company.siege?.adresse?.replace(/\s+/g,' ').trim()||null;
 const people=executivesOf(company,CONTACT_PEOPLE_MAX).map(d=>({first_names:d.prenoms,last_name:d.nom,role:d.qualite}));
 return {ok:true,sheet:{siren:company.siren,name,address,people,source_url:SIRENE_PAGE(company.siren)}};
}

export async function handleContactSheet(request:Request,path:string[],db:SupabaseClient,json:Json,deps:ContactDeps={}):Promise<Response|null>{
 const [resource,id,action]=path;
 if(resource!=='prospects'||action!=='contact'||request.method!=='GET')return null;
 if(!uuid.safeParse(id).success)return json({error:'Identifiant invalide'},400);
 const {data:p,error}=await db.from('prospects').select('id,siren,registry_opposition_at').eq('id',id).maybeSingle();
 if(error)throw Error('DATABASE_REQUEST_FAILED');
 if(!p)return json({error:'Prospect introuvable'},404);
 const log=(outcome:string,people:number|null=null)=>deps.log?.({component:'contact_sheet',outcome,people});
 const refuse=(r:Refusal)=>{log(r);return json({error:CONTACT_REFUSALS[r][0],code:r},CONTACT_REFUSALS[r][1])};
 if(p.registry_opposition_at){log('REGISTRY_OPPOSITION');return json({error:REGISTRY_OPPOSITION.error,code:REGISTRY_OPPOSITION.code},409)}
 if(typeof p.siren!=='string'||!/^\d{9}$/.test(p.siren))return refuse('REGISTRY_IDENTITY_REQUIRED');
 let company:SireneCompany;
 try{company=await resolveCompany({name:'',city:null,siren:p.siren},deps.fetch??fetch)}
 catch(e){if(e instanceof PublicRecordsError&&e.message==='COMPANY_NOT_FOUND')return refuse('COMPANY_NOT_FOUND');if(e instanceof PublicRecordsError)return refuse('PUBLIC_RECORDS_UNAVAILABLE');throw e}
 const r=contactSheetOf(company);
 if(!r.ok){
  if(r.reason==='OPPOSED'){
   // The register now says « opposed »: the record is marked (cache written by the server, flag set by the member's own
   // call — migration 063). Best effort: the answer is the refusal either way.
   if(deps.writeCompanyCache){try{const row=parseCompany(company.siren,{results:[company]});if(row){await deps.writeCompanyCache([row]);await db.rpc('sync_registry_opposition',{p_prospect_id:p.id,p_siren:company.siren})}}catch{/* unchanged */}}
   log('REGISTRY_OPPOSITION');return json({error:REGISTRY_OPPOSITION.error,code:REGISTRY_OPPOSITION.code},409);
  }
  return refuse(r.reason);
 }
 log('OK',r.sheet.people.length);
 return json(r.sheet);
}
