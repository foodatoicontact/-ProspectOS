// Next Best Action V1 — HTTP routes. Thin: feature flag → validation → the pure engine (src/nba/engine.ts) → the
// migration-031 functions. Every read is the member's (RLS); every write goes through a 031 function.
//
//  POST /projects/:id/next-best-actions/compute    recompute the project's recommendations (no external call, no cost)
//  GET  /projects/:id/next-best-actions            the queue — filters: action, state, signal_type, min_score, min_freshness, limit
//  GET  /projects/:id/next-best-actions/today      TODAY: the N actions that deserve attention (default 10, max 50)
//  GET  /projects/:id/next-best-actions/feedback   recommended vs human action, decisions and outcomes (counts only)
//  GET  /next-best-actions/:id                     one recommendation, its proof (signals, contents, evidence) and history
//  POST /next-best-actions/:id/decision            {decision, reason?, snooze_days?, human_action?}
//  POST /next-best-actions/:id/outcome             {outcome, note?}
//
// NEXT_BEST_ACTION_ENABLED absent or anything but "true"/"1": every route answers 404. Nothing here sends anything.
import {withNoticeState,type NoticeReview} from '../notices/rules.ts';
import {eventShown} from '../onboarding/event-sources.ts';
import {keepProspectable,REFUSED,type ReadFacts} from '../server/opposition.ts';
import {z} from 'zod';
import type {SupabaseClient} from '@supabase/supabase-js';
import {checked} from '../discovery/repository.ts';
import {projectCriteria} from '../domain/relations.ts';
import {attachEvidenceSources} from '../server/evidence-sources.ts';
import {intentProfileOf,signalRow} from '../signals/context.ts';
import {buildOpportunity,todayOf,byPriority,NBA_ACTIONS,NBA_DEFAULT_CONFIG,TRADE_EVENT_V14,NBA_OUTCOMES,type NbaPublicContent,type NbaSignal,type Opportunity,type QueueItem} from './engine.ts';
import {PROFILE_ZONE_VERSION} from './profile-zone.ts';
// The engine versions the current code can write (engine.ts buildOpportunity): anything else is an outdated computation.
export const CURRENT_NBA_VERSIONS:readonly string[]=[NBA_DEFAULT_CONFIG.version,TRADE_EVENT_V14.version,PROFILE_ZONE_VERSION];
import {prepareContent} from './content.ts';
import {COMMERCIAL_SIGNAL_TYPES} from './registry.ts';
import {shouldRecompute,type RecomputeReason} from '../ux/zero-friction.ts';
import {noticeIdOf,type Move} from '../transfer-origin/format.ts';
import {readLeadFacts,type LeadFact} from '../transfer-origin/facts.ts';
import type {ProfileZone} from '../autoverify/rules.ts';
import {isAddressFlag,type AddressFlag} from './address-flags.ts';
import {expiryToSave,rowToday,rowsToday,type AgedRow} from './current-age.ts';
import {asCreation,unnamed,type NamedRow} from './creation-rows.ts';
import type {NoticeWords} from '../domain/creation-notice.ts';

export function nextBestActionEnabled(env:Record<string,string|undefined>):boolean{
 const v=(env.NEXT_BEST_ACTION_ENABLED??'').trim().toLowerCase();
 return v==='true'||v==='1';
}
export function isNbaPath(path:readonly string[]):boolean{
 const [resource,,action]=path;
 return resource==='next-best-actions'||(resource==='projects'&&action==='next-best-actions');
}
export const NOT_AVAILABLE={error:'Route ou action non disponible'};
type Json=(value:unknown,status?:number)=>Response;
// enabled: true / false, or (ZF org canary, src/ux/zero-friction.ts) a test of the organization this route resolves itself:
// the project's, or the recommendation's, read under the caller's RLS. Out of scope = the same 404 as a disabled feature.
export type NbaDeps={enabled:boolean|((organizationId:string)=>boolean);now:()=>Date;requireEntitlement:()=>Promise<void>;registerFacts?:ReadFacts;
 // Owner request (27 Dec. 2026): told each time a list could not be entirely saved — counts and database codes, nothing else.
 alert?:(e:ListAlert)=>void};
