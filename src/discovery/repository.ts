import {readAllPages} from '../server/paged.ts';
import type {SupabaseClient} from '@supabase/supabase-js';
import type {DiscoveryRepository} from './services.ts';
import type {Candidate,DiscoveryInput,DiscoveryResult,DiscoveryRun,Observation} from './types.ts';
import type {DeduplicationService} from './deduplication.ts';
import {projectCriteria as resolveProjectCriteria} from '../domain/relations.ts';
import {trustedSourceClass} from './source-classification.ts';
import {maskContacts,maskContactsDeep} from '../domain/contact-mask.ts';
// The original Postgres error (message/code) is kept as .cause for server-side logging only — the
// thrown message itself is unchanged, so existing error-code routing and the user-facing text stay
// exactly as before. Never exposed to the client: routes only ever return the generic mapped message.
export async function checked(query:PromiseLike<any>){const {data,error}=await query;if(error){if(error.message?.includes('plan_limit_reached'))throw Error('PLAN_LIMIT_REACHED');if(error.message?.includes('offer_limit_reached'))throw Error('OFFER_LIMIT_REACHED');if(error.message?.includes('offer_analysis_in_progress'))throw Error('OFFER_ANALYSIS_IN_PROGRESS');if(error.message?.includes('quota_exceeded'))throw Error('QUOTA_EXCEEDED');if(error.message?.includes('max_results'))throw Error('MAX_RESULTS_EXCEEDED');throw Error('DATABASE_REQUEST_FAILED',{cause:error})}return data}
// Project Discovery memory bound (novelty.ts): 10 pages of 1000 earlier results, newest first.
export const MEMORY_MAX_ROWS=10000;
// save_discovery_observations requires: UNKNOWN => value null; any other status with a non-null
// criterion => a concrete boolean value (it creates/updates an Evidence row from it). A generic,
// non-conclusive lexical candidate (status INFERRED, value null — see strategies/generic.ts) has no
// boolean to give it, so persisting it unchanged would be rejected by that check. It is stored as a
// criterion-less contextual observation instead (its claim already names the criterion by label) —
// never silently dropped, never given a fabricated value, and never mistaken for "no information
// found" (UNKNOWN, which always has an empty excerpt).
// Reuse of a teammate's identical search (migration 022), read with the USER's client (membership checked by the
// database). Best-effort: any failure means "nothing to reuse" and the search runs normally.
const reuseArgs=(input:DiscoveryInput,provider:string)=>({p_project_id:input.project_id,p_query:input.query,p_location:input.location,p_categories:input.categories,p_provider:provider,p_max_results:input.max_results,p_filters:input.optional_filters});
export async function findReusableDiscovery(db:SupabaseClient,input:DiscoveryInput,provider:string):Promise<{run_id:string;by_email:string|null;started_at:string}|null>{
 try{const {data,error}=await db.rpc('find_reusable_discovery',reuseArgs(input,provider));if(error||!data||typeof data.run_id!=='string'||typeof data.started_at!=='string')return null;return {run_id:data.run_id,by_email:typeof data.by_email==='string'?data.by_email:null,started_at:data.started_at}}catch{return null}
}
// The stored results of the reused run (RLS: same organization), oldest first as they were saved.
export async function loadReusedResults(db:SupabaseClient,runId:string):Promise<unknown[]>{
 const rows=await checked(db.from('discovery_results').select('normalized_payload').eq('discovery_run_id',runId).order('created_at'));
 return rows.map((r:{normalized_payload:unknown})=>r.normalized_payload);
}
// start_discovery for a reused search: the database re-checks the source and records the hourly log only.
export async function startReusedDiscovery(db:SupabaseClient,input:DiscoveryInput,provider:string,sourceRunId:string):Promise<DiscoveryRun>{
 return checked(db.rpc('start_reused_discovery',{...reuseArgs(input,provider),p_source_run_id:sourceRunId}));
}
// PR D1 (owner decision, 5 Dec. 2026): every text of an observation is masked before it is written (contact-mask.ts).
export function toStorageSafeObservation(raw:Observation):Observation{const o:Observation={...raw,claim:maskContacts(raw.claim),source_title:maskContacts(raw.source_title),source_excerpt:maskContacts(raw.source_excerpt)};return o.status!=='UNKNOWN'&&o.criterion!==null&&o.value===null?{...o,criterion:null}:o}
// Discovery results are written only through the server's privileged client (migration 014): the
// `authenticated` role can no longer insert or update them, so a member can never forge a result or its
// classification. userId is the identity the server verified from the request's JWT — never a value
// taken from the request body.
export type PrivilegedWriter={db:SupabaseClient;userId:string};
export class SupabaseDiscoveryRepository implements DiscoveryRepository {
 db:SupabaseClient;writer?:PrivilegedWriter;
 constructor(db:SupabaseClient,writer?:PrivilegedWriter){this.db=db;this.writer=writer}
 async start(input:DiscoveryInput,provider:string){return checked(this.db.rpc('start_discovery',{p_project_id:input.project_id,p_query:input.query,p_location:input.location,p_categories:input.categories,p_provider:provider,p_max_results:input.max_results,p_filters:input.optional_filters}))}
 // The SIREN column (migration 050) is read when it exists; before the migration the same query without it.
 async existing(projectId:string){let rows:any[];try{rows=(await readAllPages((from,to)=>this.db.from('prospects').select('id,name,website,city,siren,channels(kind,value)').eq('project_id',projectId).order('id').range(from,to))).rows}
  catch{rows=(await readAllPages((from,to)=>this.db.from('prospects').select('id,name,website,city,channels(kind,value)').eq('project_id',projectId).order('id').range(from,to))).rows}
  return rows.map((p:any)=>({...p,siren:p.siren??null,phone:p.channels?.find((c:any)=>c.kind==='phone')?.value??null,address:null}))}
 // Project Discovery memory for novelty.ts: this project's earlier results (identity columns and decision
 // only) and its runs' locations. The USER's client, so RLS keeps it to the member's organization; filtered
 // to this project — another project or organization never influences NEW/SEEN. Read in pages of 1000
 // (PostgREST's row cap) up to MEMORY_MAX_ROWS, newest first; beyond that the memory is flagged truncated.
 async memory(projectId:string,excludeRunId:string){
  const PAGE=1000;const pages=async(query:(from:number,to:number)=>PromiseLike<{data:any;error:any}>)=>{const rows:any[]=[];for(let from=0;from<MEMORY_MAX_ROWS;from+=PAGE){const page=await checked(query(from,from+PAGE-1));rows.push(...page);if(page.length<PAGE)return {rows,truncated:false}}return {rows,truncated:true}};
  const results=await pages((from,to)=>this.db.from('discovery_results').select('id,discovery_run_id,status,prospect_id,company_name,website,phone,city,source_url,source_class,name_status:normalized_payload->raw_metadata->>company_name_status,siren:normalized_payload->raw_metadata->registry->>siren,sale_siren:normalized_payload->raw_metadata->>siren,domain_status:normalized_payload->raw_metadata->>company_domain_status').eq('project_id',projectId).neq('discovery_run_id',excludeRunId).order('created_at',{ascending:false}).order('id').range(from,to));
  const runs=await pages((from,to)=>this.db.from('discovery_runs').select('id,location').eq('project_id',projectId).order('started_at',{ascending:false}).order('id').range(from,to));
  return {results:results.rows,runs:runs.rows,truncated:results.truncated};
 }
 async saveResults(run:DiscoveryRun,rows:Array<{candidate:Candidate;dedupe:ReturnType<DeduplicationService['match']>}>):Promise<DiscoveryResult[]>{
 // 1. Read the run with the USER's client: RLS returns it only to a member of its organization, so the
 //    privileged write below can never be reached for a run the authenticated user does not belong to.
 await checked(this.db.from('discovery_runs').select('id').eq('id',run.id).single());if(!rows.length)return [];
 if(!this.writer)throw Error('CONFIGURATION_REQUIRED');
 // PR D1 (owner decision, 5 Dec. 2026): no phone number and no e-mail address is stored with a result (masked here and
 //    again by the database, migration 065).
 // 2. Privileged write. The database re-checks membership of userId and takes organization, project and
 //    provider from the run itself; source_class is the value this server computed, validated here.
 return checked(this.writer.db.rpc('save_discovery_results',{p_user_id:this.writer.userId,p_run_id:run.id,p_rows:rows.map(({candidate:c,dedupe:d})=>({company_name:c.name,website:c.website,phone:null,address:c.address,city:c.city,source_url:c.source_url,source_title:maskContacts(c.source_title),raw_payload:maskContactsDeep(c.raw_metadata),normalized_payload:maskContactsDeep({...c,phone:null}),dedupe_key:c.deduplication_key,dedupe_status:d.status,duplicate_of:d.duplicate_of,reason:d.reason,source_class:trustedSourceClass(c.raw_metadata)}))}));
 }
 // Server only: the privileged client calls release_failed_discovery (021), which acts on a failed run only.
 async releaseFailedRun(id:string){if(!this.writer)return;await checked(this.writer.db.rpc('release_failed_discovery',{p_run_id:id}))}
 async finish(id:string,count:number,metrics:Record<string,unknown>,error?:string){await checked(this.db.from('discovery_runs').update({status:error?'failed':'completed',result_count:count,completed_at:new Date().toISOString(),metrics,error_message:error??null}).eq('id',id))}
 async prospect(id:string){return checked(this.db.from('prospects').select('id,website,organization_id,project_id').eq('id',id).single())}
 async projectCriteria(projectId:string){const project=await checked(this.db.from('projects').select('*,icps(*)').eq('id',projectId).single());return resolveProjectCriteria(project.icps)}
 async consumeAnalysis(id:string){await checked(this.db.rpc('consume_analysis_quota',{p_prospect_id:id}))}
 // The member's own client (RLS): only a prospect of their organization, and only while its city is empty.
 // Migration 050: the SIREN the public registers identified, only while the record has none (never moved, never
 // overwritten); another record of the project with this SIREN makes the unique index refuse it — the caller ignores that.
 async fillProspectSiren(id:string,siren:string){if(!/^\d{9}$/.test(siren))return;await checked(this.db.from('prospects').update({siren}).eq('id',id).is('siren',null))}
 async fillProspectCity(id:string,city:string){await checked(this.db.from('prospects').update({city:city.slice(0,120)}).eq('id',id).or('city.is.null,city.eq.'))}
 async saveObservations(id:string,observations:Observation[]){return checked(this.db.rpc('save_discovery_observations',{p_prospect_id:id,p_observations:observations.map(toStorageSafeObservation)}))}
}
