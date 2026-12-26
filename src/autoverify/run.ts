// Vérification automatique officielle — the server side (migration 076). For each official BODACC notice still to verify
// in a project that has a watch profile, the server:
//  1. reads the register LIVE (API Recherche d'entreprises, by SIREN): the company, its main activity, its open
//     establishments — and writes that reading to the shared cache (public.company_cache) for the database;
//  2. works out, without guessing, the real category of the company at its (new) head office (rules.ts categoryOf) and the
//     client's target its activity code belongs to (exact code only);
//  3. asks the database: public.auto_verify_official_notice checks EVERY condition again (same SIREN, public event, register
//     < 24 h, rule 068, event of the trade, head office in the zone, nobody reviewed it) and writes the proofs — or
//     refuses with the reason. The server never writes a proof itself.
// Order and pace (owner decision, 7 Dec. 2026, after the first real pass: 11 of 26 register reads refused in a burst):
//  - the local checks first — the event is one of the profile's, the head office lies in the profile's zone; the register is
//    read only for the notices that passed both (the database checks them again, unchanged);
//  - at most 5 register reads per second over the whole pass, a refused read retried with a growing wait, never a burst;
//  - « registre indisponible » NEVER verifies anything: the notice stays « à confirmer » and the next pass tries again;
//  - a second run of the pass changes nothing (ALREADY_REVIEWED), and it stops before the function's time limit.
// Nothing is ever sent to anyone: verifying a fact is not deciding to contact.
import type {SupabaseClient} from '@supabase/supabase-js';
import {eventShown} from '../onboarding/event-sources.ts';
import {SIRENE_SEARCH,PublicRecordsError} from '../discovery/public-records.ts';
import {parseCompany} from '../collect/enrich.ts';
import {projectCriteria} from '../domain/relations.ts';
import {tradeOrOther} from '../onboarding/target-table.ts';
import {isOfficialNoticeOf,type NoticeSignal} from '../notices/rules.ts';
import {AUTO_RULE,categoryOf,activityTarget,autoCriteria,inZone,type Establishment,type EventKey,type Place,type ProfileTarget,type ProfileZone} from './rules.ts';

type Fetch=typeof fetch;
const MAX_BYTES=512*1024,TIMEOUT_MS=8000;

// The register's establishments as the API gives them (matching_etablissements: every establishment of the SIREN asked for).
type RawEtab={siret?:unknown;est_siege?:unknown;etat_administratif?:unknown;activite_principale?:unknown;code_postal?:unknown;commune?:unknown;libelle_commune?:unknown};
type RawCompany={siren?:unknown;activite_principale?:unknown;nombre_etablissements_ouverts?:unknown;matching_etablissements?:unknown;siege?:{code_postal?:unknown;commune?:unknown;libelle_commune?:unknown;departement?:unknown;activite_principale?:unknown}|null};
// head_office_activity: the activity the register declares for the head office itself (70.10Z = an administrative seat).
export type Register={row:NonNullable<ReturnType<typeof parseCompany>>;naf:string|null;establishments:Establishment[]|null;complete:boolean;head_office_activity:string|null};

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

