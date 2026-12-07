// Vérification automatique officielle — the server side (migration 076). For each official BODACC notice still to verify
// in a project that has a watch profile, the server:
//  1. reads the register LIVE (API Recherche d'entreprises, by SIREN): the company, its main activity, its open
//     establishments — and writes that reading to the shared cache (public.company_cache) for the database;
//  2. works out, without guessing, the real category of the company at its (new) head office (rules.ts categoryOf) and the
//     client's target its activity code belongs to (exact code only);
//  3. asks the database: public.auto_verify_official_notice checks EVERY condition again (same SIREN, public event, register
//     < 24 h, rule 068, event of the trade, head office in the zone, nobody reviewed it) and writes the proofs — or
//     refuses with the reason. The server never writes a proof itself.
// Nothing is ever sent to anyone: verifying a fact is not deciding to contact.
import type {SupabaseClient} from '@supabase/supabase-js';
import {SIRENE_SEARCH,PublicRecordsError} from '../discovery/public-records.ts';
import {parseCompany} from '../collect/enrich.ts';
import {projectCriteria} from '../domain/relations.ts';
import {tradeByKey} from '../onboarding/target-table.ts';
import {isOfficialNoticeOf,type NoticeSignal} from '../notices/rules.ts';
import {AUTO_RULE,categoryOf,activityTarget,autoCriteria,type Establishment,type EventKey,type Place,type ProfileTarget,type ProfileZone} from './rules.ts';

type Fetch=typeof fetch;
const MAX_BYTES=512*1024,TIMEOUT_MS=8000;

// The register's establishments as the API gives them (matching_etablissements: every establishment of the SIREN asked for).
type RawEtab={siret?:unknown;est_siege?:unknown;etat_administratif?:unknown;activite_principale?:unknown;code_postal?:unknown;commune?:unknown;libelle_commune?:unknown};
type RawCompany={siren?:unknown;activite_principale?:unknown;nombre_etablissements_ouverts?:unknown;matching_etablissements?:unknown;siege?:{code_postal?:unknown;commune?:unknown;libelle_commune?:unknown;departement?:unknown}|null};
export type Register={row:NonNullable<ReturnType<typeof parseCompany>>;naf:string|null;establishments:Establishment[]|null;complete:boolean};

const str=(v:unknown)=>typeof v==='string'&&v.trim()?v.trim():null;
// The department of a place from its INSEE commune code (exact, Corsica and overseas included), else from its postal code.
export function departmentOf(insee:string|null,cp:string|null):string|null{
 if(insee&&/^(2[AB]\d{3}|97\d{3}|\d{5})$/.test(insee))return insee.startsWith('97')?insee.slice(0,3):insee.slice(0,2);
 if(cp&&/^\d{5}$/.test(cp)&&!cp.startsWith('20'))return cp.startsWith('97')?cp.slice(0,3):cp.slice(0,2);
 return null;
}
export function establishmentsOf(c:RawCompany):{establishments:Establishment[]|null;complete:boolean}{
 const list=Array.isArray(c.matching_etablissements)?c.matching_etablissements as RawEtab[]:null;
 if(!list)return {establishments:null,complete:false};
 const establishments=list.map(e=>{const cp=str(e.code_postal),insee=str(e.commune);
  return {head_office:e.est_siege===true,open:e.etat_administratif==='A',activity:str(e.activite_principale),department:departmentOf(insee,cp),commune:str(e.libelle_commune),postal_code:cp}});
 const declared=typeof c.nombre_etablissements_ouverts==='number'?c.nombre_etablissements_ouverts:null;
 // Complete only when the register lists as many open establishments as it says it has.
 const complete=declared!==null&&establishments.filter(e=>e.open).length===declared;
 return {establishments,complete};
}