export type ListAlert={project_id:string;refused:number;saved:number;codes:string[]};
async function nbaScopeAllows(db:SupabaseClient,path:string[],allowed:(organizationId:string)=>boolean):Promise<boolean>{
 const [resource,id]=path;
 if(!uuid.safeParse(id).success)return false;
 const {data,error}=await db.from(resource==='projects'?'projects':'nba_actions').select('organization_id').eq('id',id!).maybeSingle();
 return !error&&typeof data?.organization_id==='string'&&allowed(data.organization_id);
}

const uuid=z.string().uuid();
const MAX_PROSPECTS=500;
const CHUNK=100;
const QueueQuery=z.object({
 action:z.enum(NBA_ACTIONS).optional(),
 state:z.enum(['PENDING','APPROVED','DONE','SNOOZED','REJECTED','EXPIRED']).default('PENDING'),
 signal_type:z.enum(COMMERCIAL_SIGNAL_TYPES).optional(),
 min_score:z.coerce.number().int().min(0).max(100).optional(),
 min_freshness:z.coerce.number().int().min(0).max(100).optional(),
 limit:z.coerce.number().int().min(1).max(200).default(100),
}).strict();
const DecisionSchema=z.object({
 decision:z.enum(['APPROVED','DONE','SNOOZED','REJECTED','PENDING']),
 reason:z.string().trim().max(500).optional(),
 snooze_days:z.number().int().min(1).max(90).optional(),
 human_action:z.enum([...NBA_ACTIONS,'OTHER']).optional(),
}).strict().refine(b=>b.decision!=='SNOOZED'||b.snooze_days!==undefined,{message:'snooze_days required'});
const OutcomeSchema=z.object({outcome:z.enum(NBA_OUTCOMES),note:z.string().trim().max(500).optional()}).strict();

const REFUSALS:Record<string,[string,number]>={
 INVALID_REQUEST:['Requête invalide.',400],
 ENTITLEMENT_REQUIRED:['Un accès actif est nécessaire : choisissez une offre pour continuer.',403],
 BETA_ACCESS_EXPIRED:['Votre accès a expiré : vos données restent consultables. Choisissez une offre pour continuer.',402],
 NOT_FOUND:['Recommandation introuvable.',404],
 INVALID_TRANSITION:['Cette décision n’est pas possible dans l’état actuel de la recommandation.',409],
 RECOMMENDATION_EXPIRED:['Cette recommandation a expiré : la raison d’agir ne compte plus.',409],
 OUTCOME_REQUIRES_DONE:['Un résultat ne s’enregistre que sur une action faite.',409],
 DATABASE_REQUEST_FAILED:['Opération refusée : vérifiez vos droits.',400],
};
const refuse=(json:Json,code:string)=>{const [error,status]=REFUSALS[code]??REFUSALS.DATABASE_REQUEST_FAILED!;return json({error,code:code in REFUSALS?code:'DATABASE_REQUEST_FAILED'},status)};
async function rpc(query:PromiseLike<any>){
 const {data,error}=await query;
 if(error){const msg=String(error.message??'');for(const code of ['INVALID_TRANSITION','RECOMMENDATION_EXPIRED','OUTCOME_REQUIRES_DONE'])if(msg.includes(code))throw Error(code);
  if(msg.includes('not found'))throw Error('NOT_FOUND');throw Error('DATABASE_REQUEST_FAILED')}
 return data;
}
// "Aujourd'hui" (ZF1) also reads the stored scores (the FIT profile: what supports, what is missing).
const HOME_COLUMNS_EXTRA=',scores,computed_at';
// B (owner decision, 12 Dec. 2026): a head-office move carries its former place when migration 079 stored it. Read-only:
// one call for the whole list, the rows the person may see only (the function filters by membership); a failure leaves
// the cards as they were (« a transféré son siège à … »), never blocks Today.
type HomeRow={primary_signal_type?:string|null;explanation?:{why_now?:{refs?:{kind?:string;source_url?:string|null}[]}[]}|null;transfer?:Move};
export function moveNoticeOf(r:HomeRow):string|null{
 if(r.primary_signal_type!=='TRANSFERT_SIEGE')return null;
 for(const st of r.explanation?.why_now??[])for(const ref of st.refs??[])if(ref.kind==='signal'){const id=noticeIdOf(ref.source_url);if(id)return id}
 return null;
}
export async function withTransferOrigins<T extends HomeRow>(db:SupabaseClient,rows:T[]):Promise<T[]>{
 const ids=[...new Set(rows.map(moveNoticeOf).filter((x):x is string=>!!x))];
 if(!ids.length)return rows;
 let map:Record<string,Move>={};
 try{const {data,error}=await db.rpc('transfer_origins',{p_notice_ids:ids});if(!error&&data&&typeof data==='object')map=data as Record<string,Move>}catch{/* cards unchanged */}
 return attachTransfers(rows,map);
}
// The same attachment from a map already read (the public demo link 087 reads it in its one server call).
export const attachTransfers=<T extends HomeRow>(rows:T[],map:Record<string,Move>):T[]=>
 rows.map(r=>{const id=moveNoticeOf(r);const m=id?map[id]:undefined;return m?{...r,transfer:m}:r});