// At most READS_PER_SECOND register reads per pass, whatever the number of notices; a refused read (network, 429, 5xx)
// is tried again after RETRY_WAITS_MS — never a burst. COMPANY_NOT_FOUND is an answer, not a refusal: never retried.
export const READS_PER_SECOND=5;
export const RETRY_WAITS_MS=[1000,2000,4000] as const;
// deadline: no new attempt is started after it (a read takes up to TIMEOUT_MS), so a pass always ends within the limit.
// gate (migration 094, owner decision of 20 Dec. 2026): the limit SHARED by every server — the nightly pass and every
// trial verification. It returns 0 when a read is granted, else how many milliseconds to wait; a gate that fails (the
// function absent, the database unreachable) leaves the local pace alone in charge.
export type Gate=()=>Promise<number>;
export type Pace={wait:(ms:number)=>Promise<void>;now:()=>number;next:number;sent:number;refused:number;deadline:number;gate?:Gate};
export function createPace(o:{wait?:(ms:number)=>Promise<void>;now?:()=>number;deadline?:number;gate?:Gate}={}):Pace{
 return {wait:o.wait??(ms=>new Promise(r=>setTimeout(r,ms))),now:o.now??Date.now,next:0,sent:0,refused:0,deadline:o.deadline??Infinity,...(o.gate?{gate:o.gate}:{})};
}
// The shared gate, read through the service role (public.take_register_read, 094).
export function registerGate(db:SupabaseClient,max=READS_PER_SECOND):Gate{
 return async()=>{try{const {data,error}=await db.rpc('take_register_read',{p_max:max});if(error)return 0;const n=Number(data);return Number.isFinite(n)&&n>0?Math.min(n,1000):0}catch{return 0}};
}
// No read starts past the deadline: waiting for the shared limit that long means the register stays « à confirmer ».
export const GATE_MAX_TRIES=60;
async function slot(p:Pace){
 const t=p.now();if(t<p.next){await p.wait(p.next-t)}p.next=Math.max(t,p.next)+Math.ceil(1000/READS_PER_SECOND);
 if(!p.gate)return;
 for(let i=0;i<GATE_MAX_TRIES;i++){
  const w=await p.gate();if(w<=0)return;
  if(p.now()+w>p.deadline)break;
  await p.wait(w);
 }
 throw new PublicRecordsError('PUBLIC_RECORDS_UNAVAILABLE');
}
export async function readRegisterPaced(siren:string,fetchImpl:Fetch,pace:Pace):Promise<Register>{
 for(let attempt=0;;attempt++){
  await slot(pace);pace.sent++;
  try{return await readRegister(siren,fetchImpl)}
  catch(err){
   if(!(err instanceof PublicRecordsError)||err.message!=='PUBLIC_RECORDS_UNAVAILABLE')throw err;
   pace.refused++;
   const w=RETRY_WAITS_MS[attempt];if(w===undefined||pace.now()+w>pace.deadline)throw err;
   await pace.wait(w);
  }
 }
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
 return {row,naf:row.naf,...establishmentsOf(raw),head_office_activity:str(raw.siege?.activite_principale)};
}

const EVENT_OF:Record<string,EventKey>={TRANSFERT_SIEGE:'TRANSFERT',ETABLISSEMENT:'ETABLISSEMENT',CREATION:'CREATION',VENTE_FONDS:'REPRISE',FUSION:'FUSION'};
export type AutoOutcome={signal_id:string;ok:boolean;reason?:string};
export type AutoDeps={fetch?:Fetch;now?:()=>Date;log?:(e:Record<string,string|number|null>)=>void;pace?:Pace};

// One notice. db: the privileged (service) client — the function is granted to the server only.
// The closed list of the system's revocation reasons (080 prospectos_private.system_revoke_reasons).
export const SYSTEM_REVOKE_REASONS=Object.freeze(['reclassement_regle_v2'] as const);
type Review={action:string;actor_kind:string;reason:string|null};
// Latest row first.
export const reverifiable=(rows:readonly Review[])=>!!rows[0]&&rows[0].action==='REVOKED'&&rows[0].actor_kind==='SYSTEM'
 &&(SYSTEM_REVOKE_REASONS as readonly string[]).includes(rows[0].reason??'')&&rows.every(r=>r.actor_kind==='SYSTEM');