export async function readRegister(siren:string,fetchImpl:Fetch):Promise<Register>{
 if(!/^\d{9}$/.test(siren))throw new PublicRecordsError('INVALID_SIREN');
 const url=new URL(SIRENE_SEARCH);url.searchParams.set('q',siren);url.searchParams.set('per_page','1');
 let res:Response;
 try{res=await fetchImpl(url.href,{headers:{accept:'application/json'},redirect:'error',signal:AbortSignal.timeout(TIMEOUT_MS)})}catch{throw new PublicRecordsError('PUBLIC_RECORDS_UNAVAILABLE')}
 if(!res.ok)throw new PublicRecordsError('PUBLIC_RECORDS_UNAVAILABLE');
 const text=await res.text();if(text.length>MAX_BYTES)throw new PublicRecordsError('PUBLIC_RECORDS_UNAVAILABLE');
 let body:{results?:unknown};try{body=JSON.parse(text)}catch{throw new PublicRecordsError('PUBLIC_RECORDS_UNAVAILABLE')}
 if(!Array.isArray(body?.results))throw new PublicRecordsError('PUBLIC_RECORDS_UNAVAILABLE');
 const raw=(body.results as RawCompany[]).find(c=>c?.siren===siren);
 const row=raw?parseCompany(siren,{results:[raw]}):null;
 if(!raw||!row)throw new PublicRecordsError('COMPANY_NOT_FOUND');
 return {row,naf:row.naf,...establishmentsOf(raw)};
}

const EVENT_OF:Record<string,EventKey>={TRANSFERT_SIEGE:'TRANSFERT',ETABLISSEMENT:'ETABLISSEMENT',CREATION:'CREATION',VENTE_FONDS:'REPRISE',FUSION:'FUSION'};
export type AutoOutcome={signal_id:string;ok:boolean;reason?:string};
export type AutoDeps={fetch?:Fetch;now?:()=>Date;log?:(e:Record<string,string|number|null>)=>void};

// One notice. db: the privileged (service) client — the function is granted to the server only.
export async function autoVerifySignal(db:SupabaseClient,signalId:string,deps:AutoDeps={}):Promise<AutoOutcome>{
 const out=(reason:string|null,ok=false):AutoOutcome=>({signal_id:signalId,ok,...(reason?{reason}:{})});
 const {data:s}=await db.from('signals').select('id,prospect_id,project_id,provider,source_type,source_url,excerpt,status,signal_type,raw_metadata').eq('id',signalId).maybeSingle();
 if(!s)return out('NOT_FOUND');
 const sig=s as NoticeSignal&{prospect_id:string;project_id:string;signal_type:string;status:string};
 if(sig.status!=='PENDING_REVIEW')return out('NOT_PENDING');
 const {data:reviewed}=await db.from('notice_reviews').select('id').eq('signal_id',signalId).limit(1);
 if(reviewed?.length)return out('ALREADY_REVIEWED');
 const {data:p}=await db.from('prospects').select('id,siren,registry_excluded_at').eq('id',sig.prospect_id).maybeSingle();
 const pr=p as {siren:string|null;registry_excluded_at:string|null}|null;
 if(!pr?.siren||!isOfficialNoticeOf(sig,pr.siren))return out('NOT_OFFICIAL');
 if(pr.registry_excluded_at)return out('EXCLUDED');
 const {data:w}=await db.from('watch_profiles').select('trade_key,targets,zone,events').eq('project_id',sig.project_id).maybeSingle();
 const profile=w as {trade_key:string;targets:ProfileTarget[];zone:ProfileZone;events:string[]}|null;
 if(!profile)return out('NO_PROFILE');
 const noticeId=/id:([A-Z]{1,2}\d{6,14})/.exec(decodeURIComponent(sig.source_url))?.[1]??null;
 const {data:e}=noticeId?await db.from('public_events').select('kind,siren,department,commune,postal_code').eq('source','bodacc').eq('source_id',noticeId).maybeSingle():{data:null};
 const ev=e as ({kind:string;siren:string}&Place)|null;
 if(!ev)return out('NO_PUBLIC_EVENT');

 // 1. The register, live; its reading goes to the cache the database checks (< 24 h).
 let reg:Register;
 try{reg=await readRegister(pr.siren,deps.fetch??fetch)}
 catch(err){if(err instanceof PublicRecordsError)return out(err.message==='COMPANY_NOT_FOUND'?'COMPANY_NOT_FOUND':'REGISTER_UNAVAILABLE');throw err}
 const {error:cacheError}=await db.rpc('upsert_company_cache',{p_rows:[reg.row]});
 if(cacheError)return out('REGISTER_UNAVAILABLE');

 // 2. The real category at the head office and the client's target, by exact code.
 const event=EVENT_OF[ev.kind]??null;
 const category=event?categoryOf({event,head_office:ev,zone:profile.zone,main_activity:reg.naf,establishments:reg.establishments,complete:reg.complete}):{kind:'ACTIVITY' as const};
 const target=activityTarget(reg.naf,profile.targets,category);
 const label=target?(tradeByKey(profile.trade_key)?.targets.find(t=>t.key===target)?.label??target):null;
 const {data:proj}=await db.from('projects').select('id,icps(criteria)').eq('id',sig.project_id).single();
 const crit=autoCriteria(projectCriteria((proj as {icps:unknown}|null)?.icps as never),{signalType:sig.signal_type,activity:!!target});

 // 3. The database decides and writes — or refuses with the reason.
 const {data,error}=await db.rpc('auto_verify_official_notice',{p_signal_id:signalId,p_event_criteria:crit.event,p_zone_criteria:crit.zone,p_activity_criteria:crit.activity,
  p_activity:target?{target,label,category:category.kind,...(category.kind==='HEAD_OFFICE'?{sentence:category.sentence}:{})}:null});
 if(error){deps.log?.({component:'auto_verify',outcome:'error'});return out('DATABASE_REQUEST_FAILED')}
 const r=data as {ok:boolean;reason?:string};
 deps.log?.({component:'auto_verify',rule:AUTO_RULE,outcome:r.ok?'verified':r.reason??'refused'});
 return r.ok?out(null,true):out(r.reason??'REFUSED');
}

