// « On s'est rencontrés à Toulouse » (owner request, 2 Jan. 2027): the short form behind the QR code of an event, prospectos.fr/rencontre.
// A person the owner has just met leaves a first name, what they sell, a professional e-mail and, if they wish, a phone number. Stored like
// a quote request (public.contact_requests, kind WATCH, migration 056: read by the administrator only, deleted after 12 months), without a
// migration: the origin and the first name go in `company`, which the cockpit already shows in its feed and its pipeline.
// Pure: validation, cleaning, labels; app/api/public/rencontre stores it.
import {CREATIONS_DEPARTMENTS,ofDepartment} from './company-creations.ts';
import {cleanLine,type RequestError} from './prospect-request.ts';
import {WATCH_LIMITS} from './watch-request.ts';
import {HOME_ZONE_PARAM} from '../onboarding/home-zone.ts';
import {MAP_ANCHOR,mapPlace} from '../home/map-link.ts';
import {RENCONTRE_ORIGIN} from './rencontre-origin.ts';

export const RENCONTRE_PATH='/rencontre',RENCONTRE_THANKS='/rencontre/merci',RENCONTRE_API='/api/public/rencontre';
export const RENCONTRE_DEPARTMENT='31';
export const RENCONTRE_LIMITS={first_name:60,activity:WATCH_LIMITS.activity,email:WATCH_LIMITS.email,phone:24} as const;
// A whole room behind one Wi-Fi: 60 an hour for one connection (owner request), instead of the 5 of the quote form.
export const RENCONTRE_RULE={bucket:'rencontre',limit:60,windowSeconds:3600} as const;

const EMAIL=/^[^\s@<>()",;:]+@[^\s@<>()",;:]+\.[a-z]{2,}$/i;
// Digits with the usual separators, 9 to 15 digits; empty is fine.
const PHONE=/^\+?[\d\s().-]+$/;
const validPhone=(v:string)=>{const n=v.replace(/\D/g,'').length;return PHONE.test(v)&&n>=9&&n<=15};
export type Rencontre={firstName:string;activity:string;email:string;phone:string;department:{code:string;name:string}};
export type RencontreError=RequestError|'FIRST_NAME_REQUIRED'|'PHONE_INVALID';

export function parseRencontre(body:unknown):{ok:true;request:Rencontre}|{ok:false;error:RencontreError}{
 if(!body||typeof body!=='object'||Array.isArray(body))return {ok:false,error:'INVALID_REQUEST'};
 const b=body as Record<string,unknown>;
 // The trap for robots: a field no person sees.
 if(cleanLine(b.website,200))return {ok:false,error:'SPAM'};
 const firstName=cleanLine(b.first_name,RENCONTRE_LIMITS.first_name);
 if(!firstName)return {ok:false,error:'FIRST_NAME_REQUIRED'};
 const activity=cleanLine(b.activity,RENCONTRE_LIMITS.activity);
 if(activity.length<3)return {ok:false,error:'ACTIVITY_REQUIRED'};
 const email=cleanLine(b.email,RENCONTRE_LIMITS.email).toLowerCase();
 if(!EMAIL.test(email))return {ok:false,error:'EMAIL_INVALID'};
 const phone=cleanLine(b.phone,RENCONTRE_LIMITS.phone);
 if(phone&&!validPhone(phone))return {ok:false,error:'PHONE_INVALID'};
 const department=CREATIONS_DEPARTMENTS.find(d=>d.code===cleanLine(b.department,3));
 if(!department)return {ok:false,error:'DEPARTMENT_INVALID'};
 if(b.consent!==true)return {ok:false,error:'CONSENT_REQUIRED'};
 return {ok:true,request:{firstName,activity,email,phone,department:{code:department.code,name:department.name}}};
}

// How it is stored, and read back by the cockpit: « Rencontre : Léa ».
export const rencontreRow=(r:Rencontre)=>({p_kind:'WATCH',p_activity:r.activity,p_target:'',p_department:r.department.code,p_email:r.email,
 p_company:RENCONTRE_ORIGIN+r.firstName,p_message:r.phone?`Téléphone : ${r.phone}`:''});

// The map shown after the form: the homepage map, already set on the department chosen; on the Haute-Garonne when that one has no map yet.
// ?zone= and not ?departement=, which counts a visit as coming from a department page.
export function rencontreMap(code:string):{href:string;label:string}{
 const d=CREATIONS_DEPARTMENTS.find(x=>x.code===code&&mapPlace(code))??CREATIONS_DEPARTMENTS.find(x=>x.code===RENCONTRE_DEPARTMENT)!;
 return {href:`/?${HOME_ZONE_PARAM}=${d.code}#${MAP_ANCHOR}`,label:`Voir la carte ${ofDepartment(d)}`};
}