export async function autoVerifySignal(db:SupabaseClient,signalId:string,deps:AutoDeps={}):Promise<AutoOutcome>{
 const out=(reason:string|null,ok=false):AutoOutcome=>({signal_id:signalId,ok,...(reason?{reason}:{})});
 const {data:s}=await db.from('signals').select('id,prospect_id,project_id,provider,source_type,source_url,excerpt,status,signal_type,raw_metadata').eq('id',signalId).maybeSingle();
 if(!s)return out('NOT_FOUND');
 const sig=s as NoticeSignal&{prospect_id:string;project_id:string;signal_type:string;status:string};
 if(sig.status!=='PENDING_REVIEW')return out('NOT_PENDING');
 // Reviewed before → never again, except a notice revoked by the system for a closed reason (080) that no person ever
 // reviewed: it is verified again under the current rules (the database checks it again).
 const {data:reviewed}=await db.from('notice_reviews').select('action,actor_kind,reason').eq('signal_id',signalId).order('seq',{ascending:false}).limit(50);
 if(reviewed?.length&&!reverifiable(reviewed as Review[]))return out('ALREADY_REVIEWED');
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
 // 0. The local checks first (the database checks them again): the event is one of the profile's, the head office (the NEW
 //    address for a move) lies in the zone. Only a notice that passed both costs a register read.
 const event=EVENT_OF[ev.kind]??null;
 if(!event)return out('EVENT_NOT_MATCHED');
 if(!(profile.events??[]).includes(event)||!eventShown(event))return out('EVENT_NOT_ELIGIBLE');// Owner decision (22 Dec. 2026): a merger is never shown
 if(!inZone(profile.zone,ev))return out('OUT_OF_ZONE');

 // 1. The register, live and paced; its reading goes to the cache the database checks (< 24 h). Unavailable → nothing is
 //    verified: the notice stays « à confirmer » for the next pass.
 let reg:Register;
 try{reg=await readRegisterPaced(pr.siren,deps.fetch??fetch,deps.pace??createPace())}
 catch(err){if(err instanceof PublicRecordsError)return out(err.message==='COMPANY_NOT_FOUND'?'COMPANY_NOT_FOUND':'REGISTER_UNAVAILABLE');throw err}
 const {error:cacheError}=await db.rpc('upsert_company_cache',{p_rows:[reg.row]});
 if(cacheError)return out('REGISTER_UNAVAILABLE');

 // 2. The real category at the head office and the client's target, by exact code.
 const category=event?categoryOf({event,head_office:ev,zone:profile.zone,main_activity:reg.naf,establishments:reg.establishments,complete:reg.complete,head_office_activity:reg.head_office_activity}):{kind:'ACTIVITY' as const};
 const target=activityTarget(reg.naf,profile.targets,category);
 const label=!target?null:category.kind==='DISTANCE_SELLING'?category.label:(tradeOrOther(profile.trade_key)?.targets.find(t=>t.key===target)?.label??target);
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

// Every notice still to verify in the projects with a watch profile (the nightly run). Bounded in number and in time: it
// stops before the function's limit (60 s) and leaves the rest « à confirmer » for the next pass. The report gives the
// register reads sent and refused (counts only, never a name or a SIREN).
// No new notice after PASS_BUDGET_MS, no new register attempt after PASS_DEADLINE_MS: one last read (≤ 8 s) still ends
// well before the 60-second limit of the cron function.
export const PASS_BUDGET_MS=40000,PASS_DEADLINE_MS=45000;
export type PassReport={checked:number;verified:number;reasons:Record<string,number>;register_reads:number;register_refused:number;stopped_early:boolean};
export async function autoVerifyPending(db:SupabaseClient,deps:AutoDeps&{limit?:number;clock?:()=>number}={}):Promise<PassReport>{
 const clock=deps.clock??Date.now;const started=clock();
 const pace=deps.pace??createPace({deadline:started+PASS_DEADLINE_MS,gate:registerGate(db)});
 const report:PassReport={checked:0,verified:0,reasons:{},register_reads:0,register_refused:0,stopped_early:false};
 const {data:profiles}=await db.from('watch_profiles').select('project_id').limit(500);
 const projects=(profiles??[]).map(x=>(x as {project_id:string}).project_id);
 if(!projects.length)return report;
 const {data:signals}=await db.from('signals').select('id').in('project_id',projects).eq('provider','bodacc').eq('status','PENDING_REVIEW')
  .order('created_at',{ascending:false}).limit(Math.min(deps.limit??200,500));
 for(const {id} of (signals??[]) as {id:string}[]){
  if(clock()-started>PASS_BUDGET_MS){report.stopped_early=true;break}
  const r=await autoVerifySignal(db,id,{...deps,pace});
  report.checked++;if(r.ok)report.verified++;else report.reasons[r.reason??'REFUSED']=(report.reasons[r.reason??'REFUSED']??0)+1;
 }
 report.register_reads=pace.sent;report.register_refused=pace.refused;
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
 let verified=0;const pace=deps.pace??createPace({deadline:Date.now()+20000});// best effort inside a member's request
 for(const {id} of (signals??[]) as {id:string}[])if((await autoVerifySignal(db,id,{...deps,pace})).ok)verified++;
 return verified;
}