// B (owner decision, 12 Dec. 2026): a move's card says the activity, the trade's « pourquoi maintenant » and the date of the
// automatic verification — read as the member, from the proofs and the watch profile already stored.
type LeadRow=HomeRow&{id:string;prospect_id:string;project_id:string;lead?:LeadFact};
// Owner decision (20 Dec. 2026, trial PR): a repreneur's purchase and a creation are leads too — their card says the
// trade's « pourquoi maintenant » once the automatic verification confirmed the event (LeadFact.event).
const LEAD_TYPES=new Set(['TRANSFERT_SIEGE','REPRISE_FONDS','CREATION','NEW_LOCATION']);
export function leadNoticeOf(r:HomeRow):string|null{
 if(!LEAD_TYPES.has(r.primary_signal_type??''))return null;
 for(const st of r.explanation?.why_now??[])for(const ref of st.refs??[])if(ref.kind==='signal'){const id=noticeIdOf(ref.source_url);if(id)return id}
 return null;
}
export const leadItemsOf=(rows:LeadRow[])=>rows.flatMap(r=>{const n=leadNoticeOf(r);return n?[{key:r.id,prospect_id:r.prospect_id,project_id:r.project_id,notice_id:n}]:[]});
export const attachLeadFacts=<T extends LeadRow>(rows:T[],facts:Record<string,LeadFact>):T[]=>rows.map(r=>facts[r.id]?{...r,lead:facts[r.id]}:r);
export async function withLeadFacts<T extends LeadRow>(db:SupabaseClient,rows:T[]):Promise<T[]>{
 const items=leadItemsOf(rows);
 if(!items.length)return rows;
 return attachLeadFacts(rows,await readLeadFacts(db,items));
}
const QUEUE_COLUMNS='id,project_id,prospect_id,recommended_action,rule,state,opportunity_score,fit_score,fit_basis,intent_score,timing_score,freshness_score,evidence_quality_score,primary_kind,primary_signal_type,primary_evidence_status,signal_age_days,primary_detail,target,explanation,prepared_content,computed_at,expires_at,config_version,snoozed_until,human_action,outcome,prospects(name,city,website,status,siren)';

