// Discovery from the BODACC: companies that have just BOUGHT a business (reprise de fonds de commerce, d'établissement),
// family « Ventes et cessions » of the official announcements published by the DILA (open data, Licence Ouverte 2.0),
// read through its Opendatasoft API. A buyer has to review its contracts, suppliers and tools: the notice is a dated,
// public reason to be contacted — still a CANDIDATE that a person reviews, never evidence, never scored.
//
// What is kept, and only this:
//  - initial notices (typeavis "annonce") that announce a purchase of a business by the shared rule
//    (src/domain/bodacc-purchase.ts): « Achat d'un fonds / d'un établissement… », « Mise en activité d'une société suite
//    à achat » (the company created to take a business over — added 25 nov. 2026) and the catch-all « Autre achat, apport,
//    attribution » when the origin of the business or the act's text says the business was sold; contributions, mergers,
//    attributions and sales ordered in a collective proceeding are not purchases. The same buyer twice is one candidate
//    (its newest notice);
//  - the BUYER, and only a legal entity (typePersonne "pm") whose RCS number is one of the notice's registered
//    numbers: a sole trader's notice names a person and is never kept. The trader field (commercant) is not even requested,
//    and the act's free text (descriptif), which can name a private person, is only matched against fixed patterns by the
//    shared rules (owner decisions, 25 and 26 nov. 2026) — nothing of it is kept;
//  - the SELLER (owner decision, 26 nov. 2026, src/domain/bodacc-seller.ts): its SIREN when it is a company, otherwise
//    only « personne physique, non affiché » — never a name, an address or a number of a natural person;
//  - « Entreprises ayant cédé un fonds » (sale_party 'seller'): the companies that SOLD a business in the zone and period,
//    of the NAF codes asked (56 = restauration), read from the collected sales and the company register (migration 058,
//    public.sale_sellers): companies only, never a sole trader, never a company that objects to prospecting;
//  - owner rule (5 Dec. 2026, src/domain/prospecting-consent.ts): a buyer the register says OPPOSED to prospecting is never
//    a candidate, nor one the register cannot answer for yet (tried again at the next search) — counted, never named;
//  - the place, activity and trade name of the business bought, the publication date and the official notice URL.
// Fixed host, bounded size and time, redirects refused, the zone and the period are built here from validated codes.
import {CandidateSchema,type Candidate,type DiscoveryInput,type DiscoveryProvider,type ProviderSearchReport} from '../types.ts';
import {resolveRegistryZone,type RegistryZone} from '../registry/zone.ts';
import {purchaseOf,saleCategory} from '../../domain/bodacc-purchase.ts';
import {previousNoticeId} from '../../domain/bodacc-notice.ts';
import {sellerOf} from '../../domain/bodacc-seller.ts';
import {zoneDepartments} from '../registry/zone.ts';
import {lookupConsent} from '../registry/consent-lookup.ts';
import type {ConsentVerdict} from '../../domain/prospecting-consent.ts';

export const BODACC_RECORDS='https://bodacc-datadila.opendatasoft.com/api/explore/v2.1/catalog/datasets/annonces-commerciales/records';
export const BODACC_SALES_PROVENANCE={source:'BODACC — annonces commerciales, Ventes et cessions (DILA)',licence:'Licence Ouverte 2.0 (Etalab)'};
export const BODACC_SALES_LABEL='Reprises de commerces — annonces BODACC';
// Purchases published over the last 90 days, newest first; at most 5 pages of 100 notices per search.
export const SALES_WINDOW_DAYS=90;
const PAGE_SIZE=100,MAX_PAGES=5;
export const SALES_REQUEST_TIMEOUT_MS=15000;
export const SALES_TIME_BUDGET_MS=30000;
const MAX_RESPONSE_BYTES=3_000_000;
const NOTICE_URL=/^https:\/\/www\.bodacc\.fr\/pages\/annonces-commerciales-detail\/\?q\.id=id:[A-Za-z0-9]{1,40}$/;
const DEPT=/^(?:\d{2}|2[AB]|97\d)$/;
const REGION=/^\d{2}$/;

