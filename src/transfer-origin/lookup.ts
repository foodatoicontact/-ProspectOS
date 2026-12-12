// The former head office of a move (migration 079; owner decisions, 7 and 12 Dec. 2026). A BODACC notice of a move publishes
// the NEW address only; the former one is read ONCE per move, in this order, and never guessed:
//  1. BODACC_HISTORY — ONE request per SIREN to the official BODACC API (same host as the notices' links), bounded: the
//     notices of the SIREN published BEFORE the move, the most recent first. The former place is the head-office address
//     (adresseSiegeSocial) of the most recent one whose head office differs from the new one. Precision (owner informed,
//     12 Dec. 2026): the notice just before the move may already carry the NEW address (accounts filed after the move,
//     published before its notice) — it is skipped, never taken as the former place. A notice of a natural person, a
//     cancellation, a notice cancelled by another one of the list, and the move's own notice are skipped.
//     NEVER an establishment's address (listeetablissements, adresseEtablissementPrincipal): a secondary establishment is
//     not a former head office.
//  2. REGISTRY_CLOSED_HEAD_OFFICE — only when 1 found nothing, and only when the register answers: the establishment the
//     register marks as the FORMER head office (ancien_siege === true), closed (etat_administratif 'F'). Any other
//     establishment, open or closed, is never used.
//  3. NOT_FOUND — the card and the email say « a transféré son siège à … ».
// Only the commune, its postal code and department are kept, with the notice they come from — never the street.
import {previousNoticeId} from '../domain/bodacc-notice.ts';
import {SIRENE_SEARCH} from '../discovery/public-records.ts';

export const BODACC_RECORDS='https://www.bodacc.fr/api/explore/v2.1/catalog/datasets/annonces-commerciales/records';
export const HISTORY_LIMIT=50;
const MAX_BYTES=2*1024*1024,TIMEOUT_MS=8000;
type Fetch=typeof fetch;
type Raw=Record<string,unknown>;
export type Place={commune:string|null;postal_code:string|null;department:string|null};
export type Origin={status:'FOUND';source:'BODACC_HISTORY'|'REGISTRY_CLOSED_HEAD_OFFICE';commune:string;postal_code:string;department:string|null;
 source_notice_id:string|null;source_url:string;source_published_on:string|null}|{status:'NOT_FOUND'};
export class LookupUnavailable extends Error{}

const obj=(v:unknown):Raw=>{if(v&&typeof v==='object'&&!Array.isArray(v))return v as Raw;if(typeof v==='string'&&v.trim().startsWith('{'))try{return JSON.parse(v) as Raw}catch{return {}}return {}};
const str=(v:unknown)=>typeof v==='string'?v.trim():'';
const fold=(s:string)=>s.normalize('NFD').replace(/[\u0300-\u036f]/g,'').toLowerCase().replace(/[^a-z0-9]+/g,' ').trim();
const CP=/^\d{5}$/;
// The department of a postal code (Corsica: 20000–20199 → 2A, 20200+ → 2B; overseas: three digits).
export function departmentOfPostalCode(cp:string):string|null{
 if(!CP.test(cp))return null;
 if(cp.startsWith('97')||cp.startsWith('98'))return cp.slice(0,3);
 if(cp.startsWith('20'))return Number(cp)<20200?'2A':'2B';
 return cp.slice(0,2);
}
export const samePlace=(a:{commune:string|null;postal_code:string|null},b:{commune:string|null;postal_code:string|null})=>
 !!a.postal_code&&a.postal_code===b.postal_code&&fold(a.commune??'')===fold(b.commune??'');

export function historyUrl(siren:string,before:string):string{
 if(!/^\d{9}$/.test(siren)||!/^\d{4}-\d{2}-\d{2}$/.test(before))throw Error('Invalid lookup');
 const reg=`${siren.slice(0,3)} ${siren.slice(3,6)} ${siren.slice(6)}`;
 return `${BODACC_RECORDS}?${new URLSearchParams({where:`registre like "${reg}" and dateparution<date'${before}'`,order_by:'dateparution desc',
  limit:String(HISTORY_LIMIT),select:'id,dateparution,typeavis,parutionavisprecedent,listepersonnes,url_complete'})}`;
}

// The head office a notice states — adresseSiegeSocial of a legal person, and nothing else.
function headOfficeOf(r:Raw):{commune:string;postal_code:string}|null{
 const lp=obj(r.listepersonnes);const p=Array.isArray(lp.personne)?obj(lp.personne[0]):obj(lp.personne);
 if(str(p.typePersonne)!=='pm')return null;
 const a=obj(p.adresseSiegeSocial);const cp=str(a.codePostal),commune=str(a.ville).slice(0,120);
 return CP.test(cp)&&commune?{commune,postal_code:cp}:null;
}