// A: the address flags of the signals' official notices (public.address_flags, member read), keyed by signal id.
export async function readAddressFlags(db:SupabaseClient,signals:readonly {id:string;provider?:string|null;source_url:string|null}[]):Promise<Record<string,AddressFlag>|null>{
 const bySignal=signals.flatMap(s=>{const n=s.provider==='bodacc'?noticeIdOf(s.source_url):null;return n?[[s.id,n] as const]:[]});
 const ids=[...new Set(bySignal.map(([,n])=>n))];
 if(!ids.length)return {};
 const map:Record<string,unknown>={};
 try{
  for(let i=0;i<ids.length;i+=500){const {data,error}=await db.rpc('address_flags',{p_notice_ids:ids.slice(i,i+500)});if(error||!data||typeof data!=='object'||Array.isArray(data))return null;Object.assign(map,data)}
 }catch{return null}
 return Object.fromEntries(bySignal.flatMap(([sid,n])=>isAddressFlag(map[n])?[[sid,map[n] as AddressFlag]]:[]));
}
// Owner decision (23 Dec. 2026): every list says the age on the day it is opened (src/nba/current-age.ts). A row written by
// another version than the general one belongs to a project with a watch profile (buildOpportunity).
const openedToday=<T>(rows:unknown,now:Date)=>rowsToday((rows??[]) as (AgedRow&{config_version?:string|null})[],now,r=>!!r.config_version&&r.config_version!==NBA_DEFAULT_CONFIG.version) as unknown as T[];
// Owner decision (27 Dec. 2026): a row stored before the type « Création » says it when its notice proves it. Most rows carry the
// notice's title; for the others it is read here, as the member. A failed read leaves the row's own words.
async function withCreations(db:SupabaseClient,rows:unknown):Promise<unknown[]>{
 const list=(rows??[]) as NamedRow[],ids=unnamed(list).slice(0,1000);
 if(!ids.length)return list;
 const notices:Record<string,NoticeWords>={};
 await Promise.all(Array.from({length:Math.ceil(ids.length/200)},async(_,i)=>{
  try{const {data,error}=await db.from('signals').select('id,title,excerpt,source_url,source_type').in('id',ids.slice(i*200,i*200+200));
   if(!error&&Array.isArray(data))for(const s of data as (NoticeWords&{id:string})[])notices[s.id]=s}catch{/* these rows keep their words */}}));
 return list.map(r=>asCreation(r,notices));
}
// Everything the engine needs for the project's prospects, read as the member (RLS).
async function loadProject(db:SupabaseClient,projectId:string){
 const project=await checked(db.from('projects').select('id,offer,icps(*)').eq('id',projectId).single());
 const raw=await checked(db.from('prospects').select('id,project_id,name,status,evidence(*)').eq('project_id',projectId).is('registry_excluded_at',null).order('created_at',{ascending:false}).limit(MAX_PROSPECTS));
 const prospects=await attachEvidenceSources(db,raw??[]);
 const ids=prospects.map((p:any)=>p.id);
 const signals:NbaSignal[]=[];const content:(NbaPublicContent&{prospect_id:string})[]=[];
 for(let i=0;i<ids.length;i+=CHUNK){
  const slice=ids.slice(i,i+CHUNK);
  for(const r of await checked(db.from('signals').select('id,prospect_id,provider,signal_type,status,title,excerpt,source_url,source_domain,source_type,confidence,event_date,published_at,observed_at,matched_terms,event_key,raw_metadata')
   .in('prospect_id',slice).in('status',['VERIFIED','PENDING_REVIEW']).limit(2000)))signals.push({...signalRow(r),provider:r.provider,event_key:r.event_key,raw_metadata:r.raw_metadata??null,prospect_id:r.prospect_id} as NbaSignal&{prospect_id:string});
  for(const r of await checked(db.from('prospect_public_content').select('id,prospect_id,status,source_url,source_domain,author,content,published_at,observed_at')
   .in('prospect_id',slice).eq('status','VERIFIED').limit(2000)))content.push(r);
 }
 // Migration 075: a revoked official notice is « à vérifier » again for the engine (its row stays VERIFIED, untouched); the
 // evidence it withdrew is already out of reach (RLS). The latest journal row decides.
 const notices=signals.filter(s=>s.provider==='bodacc').map(s=>s.id);const reviews:NoticeReview[]=[];
 for(let i=0;i<notices.length;i+=CHUNK)reviews.push(...((await checked(db.from('notice_reviews').select('signal_id,action,seq,evidence_ids').in('signal_id',notices.slice(i,i+CHUNK))))??[]) as NoticeReview[]);
 // v1.4: the events of the client's trade saved with the project's watch profile decide which official events are actionable.
 // 12 Dec. 2026: and its zone is the zone the engine judges places against — always, over an older target's locations.
 const watch=await checked(db.from('watch_profiles').select('events,zone').eq('project_id',projectId).maybeSingle()) as {events:string[]|null;zone:ProfileZone|null}|null;
 // A (owner decisions of 12 Dec. 2026, migration 086): with a watch profile, the address flag of each official notice — a
 // group's administrative move or a probable domiciliation. A failure leaves the recommendations as before.
 const addressFlags=watch?await readAddressFlags(db,signals):null;
 return {project,prospects,signals:withNoticeState(signals,reviews) as (NbaSignal&{prospect_id:string})[],content,profile:await intentProfileOf(db,projectId),
  tradeEvents:Array.isArray(watch?.events)?(watch!.events as string[]).filter(eventShown):null,profileZone:watch&&watch.zone&&typeof watch.zone==='object'?watch.zone:null,addressFlags};
}