class SalesRequestError extends Error{}
async function readBounded(res:Response):Promise<unknown>{
 const reader=res.body?.getReader();if(!reader)throw new SalesRequestError('INVALID_RESPONSE');
 let total=0;const chunks:Uint8Array[]=[];
 try{while(true){const {done,value}=await reader.read();if(done)break;total+=value.length;if(total>MAX_RESPONSE_BYTES)throw new SalesRequestError('RESPONSE_TOO_LARGE');chunks.push(value)}}finally{await reader.cancel().catch(()=>{})}
 const bytes=new Uint8Array(total);let offset=0;for(const c of chunks){bytes.set(c,offset);offset+=c.length}
 try{return JSON.parse(new TextDecoder().decode(bytes))}catch{throw new SalesRequestError('INVALID_RESPONSE')}
}

const day=(d:Date)=>d.toISOString().slice(0,10);
// Initial notices, and the notices of cancellation (owner decision, 26 nov. 2026): a purchase cancelled by a later notice
// is never a candidate. Newest first, a cancellation is read before the notice it cancels.
export const NOTICE_TYPES='(typeavis="annonce" or typeavis="annulation")';
export type CancellationRead={cancelled:Set<string>};
// A notice of cancellation → the id it cancels is remembered, and true (it is not a notice to read). Pure on the set.
export function readCancellation(rec:unknown,state:CancellationRead):boolean{
 const r=rec as Record<string,unknown>|null;
 if(!r||String(r.typeavis??'')!=='annulation')return false;
 const target=previousNoticeId(r.parutionavisprecedent);if(target)state.cancelled.add(target);
 return true;
}
// The zone as the BODACC codes it: the department number, or the INSEE region code (an integer field there).
export function salesZoneClause(zone:RegistryZone):string{
 if(zone.kind==='department'){if(!DEPT.test(zone.code))throw new SalesRequestError('ZONE_INVALID');return `numerodepartement="${zone.code}"`}
 if(zone.kind==='departments'){if(!zone.codes.length||zone.codes.some(c=>!DEPT.test(c)))throw new SalesRequestError('ZONE_INVALID');return `(${zone.codes.map(c=>`numerodepartement="${c}"`).join(' or ')})`}
 if(zone.kind==='country')throw new SalesRequestError('ZONE_INVALID');// never reached: resolveRegistryZone has no country zone
 if(!REGION.test(zone.code))throw new SalesRequestError('ZONE_INVALID');
 return `region_code=${Number(zone.code)}`;
}
export function salesUrl(zone:RegistryZone,now:Date,page:number,days:number=SALES_WINDOW_DAYS):URL{
 const u=new URL(BODACC_RECORDS);
 const from=new Date(now.getTime()-days*86_400_000);
 // Only the fields needed: no trader name (commercant), whose seller part can be a private person. The previous owners are
 // read in memory by src/domain/bodacc-seller.ts: a company's SIREN, or the fact that it is a natural person — nothing else.
 u.searchParams.set('select','id,dateparution,typeavis,parutionavisprecedent,url_complete,registre,acte,listeetablissements,listepersonnes,listeprecedentproprietaire');
 u.searchParams.set('where',`familleavis="vente" and ${NOTICE_TYPES} and ${salesZoneClause(zone)} and dateparution>=date'${day(from)}'`);
 u.searchParams.set('order_by','dateparution desc');
 u.searchParams.set('limit',String(PAGE_SIZE));u.searchParams.set('offset',String((page-1)*PAGE_SIZE));
 return u;
}