/** Pure: the former head office from the SIREN's notices published before the move (any order). */
export function originFromHistory(rows:readonly Raw[],moved:Place&{source_id:string;published_on:string}):Origin{
 const cancelled=new Set(rows.filter(r=>/annulation/i.test(str(r.typeavis))).map(r=>previousNoticeId(r.parutionavisprecedent)).filter(Boolean));
 const sorted=[...rows].filter(r=>/^\d{4}-\d{2}-\d{2}$/.test(str(r.dateparution))&&str(r.dateparution)<moved.published_on)
  .sort((a,b)=>str(b.dateparution).localeCompare(str(a.dateparution))||str(b.id).localeCompare(str(a.id)));
 for(const r of sorted){
  const id=str(r.id);
  if(id===moved.source_id||/annulation/i.test(str(r.typeavis))||cancelled.has(id))continue;
  const h=headOfficeOf(r);if(!h)continue;
  if(samePlace(h,moved))continue;// the new address already: an earlier notice holds the former one
  const url=str(r.url_complete);
  if(!/^https:\/\/www\.bodacc\.fr\//.test(url)||!/^[A-Z]{1,2}\d{6,14}$/.test(id))continue;
  return {status:'FOUND',source:'BODACC_HISTORY',...h,department:departmentOfPostalCode(h.postal_code),source_notice_id:id,source_url:url.slice(0,500),source_published_on:str(r.dateparution)};
 }
 return {status:'NOT_FOUND'};
}

/** Pure: the register's FORMER head office (ancien_siege, closed) — never any other establishment. */
export function originFromRegistry(company:Raw|null,siren:string,moved:Place):Origin{
 const list=Array.isArray(company?.matching_etablissements)?company!.matching_etablissements as Raw[]:[];
 for(const e of list){
  if(e.ancien_siege!==true||e.etat_administratif!=='F'||e.est_siege===true)continue;
  const cp=str(e.code_postal),commune=str(e.libelle_commune).slice(0,120);
  if(!CP.test(cp)||!commune||samePlace({commune,postal_code:cp},moved))continue;
  return {status:'FOUND',source:'REGISTRY_CLOSED_HEAD_OFFICE',commune,postal_code:cp,department:departmentOfPostalCode(cp),source_notice_id:null,
   source_url:`https://annuaire-entreprises.data.gouv.fr/entreprise/${siren}`,source_published_on:null};
 }
 return {status:'NOT_FOUND'};
}

async function getJson(url:string,fetchImpl:Fetch):Promise<Raw>{
 let res:Response;
 try{res=await fetchImpl(url,{headers:{accept:'application/json'},redirect:'error',signal:AbortSignal.timeout(TIMEOUT_MS)})}catch{throw new LookupUnavailable('network')}
 if(!res.ok)throw new LookupUnavailable(`http_${res.status}`);
 const text=await res.text();if(text.length>MAX_BYTES)throw new LookupUnavailable('too_large');
 try{return obj(JSON.parse(text))}catch{throw new LookupUnavailable('not_json')}
}

/**
 * The former head office of every move of ONE SIREN, with one BODACC request (read up to the most recent move). Each move
 * is answered from the notices published before IT — an older move never takes the place the company left later.
 * The history must answer (else LookupUnavailable: nothing is stored, the moves are looked up again next time); the
 * register is asked at most once, only when the history found nothing for a move, and its silence is not an error.
 */
type Moved=Place&{source_id:string;published_on:string};
export async function lookupOrigins(siren:string,moves:readonly Moved[],fetchImpl:Fetch):Promise<Origin[]>{
 if(!moves.length)return [];
 const latest=moves.reduce((a,b)=>b.published_on>a.published_on?b:a);
 const body=await getJson(historyUrl(siren,latest.published_on),fetchImpl);
 if(!Array.isArray(body.results))throw new LookupUnavailable('bad_shape');
 const rows=body.results as Raw[];
 let company:Raw|null|undefined;// undefined: the register was not asked yet
 const out:Origin[]=[];
 for(const m of moves){
  const found=originFromHistory(rows,m);
  if(found.status==='FOUND'){out.push(found);continue}
  if(company===undefined){
   try{
    const url=new URL(SIRENE_SEARCH);url.searchParams.set('q',siren);url.searchParams.set('per_page','1');
    const reg=await getJson(url.href,fetchImpl);
    company=Array.isArray(reg.results)?(reg.results as Raw[]).find(c=>c?.siren===siren)??null:null;
   }catch{company=null}
  }
  out.push(originFromRegistry(company,siren,m));
 }
 return out;
}