export function computeProject(data:Awaited<ReturnType<typeof loadProject>>,now:Date):{opportunities:Opportunity[];items:Record<string,unknown>[];unread:number}{
 const criteria=projectCriteria(data.project.icps);
 // unread: one company whose data cannot be computed never blocks the others either.
 const opportunities:Opportunity[]=[];const items:Record<string,unknown>[]=[];let unread=0;
 for(const p of data.prospects as any[])try{
  const signals=data.signals.filter(s=>s.prospect_id===p.id);const publicContent=data.content.filter(c=>c.prospect_id===p.id);
  const o=buildOpportunity({prospect:{id:p.id,project_id:p.project_id,name:p.name,status:p.status},criteria,evidence:p.evidence??[],signals,publicContent,profile:data.profile,now,tradeEvents:data.tradeEvents??null,profileZone:data.profileZone??null,addressFlags:data.addressFlags??null});
  const prepared=prepareContent({opportunity:o,name:p.name,offer:data.project.offer??'',criteria,evidence:p.evidence??[],signals,publicContent,profile:data.profile,now});
  opportunities.push(o);
  items.push({prospect_id:o.prospect_id,recommended_action:o.recommended_action,rule:o.rule,scores:o.scores,primary:o.primary,signal_ids:o.signal_ids,
   public_content_ids:o.public_content_ids,evidence_ids:o.evidence_ids,target:o.target,explanation:o.explanation,prepared_content:prepared,
   fingerprint:o.fingerprint,config_version:o.config_version,computed_at:o.computed_at,expires_at:expiryToSave(o.expires_at)});
 }catch{unread++}
 return {opportunities,items,unread};
}