// B6: the purchases this company announced (it is the registered buyer), last 24 months, newest first. Same fields as the
// search, never the trader's name.
export function salesBySirenUrl(siren:string,now:Date):URL{
 if(!/^\d{9}$/.test(siren))throw new SalesRequestError('SIREN_INVALID');
 const u=new URL(BODACC_RECORDS);const from=new Date(now.getTime()-730*86_400_000);
 u.searchParams.set('select','id,dateparution,typeavis,parutionavisprecedent,url_complete,registre,acte,listeetablissements,listepersonnes,listeprecedentproprietaire');
 u.searchParams.set('where',`familleavis="vente" and ${NOTICE_TYPES} and registre like "${siren}" and dateparution>=date'${day(from)}'`);
 u.searchParams.set('order_by','dateparution desc');u.searchParams.set('limit','10');
 return u;
}
export async function fetchSalesBySiren(siren:string,request:typeof fetch,now=new Date()):Promise<SalesNotice[]>{
 const res=await request(salesBySirenUrl(siren,now),{headers:{accept:'application/json'},signal:AbortSignal.timeout(SALES_REQUEST_TIMEOUT_MS),redirect:'error'});
 if(!res.ok){await res.body?.cancel().catch(()=>{});throw new SalesRequestError(`HTTP_${res.status}`)}
 const body=await readBounded(res) as {results?:unknown[]};
 const state:CancellationRead={cancelled:new Set()};const out:SalesNotice[]=[];
 for(const rec of Array.isArray(body?.results)?body.results:[]){
  if(readCancellation(rec,state))continue;
  const r=readSalesNotice(rec);if('notice' in r&&r.notice.siren===siren&&!state.cancelled.has(r.notice.id))out.push(r.notice);
 }
 return out;
}
const parse=(v:unknown):unknown=>{if(typeof v!=='string')return v;try{return JSON.parse(v)}catch{return null}};
const str=(v:unknown,max:number)=>typeof v==='string'&&v.trim()?v.replace(/\s+/g,' ').trim().slice(0,max):null;
// A notice's free-text phrase (activity, trade name) without its closing punctuation: it is quoted inside our own sentences
// (« : restauration, Montpellier. »), where « restauration., » read as a typo (demo video, 3 Dec. 2026).
export const phrase=(v:unknown,max:number)=>{const t=str(v,max)?.replace(/[\s.;,:]+$/,'');return t?t:null};
const digits=(v:unknown)=>typeof v==='string'?v.replace(/\D/g,''):'';
const list=(v:unknown):unknown[]=>Array.isArray(v)?v:v==null?[]:[v];

export type SaleSeller={kind:'PM';siren:string}|{kind:'PP'}|{kind:'UNKNOWN'};
export type SalesNotice={id:string;published:string;url:string;category:string;siren:string;buyer:string;activity:string|null;tradeName:string|null;
 establishment:string|null;city:string|null;postalCode:string|null;seller:SaleSeller};