// Every notice still to verify in the projects with a watch profile (the nightly run). Bounded.
export async function autoVerifyPending(db:SupabaseClient,deps:AutoDeps&{limit?:number}={}):Promise<{checked:number;verified:number;reasons:Record<string,number>}>{
 const {data:profiles}=await db.from('watch_profiles').select('project_id').limit(500);
 const projects=(profiles??[]).map(x=>(x as {project_id:string}).project_id);
 const report={checked:0,verified:0,reasons:{} as Record<string,number>};
 if(!projects.length)return report;
 const {data:signals}=await db.from('signals').select('id').in('project_id',projects).eq('provider','bodacc').eq('status','PENDING_REVIEW')
  .order('created_at',{ascending:false}).limit(Math.min(deps.limit??200,500));
 for(const {id} of (signals??[]) as {id:string}[]){
  const r=await autoVerifySignal(db,id,deps);
  report.checked++;if(r.ok)report.verified++;else report.reasons[r.reason??'REFUSED']=(report.reasons[r.reason??'REFUSED']??0)+1;
 }
 return report;
}

// Right after a member's action created signals on a record (site scan, monitoring run): its notices still to verify.
// Best effort — a failure leaves the notice « à confirmer », the nightly run tries again.
export async function autoVerifyProspect(db:SupabaseClient,prospectId:string,deps:AutoDeps={}):Promise<number>{
 const {data:p}=await db.from('prospects').select('project_id').eq('id',prospectId).maybeSingle();
 if(!p)return 0;
 const {data:w}=await db.from('watch_profiles').select('project_id').eq('project_id',(p as {project_id:string}).project_id).maybeSingle();
 if(!w)return 0;
 const {data:signals}=await db.from('signals').select('id').eq('prospect_id',prospectId).eq('provider','bodacc').eq('status','PENDING_REVIEW').limit(20);
 let verified=0;
 for(const {id} of (signals??[]) as {id:string}[])if((await autoVerifySignal(db,id,deps)).ok)verified++;
 return verified;
}