// A recommendation identical (same fingerprint) to the prospect's LATEST one, which a person closed (REJECTED / DONE),
// is not proposed again by the automatic recomputation. Pure: history = that prospect's rows, any order.
export function dropClosedUnchanged<T extends Record<string,unknown>>(items:T[],history:{prospect_id:string;fingerprint:string;state:string;created_at:string}[]):T[]{
 const latest=new Map<string,{fingerprint:string;state:string;created_at:string}>();
 for(const r of history){const cur=latest.get(r.prospect_id);if(!cur||r.created_at>cur.created_at)latest.set(r.prospect_id,r)}
 return items.filter(i=>{const l=latest.get(String(i.prospect_id));return !(l&&(l.state==='REJECTED'||l.state==='DONE')&&l.fingerprint===i.fingerprint)});
}
// Owner request (27 Dec. 2026): one recommendation the database refuses never blocks the others. The function of migration
// 031 saves a slice in one transaction, so a refused slice is cut in five until the refused rows are alone; the others are
// saved. Every slice of one size is tried before a smaller one, a few at a time, for SAVE_MS at most: what is left then is
// tried again at the next opening (incomplete, below). Only a refusal of the DATA is cut (SQLSTATE 22…, 23…, or a prospect
// deleted meanwhile): a missing right, a cut connection or a stopped database refuses everything and is said as before.
export const SAVE_MS=25_000;const LANES=4,PARTS=5;
type Row=Record<string,unknown>;type DbError={code?:string;message?:string};
const refusesData=(e:DbError|null)=>/^(22|23)[0-9A-Z]{3}$/.test(e?.code??'')||e?.code==='P0002';
const cut=(rows:Row[],size:number)=>Array.from({length:Math.ceil(rows.length/size)},(_,i)=>rows.slice(i*size,(i+1)*size));
// refused: tried alone and refused; untried: no time left for them.
export type SaveTotals={created:number;unchanged:number;superseded:number;kept_approved:number;refused:number;untried:number;codes:string[];unsaved:Row[]};
export async function saveEach(db:Pick<SupabaseClient,'rpc'>,project_id:string,items:Row[],clock:()=>number=Date.now):Promise<SaveTotals>{
 const t:SaveTotals={created:0,unchanged:0,superseded:0,kept_approved:0,refused:0,untried:0,codes:[],unsaved:[]};const end=clock()+SAVE_MS;let stopped=false;
 for(let wave=cut(items,CHUNK);wave.length;){
  const smaller:Row[][]=[];let next=0;
  const lane=async()=>{while(next<wave.length&&!stopped){
   const slice=wave[next++]!;if(clock()>=end){t.untried+=slice.length;t.unsaved.push(...slice);continue}
   const {data,error}=await db.rpc('save_nba_actions',{p_project_id:project_id,p_items:slice}) as {data:Row|null;error:DbError|null};
   if(!error){for(const k of ['created','unchanged','superseded','kept_approved'] as const)t[k]+=Number(data?.[k]??0);continue}
   if(!refusesData(error)){stopped=true;await rpc(Promise.resolve({data,error}))}
   if(!t.codes.includes(error.code!))t.codes.push(error.code!);
   if(slice.length===1){t.refused++;t.unsaved.push(...slice)}else smaller.push(...cut(slice,Math.ceil(slice.length/PARTS)));
  }};
  await Promise.all(Array.from({length:Math.min(LANES,wave.length)},lane));wave=smaller;
 }
 return t;
}
// The database did not answer (no code: the connection; 57014: too long; 53…: too many connections…), as opposed to a
// person who may not read this project.
const outage=(e:DbError|null)=>!!e&&(!e.code||/^(08|40|53|54|55|57|58|XX)/.test(e.code));
// A company of the project without any recommendation, old or new: the last computation could not save it, or it came since.
// The list is then computed again at the next opening, whatever the age of the last one. A failed reading changes nothing.
async function incomplete(db:SupabaseClient,project_id:string):Promise<boolean>{
 try{
  const {data}=await db.from('prospects').select('id,nba_actions(id)').eq('project_id',project_id).is('registry_excluded_at',null)
   .order('created_at',{ascending:false}).limit(MAX_PROSPECTS).limit(1,{referencedTable:'nba_actions'});
  return ((data??[]) as {nba_actions?:unknown[]}[]).some(p=>Array.isArray(p.nba_actions)&&!p.nba_actions.length);
 }catch{return false}
}
// The computation behind "Recalculer" and the ZF1 automatic recomputation. skipClosed: drop a recommendation whose
// fingerprint equals the prospect's latest one that a person closed (REJECTED / DONE) — never re-proposed unchanged.
// `preparing`: nothing could be saved, or a company to contact is missing — the screen says so when it has nothing to show.
async function computeAndSave(db:SupabaseClient,project_id:string,now:Date,skipClosed:boolean,alert?:NbaDeps['alert']){
 const failed=()=>alert?.({project_id,refused:0,saved:0,codes:['COMPUTATION_FAILED']});
 const states=await db.rpc('refresh_nba_states',{p_project_id:project_id});
 if(states.error){if(outage(states.error))failed();await rpc(Promise.resolve(states))}// not a member: refused here, no alert
 try{
  const data=await loadProject(db,project_id);
  const {opportunities,items:all,unread}=computeProject(data,now);
  let items=all;
  if(skipClosed&&all.length){
   const ids=all.map(i=>String(i.prospect_id));const history:{prospect_id:string;fingerprint:string;state:string;created_at:string}[]=[];
   for(let i=0;i<ids.length;i+=CHUNK)history.push(...(await checked(db.from('nba_actions').select('prospect_id,fingerprint,state,created_at').in('prospect_id',ids.slice(i,i+CHUNK)).order('created_at',{ascending:false}).limit(2000))??[]));
   items=dropClosedUnchanged(all,history);
  }
  const {codes,unsaved,...saved}=await saveEach(db,project_id,items);const missing=unsaved.length+unread;
  if(missing)alert?.({project_id,refused:missing,saved:items.length-unsaved.length,codes:unread?[...codes,'COMPANY_NOT_COMPUTED']:codes});
  const preparing=missing>0&&(unsaved.length===items.length||unsaved.some(i=>i.recommended_action==='CONTACT'));
  const byAction=Object.fromEntries(NBA_ACTIONS.map(a=>[a,opportunities.filter(o=>o.recommended_action===a).length]));
  return {prospects:opportunities.length,by_action:byAction,...saved,preparing,skipped_closed:all.length-items.length,config_version:NBA_DEFAULT_CONFIG.version};
 }catch(e){failed();throw e}
}