export type SalesRejection='CANCELLED'|'NOT_A_PURCHASE'|'FORCED_SALE'|'NOT_A_LEGAL_ENTITY'|'NO_BUYER_IDENTITY'|'INVALID_NOTICE';
// One notice → the purchase it announces, or why it is not kept. Pure.
export function readSalesNotice(rec:unknown):{notice:SalesNotice}|{reject:SalesRejection}{
 const r=rec as Record<string,unknown>|null;
 if(!r||typeof r!=='object')return {reject:'INVALID_NOTICE'};
 // The shared rule (src/domain/bodacc-purchase.ts): category of the sale and origin of the business, never the act's text.
 const verdict=purchaseOf(r.acte,r.listeetablissements);
 if(!verdict.purchase)return {reject:verdict.reason};
 const category=str(saleCategory(r.acte),200);
 if(!category)return {reject:'NOT_A_PURCHASE'};
 const people=list((parse(r.listepersonnes) as {personne?:unknown}|null)?.personne) as Array<Record<string,unknown>>;
 if(!people.length)return {reject:'NO_BUYER_IDENTITY'};
 const buyer=people[0]!;
 if(buyer?.typePersonne!=='pm')return {reject:'NOT_A_LEGAL_ENTITY'};
 const siren=digits((buyer.numeroImmatriculation as {numeroIdentification?:unknown}|undefined)?.numeroIdentification);
 const registered=list(r.registre).map(digits);
 const name=str(buyer.denomination,200);
 if(!/^\d{9}$/.test(siren)||!registered.includes(siren)||!name)return {reject:'NO_BUYER_IDENTITY'};
 const url=str(r.url_complete,300),id=str(r.id,40),published=str(r.dateparution,10);
 if(!url||!NOTICE_URL.test(url)||!id||!published||!/^\d{4}-\d{2}-\d{2}$/.test(published))return {reject:'INVALID_NOTICE'};
 const site=list((parse(r.listeetablissements) as {etablissement?:unknown}|null)?.etablissement)[0] as Record<string,unknown>|undefined;
 const address=site?.adresse as Record<string,unknown>|undefined;
 const sv=sellerOf(r.listeprecedentproprietaire,r.acte,r.listeetablissements);
 const seller:SaleSeller=sv.kind==='PM'?{kind:'PM',siren:sv.siren}:{kind:sv.kind};
 return {notice:{id,published,url,category,siren,buyer:name,activity:phrase(site?.activite,300),tradeName:phrase(site?.enseigne,120),establishment:str(site?.qualiteEtablissement,80),
  city:str(address?.ville,120),postalCode:/^\d{5}$/.test(String(address?.codePostal??''))?String(address!.codePostal):null,seller}};
}

// The brief's activity words, against the activity and trade name of the business bought. Words that only say
// "a business was bought" filter nothing: with no other word, every purchase of the zone is kept.
const GENERIC=new Set(['reprise','reprises','repreneur','repreneurs','rachat','rachats','achat','achats','cession','cessions','vente','ventes','fonds','commerce','commerces',
 'entreprise','entreprises','societe','societes','tous','toutes','tout','activite','activites','secteur','secteurs','recent','recente','recents','recentes','nouveau','nouveaux','les','des','pour','dans']);
const fold=(s:string)=>s.normalize('NFD').replace(/[̀-ͯ]/g,'').toLowerCase();
export function activityStems(words:readonly string[]):string[]{
 const out=new Set<string>();
 for(const w of words)for(const t of fold(w).split(/[^a-z0-9]+/))if(t.length>=4&&!GENERIC.has(t))out.add(t.slice(0,6));
 return [...out];
}
export function matchesActivity(n:Pick<SalesNotice,'activity'|'tradeName'>,stems:readonly string[]):boolean{
 if(!stems.length)return true;
 const tokens=fold(`${n.activity??''} ${n.tradeName??''}`).split(/[^a-z0-9]+/).filter(Boolean);
 return stems.some(s=>tokens.some(t=>t.startsWith(s)));
}

export type SalesReport={examined:number;kept:number;rejected:Partial<Record<SalesRejection|'OTHER_ACTIVITY'|'OPPOSED_TO_PROSPECTING'|'CONSENT_UNKNOWN'|'NOT_PROSPECTABLE',number>>;duplicates:number;stems:string[]};
// The sellers' search reads the database (migration 058, public.sale_sellers) with the server's privileged client. This
// module is also part of the browser's bundle (providerSpecificFilters), so it never imports that client: the server
// registers the reader (src/discovery/sellers-reader.server.ts, imported by the API route); the tests inject theirs.
// Answers the rows of public.sale_sellers, or {rows, opposed_hidden} with the count of the zone's sellers left out because
// they refused prospecting (migration 063, public.sale_sellers_opposed).
export type SellersReader=(args:{p_departments:string[];p_since:string;p_naf_prefixes:string[];p_limit:number})=>Promise<unknown>;
let registeredReader:SellersReader|null=null;
export function registerSellersReader(fn:SellersReader){registeredReader=fn}
async function defaultSellersReader(args:Parameters<SellersReader>[0]):Promise<unknown>{
 if(!registeredReader)throw Error('SELLERS_UNAVAILABLE');
 return registeredReader(args);
}
export type SellerRow={role:'seller';siren:string;name:string;naf:string|null;department:string|null;commune:string|null;active:boolean;
 sale:{notice_id:string;published:string;url:string;activity:string|null;department:string|null;commune:string|null}};
const NAF=/^\d{2}\.\d{2}[A-Z]$/;
// One row of public.sale_sellers → a seller, or null when anything is off (never a guess).
export function readSellerRow(v:unknown):SellerRow|null{
 const r=v as Record<string,any>|null;const sale=r?.sale as Record<string,any>|undefined;
 if(!r||!/^\d{9}$/.test(String(r.siren))||typeof r.name!=='string'||!r.name.trim()||!sale)return null;
 const url=String(sale.url??''),published=String(sale.published??'');
 if(!NOTICE_URL.test(url)||!/^\d{4}-\d{2}-\d{2}$/.test(published)||!str(sale.notice_id,40))return null;
 return {role:'seller',siren:String(r.siren),name:r.name.trim().slice(0,200),naf:NAF.test(String(r.naf))?String(r.naf):null,
  department:typeof r.department==='string'?r.department:null,commune:str(r.commune,120),active:r.active!==false,
  sale:{notice_id:str(sale.notice_id,40)!,published,url,activity:phrase(sale.activity,300),department:typeof sale.department==='string'?sale.department:null,commune:str(sale.commune,120)}};
}
export type ConsentLookup=(sirens:string[])=>Promise<Map<string,ConsentVerdict>>;
type Options={fetch?:typeof fetch;now?:()=>Date;timeoutMs?:number;timeBudgetMs?:number;maxPages?:number;sellers?:SellersReader;consent?:ConsentLookup};

export class BodaccSalesProvider implements DiscoveryProvider {
 id='bodacc_sales';mode='live' as const;lastSearch?:ProviderSearchReport;lastSales?:SalesReport;
 private sellers:SellersReader;private consent:ConsentLookup;private request:typeof fetch;private now:()=>Date;private timeoutMs:number;private budgetMs:number;private maxPages:number;
 constructor(o:Options={}){this.sellers=o.sellers??defaultSellersReader;this.request=o.fetch??fetch;this.consent=o.consent??(sirens=>lookupConsent(sirens,{fetch:this.request}));this.now=o.now??(()=>new Date());this.timeoutMs=o.timeoutMs??SALES_REQUEST_TIMEOUT_MS;this.budgetMs=o.timeBudgetMs??SALES_TIME_BUDGET_MS;this.maxPages=o.maxPages??MAX_PAGES}