export async function handleNextBestActions(request:Request,path:string[],body:unknown,db:SupabaseClient,json:Json,deps:NbaDeps):Promise<Response|null>{
 if(!isNbaPath(path))return null;
 if(!deps.enabled)return json(NOT_AVAILABLE,404);
 if(typeof deps.enabled==='function'&&!await nbaScopeAllows(db,path,deps.enabled))return json(NOT_AVAILABLE,404);
 const [resource,id,action,sub]=path;const method=request.method;
 // Owner request (25 Dec. 2026): a company that refused prospecting is never proposed, checked again when the screen opens.
 const listed=<T extends {prospect_id:string}>(rows:T[])=>keepProspectable(db,rows,deps.registerFacts??(async()=>new Map()));
 try{
  if(resource==='projects'){
   const project_id=uuid.parse(id);
   if(method==='POST'&&sub==='compute'){
    z.object({}).strict().parse(body??{});
    await deps.requireEntitlement();
    return json(await computeAndSave(db,project_id,deps.now(),false,deps.alert),201);
   }
   // ZF1 — the automatic recomputation of "Aujourd'hui": the same computation as the manual button, run only when
   // nothing was computed yet, the newest computation is older than the TTL, or the user just changed what NBA reads.
   // Never on a timer. A recommendation a person already closed (REJECTED / DONE) is not re-proposed unchanged.
   if(method==='POST'&&sub==='ensure-fresh'){
    const {reason}=z.object({reason:z.enum(['open','data_changed'])}).strict().parse(body??{});
    const now=deps.now();
    const newest=await checked(db.from('nba_actions').select('computed_at,config_version').eq('project_id',project_id).order('computed_at',{ascending:false}).limit(1))
     .catch((e:unknown)=>{deps.alert?.({project_id,refused:0,saved:0,codes:['COMPUTATION_FAILED']});throw e});
    const last=(newest??[])[0]?.computed_at??null;
    const version=(newest??[])[0]?.config_version??null;
    if(!shouldRecompute(reason as RecomputeReason,last,now,version!==null&&!CURRENT_NBA_VERSIONS.includes(version))&&!await incomplete(db,project_id))return json({recomputed:false,reason:'FRESH',computed_at:last});
    try{await deps.requireEntitlement()}catch{return json({recomputed:false,reason:'ENTITLEMENT_REQUIRED',computed_at:last})}
    return json({recomputed:true,...await computeAndSave(db,project_id,now,true,deps.alert)});
   }
   if(method==='GET'&&sub==='home'){
    await rpc(db.rpc('refresh_nba_states',{p_project_id:project_id}));
    const rows=await checked(db.from('nba_actions').select(QUEUE_COLUMNS+HOME_COLUMNS_EXTRA).eq('project_id',project_id).eq('state','PENDING')
     .order('opportunity_score',{ascending:false}).limit(500));
    return json({items:await withLeadFacts(db,await withTransferOrigins(db,await listed(openedToday<LeadRow>(await withCreations(db,rows),deps.now()))))});
   }
   if(method==='GET'&&!sub){
    const url=new URL(request.url);const q=QueueQuery.parse(Object.fromEntries(url.searchParams));
    await rpc(db.rpc('refresh_nba_states',{p_project_id:project_id}));
    let query=db.from('nba_actions').select(QUEUE_COLUMNS).eq('project_id',project_id).eq('state',q.state);
    if(q.action)query=query.eq('recommended_action',q.action);
    // A creation stored before the type existed is under one of the two others: read with them, then named, then filtered, and
    // only then limited (500 is the ceiling of the project's lists).
    const renamed=['CREATION','NEW_LOCATION','NEW_MARKET'].includes(q.signal_type??'');
    if(q.signal_type)query=q.signal_type==='CREATION'?query.in('primary_signal_type',['CREATION','NEW_LOCATION','NEW_MARKET']):query.eq('primary_signal_type',q.signal_type);
    if(q.min_score!==undefined)query=query.gte('opportunity_score',q.min_score);
    if(q.min_freshness!==undefined)query=query.gte('freshness_score',q.min_freshness);
    const rows=await checked(query.order('opportunity_score',{ascending:false}).limit(renamed?500:q.limit));
    const named=openedToday<QueueItem>(await withCreations(db,rows),deps.now()).filter(r=>!q.signal_type||(r as NamedRow).primary_signal_type===q.signal_type).slice(0,q.limit);
    return json((await listed(named)).sort(byPriority));
   }
   if(method==='GET'&&sub==='today'){
    const url=new URL(request.url);
    const limit=z.coerce.number().int().min(1).max(NBA_DEFAULT_CONFIG.today.maxLimit).default(NBA_DEFAULT_CONFIG.today.defaultLimit).parse(url.searchParams.get('limit')??undefined);
    await rpc(db.rpc('refresh_nba_states',{p_project_id:project_id}));
    const rows=await checked(db.from('nba_actions').select(QUEUE_COLUMNS).eq('project_id',project_id).eq('state','PENDING').in('recommended_action',['CONTACT','ENGAGE','WATCH'])
     .order('opportunity_score',{ascending:false}).limit(200));
    return json({limit,items:todayOf(await listed(openedToday<QueueItem>(await withCreations(db,rows),deps.now())),limit)});
   }
   if(method==='GET'&&sub==='feedback'){
    const rows=await checked(db.from('nba_actions').select('recommended_action,human_action,state,outcome,primary_signal_type').eq('project_id',project_id).limit(5000));
    const count=(key:(r:any)=>string)=>{const m:Record<string,number>={};for(const r of rows??[]){const k=key(r);m[k]=(m[k]??0)+1}return m};
    return json({total:(rows??[]).length,
     by_recommended_and_state:count(r=>`${r.recommended_action}:${r.state}`),
     recommended_vs_human:count(r=>`${r.recommended_action}→${r.human_action??'—'}`),
     outcomes_by_action:count(r=>`${r.recommended_action}:${r.outcome??'—'}`),
     outcomes_by_signal_type:count(r=>`${r.primary_signal_type??'none'}:${r.outcome??'—'}`)});
   }
   return json(NOT_AVAILABLE,404);
  }
  // /next-best-actions/:id[/decision|/outcome]
  const action_id=uuid.parse(id);
  if(method==='GET'&&!action){
   const a=await checked(db.from('nba_actions').select('*,prospects(name,city,website,status)').eq('id',action_id).single());
   if(!(await listed([a as {prospect_id:string}])).length)return json(REFUSED,409);
   const ids=(v:unknown)=>Array.isArray(v)?v.filter((x):x is string=>typeof x==='string'):[];
   const [signals,content,evidence,events]=await Promise.all([
    ids(a.signal_ids).length?checked(db.from('signals').select('id,signal_type,status,title,excerpt,source_url,source_domain,event_date,published_at,observed_at').in('id',ids(a.signal_ids))):[],
    ids(a.public_content_ids).length?checked(db.from('prospect_public_content').select('id,status,source_url,source_domain,author,content,published_at').in('id',ids(a.public_content_ids))):[],
    ids(a.evidence_ids).length?checked(db.from('evidence').select('id,criterion,value,status,source_url,excerpt,observed_at').in('id',ids(a.evidence_ids))):[],
    checked(db.from('nba_action_events').select('from_state,to_state,kind,human_action,outcome,reason,created_at').eq('action_id',action_id).order('created_at')),
   ]);
   const notices=Object.fromEntries(((signals??[]) as (NoticeWords&{id:string})[]).map(s=>[s.id,s]));
   return json({...rowToday(asCreation(a as AgedRow&NamedRow,notices),deps.now()),proof:{signals,public_content:content,evidence},history:events});
  }
  if(method==='POST'&&action==='decision'){
   const b=DecisionSchema.parse(body??{});
   const until=b.decision==='SNOOZED'?new Date(deps.now().getTime()+b.snooze_days!*86400000).toISOString():null;
   return json(await rpc(db.rpc('decide_nba_action',{p_action_id:action_id,p_decision:b.decision,p_reason:b.reason??null,p_snooze_until:until,p_human_action:b.human_action??null})));
  }
  if(method==='POST'&&action==='outcome'){
   const b=OutcomeSchema.parse(body??{});
   return json(await rpc(db.rpc('record_nba_outcome',{p_action_id:action_id,p_outcome:b.outcome,p_note:b.note??null})));
  }
  return json(NOT_AVAILABLE,404);
 }catch(e){
  if(e instanceof z.ZodError)return refuse(json,'INVALID_REQUEST');
  const code=e instanceof Error?e.message:'';
  return refuse(json,code in REFUSALS?code:'DATABASE_REQUEST_FAILED');
 }
}