 // « Entreprises ayant cédé un fonds »: companies only (the register says so), of the NAF codes asked, in the zone and period.
 private async searchSellers(input:DiscoveryInput,report:ProviderSearchReport):Promise<SellerRow[]>{
  const departments=zoneDepartments(input.location);
  if(!departments?.length){report.failure_codes.push('BODACC_ZONE_UNMAPPED');return []}
  const days=input.optional_filters.period_days??SALES_WINDOW_DAYS;
  const since=new Date(this.now().getTime()-days*86_400_000).toISOString().slice(0,10);
  report.queries_planned=1;report.requests_sent=1;
  let rows:unknown;
  try{rows=await this.sellers({p_departments:departments,p_since:since,p_naf_prefixes:input.optional_filters.naf_prefixes??[],p_limit:input.max_results})}
  catch{report.requests_failed=1;report.failure_codes.push('SELLERS_UNAVAILABLE');throw Error('BODACC_UNAVAILABLE')}
  report.requests_answered=1;
  const wrapped=rows&&!Array.isArray(rows)&&typeof rows==='object'?rows as {rows?:unknown;opposed_hidden?:unknown}:null;
  const list=wrapped?wrapped.rows:rows;
  const hidden=Number(wrapped?.opposed_hidden);if(Number.isInteger(hidden)&&hidden>=0)report.opposed_hidden=hidden;
  const out=(Array.isArray(list)?list:[]).map(readSellerRow).filter((x):x is SellerRow=>!!x).slice(0,input.max_results);
  this.lastSales={examined:Array.isArray(list)?list.length:0,kept:out.length,rejected:{},duplicates:0,stems:[]};
  return out;
 }
 async searchCompanies(input:DiscoveryInput):Promise<Array<SalesNotice|SellerRow>>{
  const report:ProviderSearchReport={queries_planned:0,requests_sent:0,requests_failed:0,failure_codes:[],country:'FR',country_reason:'bodacc_fr'};this.lastSearch=report;
  if(input.optional_filters.sale_party==='seller')return this.searchSellers(input,report);
  const days=input.optional_filters.period_days??SALES_WINDOW_DAYS;
  const stems=activityStems([...input.categories,input.query]);
  const sales:SalesReport={examined:0,kept:0,rejected:{},duplicates:0,stems};this.lastSales=sales;
  const zone=resolveRegistryZone(input.location);
  if(!zone){report.failure_codes.push('BODACC_ZONE_UNMAPPED');return []}
  report.queries_planned=1;
  const started=Date.now(),now=this.now();let answered=0;
  const out:SalesNotice[]=[];const seen=new Set<string>();const cancellations:CancellationRead={cancelled:new Set()};
  for(let page=1;page<=this.maxPages&&out.length<input.max_results;page++){
   if(Date.now()-started>=this.budgetMs){report.failure_codes.push('TIME_BUDGET_REACHED');break}
   let body:{results?:unknown[]};
   try{
    report.requests_sent++;
    const res=await this.request(salesUrl(zone,now,page,days),{headers:{accept:'application/json'},signal:AbortSignal.timeout(this.timeoutMs),redirect:'error'});
    if(!res.ok){await res.body?.cancel().catch(()=>{});report.requests_failed++;report.failure_codes.push(`HTTP_${res.status}`);break}
    body=await readBounded(res) as typeof body;
    if(!Array.isArray(body?.results))throw new SalesRequestError('INVALID_RESPONSE');
    answered++;
   }catch(error){const name=(error as {name?:unknown})?.name;
    report.requests_failed++;report.failure_codes.push(error instanceof SalesRequestError?error.message:name==='TimeoutError'||name==='AbortError'?'TIMEOUT':'NETWORK_ERROR');break}
   const results=body.results!;const pageNotices:SalesNotice[]=[];
   for(const rec of results){
    if(readCancellation(rec,cancellations))continue;
    sales.examined++;
    const read=readSalesNotice(rec);
    if('notice' in read&&cancellations.cancelled.has(read.notice.id)){sales.rejected.CANCELLED=(sales.rejected.CANCELLED??0)+1;continue}
    if('reject' in read){sales.rejected[read.reject]=(sales.rejected[read.reject]??0)+1;continue}
    if(!matchesActivity(read.notice,stems)){sales.rejected.OTHER_ACTIVITY=(sales.rejected.OTHER_ACTIVITY??0)+1;continue}
    // One company, one candidate: its most recent purchase (notices come newest first).
    if(seen.has(read.notice.siren)){sales.duplicates++;continue}
    seen.add(read.notice.siren);pageNotices.push(read.notice);
   }
   // Owner rule (5 Dec. 2026): the register's word on prospecting, for this page's buyers, before any is kept.
   if(pageNotices.length){
    const verdicts=await this.consent(pageNotices.map(n=>n.siren));
    for(const n of pageNotices){
     if(out.length>=input.max_results)break;
     const v=verdicts.get(n.siren)??'UNKNOWN';
     if(v==='PROSPECTABLE'){out.push(n);continue}
     const reason=v==='OPPOSED'?'OPPOSED_TO_PROSPECTING':v==='EXCLUDED'?'NOT_PROSPECTABLE':'CONSENT_UNKNOWN';
     sales.rejected[reason]=(sales.rejected[reason]??0)+1;
    }
    report.opposed_hidden=sales.rejected.OPPOSED_TO_PROSPECTING??0;
   }
   if(results.length<PAGE_SIZE)break;
  }
  report.requests_answered=answered;
  // No request answered: an explicit failure (its Discovery unit is given back), never an empty success.
  if(report.requests_sent&&!answered)throw Error('BODACC_UNAVAILABLE');
  sales.kept=out.length;
  return out;
 }
 async fetchCompanyDetails(candidate:Candidate){return candidate}
 normalizeResult(raw:unknown):Candidate{
  if((raw as SellerRow)?.role==='seller')return this.normalizeSeller(raw as SellerRow);
  const n=raw as SalesNotice;
  if(!n||!/^\d{9}$/.test(n.siren??'')||!n.buyer||!NOTICE_URL.test(n.url??''))throw Error('BODACC_SALES_RESULT_INVALID');
  const date=new Intl.DateTimeFormat('fr-FR',{dateStyle:'long',timeZone:'Europe/Paris'}).format(new Date(`${n.published}T12:00:00Z`));
  const what=[n.activity,n.tradeName?`enseigne ${n.tradeName}`:null].filter(Boolean).join(', ');
  const now=new Date().toISOString();
  return CandidateSchema.parse({name:n.buyer.slice(0,200),canonical_url:null,website:null,city:n.city,address:null,phone:null,discovered_source:this.id,
   source_url:n.url,source_title:`Reprise publiée au BODACC le ${date}${what?` : ${what}`:''}`.slice(0,300),discovery_timestamp:now,confidence:1,
   raw_metadata:{source_class:'COMPANY_CANDIDATE',source_type:'legal_announcement',entity_type:'COMPANY',company_name:n.buyer,company_name_status:'RESOLVED',company_domain_status:'UNKNOWN',siren:n.siren,
    admissibility:{admissible:true,reason_code:'ADMISSIBLE',rule:'bodacc_purchase_by_legal_entity'},
    bodacc_sale:{notice_id:n.id,published:n.published,category:n.category,activity:n.activity,trade_name:n.tradeName,establishment:n.establishment,city:n.city,postal_code:n.postalCode,
     seller:n.seller},
    provenance:{...BODACC_SALES_PROVENANCE,endpoint:BODACC_RECORDS,retrieved_at:now}},
   deduplication_key:`siren:${n.siren}`});
 }
 private normalizeSeller(n:SellerRow):Candidate{
  if(!readSellerRow(n))throw Error('BODACC_SALES_RESULT_INVALID');
  const date=new Intl.DateTimeFormat('fr-FR',{dateStyle:'long',timeZone:'Europe/Paris'}).format(new Date(`${n.sale.published}T12:00:00Z`));
  const now=new Date().toISOString();
  return CandidateSchema.parse({name:n.name,canonical_url:null,website:null,city:n.commune,address:null,phone:null,discovered_source:this.id,
   source_url:n.sale.url,source_title:`A cédé un fonds, annonce publiée au BODACC le ${date}${n.sale.activity?` : ${n.sale.activity}`:''}`.slice(0,300),discovery_timestamp:now,confidence:1,
   raw_metadata:{source_class:'COMPANY_CANDIDATE',source_type:'legal_announcement',entity_type:'COMPANY',company_name:n.name,company_name_status:'RESOLVED',company_domain_status:'UNKNOWN',siren:n.siren,
    naf:n.naf,company_active:n.active,
    admissibility:{admissible:true,reason_code:'ADMISSIBLE',rule:'bodacc_sale_by_legal_entity_seller'},
    bodacc_sale:{role:'seller',notice_id:n.sale.notice_id,published:n.sale.published,activity:n.sale.activity,department:n.sale.department,city:n.sale.commune},
    provenance:{...BODACC_SALES_PROVENANCE,register:'API Recherche d’entreprises (DINUM)',retrieved_at:now}},
   deduplication_key:`siren:${n.siren}`});
 }
}
