import {z} from 'zod';
import type {CriterionRules} from '../domain/core.ts';
// zod still runs this refinement when .url() has already failed: new URL must never throw out of the
// schema (a TypeError instead of a validation failure) — an unparseable URL simply fails validation.
const publicUrl=z.string().max(2048).url().refine(v=>{try{const u=new URL(v);return ['http:','https:'].includes(u.protocol)&&!u.username&&!u.password}catch{return false}},'HTTP(S) requis');
// User-authored, explicit values only — trimmed, bounded, deduplicated. Never a hint for an LLM or a
// similarity model: every value here is later matched literally (see strategies/text-match.ts).
const RuleValue=z.string().trim().min(2).max(80);
const RuleList=z.array(RuleValue).min(1).max(20).transform(values=>[...new Set(values)]);
const MatchMode=z.enum(['all_defined','any_defined']);
const TargetFitRulesConfigSchema=z.object({categories:RuleList.optional(),locations:RuleList.optional(),org_types:RuleList.optional(),match:MatchMode}).strict()
 .refine(r=>!!(r.categories?.length||r.locations?.length||r.org_types?.length),{message:'Au moins une dimension (categories, locations, org_types) doit être définie et non vide.'});
const NeedFitRulesConfigSchema=z.object({signals:RuleList}).strict();
// A criterion's rules are a closed, discriminated set — never an open bag of arbitrary fields.
export const CriterionRulesSchema=z.discriminatedUnion('type',[
 z.object({type:z.literal('target_fit'),config:TargetFitRulesConfigSchema}).strict(),
 z.object({type:z.literal('need_fit'),config:NeedFitRulesConfigSchema}).strict(),
]);
// Compile-time only (erased at build time): keeps this schema's output in lockstep with the
// hand-written CriterionRules type in domain/core.ts. If either drifts, tsc fails right here.
type AssertExtends<T,_U extends T>=true;
type _CriterionRulesSchemaStaysInSync=AssertExtends<CriterionRules,z.infer<typeof CriterionRulesSchema>>;
// Generic contract: PROJECT -> OFFER -> ICP -> QUERY. offer/criteria are optional context carried
// alongside the search terms (persisted as-is in discovery_runs.filters_json) — never a hidden
// fallback: when omitted, the query stays exactly what the user typed, with no vertical injected.
// `rules` is explicitly recognized (never `.passthrough()`'d blindly) so a valid Criterion carrying a
// user-authored rule is accepted here exactly as it is when saving the ICP itself (see the `icps`
// route handler, which reuses this exact schema) — any other unknown field is still rejected.
export const CriterionContextSchema=z.object({key:z.string().min(1).max(60),label:z.string().min(1).max(120),weight:z.number(),rules:CriterionRulesSchema.optional()}).strict();
export const DiscoveryInputSchema=z.object({project_id:z.string().min(1).max(100),query:z.string().trim().min(2).max(250),location:z.string().trim().min(2).max(120),categories:z.array(z.string().trim().min(1).max(60)).max(12),max_results:z.number().int().min(1).max(100).default(20),optional_filters:z.object({provider:z.enum(['fixture','brave','registry','bodacc_sales']).optional(),country:z.string().regex(/^[A-Z]{2}$/).optional(),offer:z.string().max(4000).optional(),criteria:z.array(CriterionContextSchema).max(30).optional(),
 // Search-Until-New (search-until-new.ts): the user's explicit choice, stored with the run (filters_json) for replay.
 search_mode:z.enum(['all','new_first','search_new']).optional(),
 // The headcount range the user wrote (onboarding parseEmployeeRange) — a structured filter of the company register, never search words.
 employee_range:z.object({min:z.number().int().min(0).max(1000000),max:z.number().int().min(1).max(1000000)}).strict().refine(r=>r.min<=r.max,'min ≤ max').optional(),desired_new_results:z.number().int().min(1).max(100).optional(),max_provider_calls:z.number().int().min(1).max(3).optional(),
 // BODACC sales (src/discovery/sale-search.ts, owner decision 26 nov. 2026): the buyers or the companies that sold a business,
 // the sellers' activity (NAF codes, register) and the period.
 sale_party:z.enum(['buyer','seller']).optional(),naf_prefixes:z.array(z.string().regex(/^\d{2}(\.\d{1,2}[A-Z]?)?$/)).min(1).max(20).optional(),
 period_days:z.union([z.literal(30),z.literal(90),z.literal(180),z.literal(365)]).optional()}).strict().default({})}).strict();
export type DiscoveryInput=z.infer<typeof DiscoveryInputSchema>;
export const CandidateSchema=z.object({name:z.string().min(1).max(200),canonical_url:publicUrl.nullable(),website:publicUrl.nullable(),city:z.string().max(120).nullable(),address:z.string().max(400).nullable(),phone:z.string().max(60).nullable(),discovered_source:z.string().max(80),source_url:publicUrl,source_title:z.string().max(300),discovery_timestamp:z.string().datetime(),confidence:z.number().min(0).max(1),raw_metadata:z.record(z.string(),z.unknown()),deduplication_key:z.string().max(1000)}).strict();
export type Candidate=z.infer<typeof CandidateSchema>;
// lastSearch: what the latest searchCompanies call actually did (billed requests sent, failures as codes,
// market) — set by a live provider, absent for the fixture provider.
export type ProviderSearchReport={queries_planned:number;requests_sent:number;requests_failed:number;failure_codes:string[];country:string;country_reason:string;
 // Register only: requests re-sent once after a 429, and the NAF group keys that still got no answer.
 requests_retried?:number;failed_groups?:string[];
 // Requests that got a usable answer, when the provider counts it itself (register: retries make sent ≠ answered + failed).
 requests_answered?:number;
 // Register only (audit B3): companies the register counts for this zone and these activities, before the admission rules.
 source_total?:number;
 // Owner rule (5 Dec. 2026): companies of the zone left out because the register says they refused prospecting — a
 // count only, shown under the list (« N entreprises de votre zone ont refusé la prospection… »), never a name.
 opposed_hidden?:number;
 // A teammate's identical search reused (migration 022): its run, who ran it and when — no request was sent.
 reused_from?:{run_id:string;by_email:string|null;started_at:string};
 // Register only: NAF groups asked / queried (after the most-precise reduction), their scope and the admission counts —
 // group keys, NAF codes counts and reason codes only, never a URL or a company.
 registry?:{groups_requested:string[];groups_kept:string[];narrowed:Array<{key:string;into:string[]}>;naf_scope:string[];naf_code_count:number;examined:number;admitted:number;rejected:Partial<Record<string,number>>;duplicates:number}};
export interface DiscoveryProvider {id:string;mode:'live'|'test';lastSearch?:ProviderSearchReport;searchCompanies(input:DiscoveryInput):Promise<unknown[]>;
 // One provider request for one Search-Until-New variant (optional: without it the mode falls back to a normal search).
 searchVariant?(input:DiscoveryInput,query:string):Promise<unknown[]>;fetchCompanyDetails(candidate:Candidate):Promise<Candidate>;normalizeResult(raw:unknown):Candidate}
// criterion is validated against the project's own ICP at proposal time (EvidenceProposalService,
// save_discovery_observations) — never against a fixed vertical's key list, so any ICP works here.
export const ObservationSchema=z.object({criterion:z.string().min(1).max(60).nullable(),observation_type:z.string().min(1).max(60),claim:z.string().max(1000),value:z.boolean().nullable(),status:z.enum(['OBSERVED','UNKNOWN','INFERRED','CONTRADICTED']),source_url:publicUrl,source_title:z.string().max(300),source_excerpt:z.string().max(500),source_type:z.enum(['official_website','search_result','public_directory','test_fixture']),confidence:z.number().min(0).max(1),collected_at:z.string().datetime(),expires_at:z.string().datetime(),content_hash:z.string().min(1).max(100)}).strict().superRefine((v,c)=>{if(v.status!=='UNKNOWN'&&!v.source_excerpt.trim())c.addIssue({code:'custom',message:'Extrait requis'});if(v.status==='UNKNOWN'&&v.value!==null)c.addIssue({code:'custom',message:'UNKNOWN doit avoir value=null'})});
export type Observation=z.infer<typeof ObservationSchema>;
export type StoredObservation=Observation&{id:string;prospect_id:string;organization_id:string;evidence_id:string|null;review_status:'NOT_VERIFIED'|'VERIFIED'|'CONTRADICTED'};
// source_class is the database column (migration 014) — present on persisted rows, NULL for rows written
// before classification existed; absent on demo rows built in the browser, which are never persisted.
export type DiscoveryResult={id:string;normalized_payload:Candidate;dedupe_status:'unique'|'duplicate_candidate'|'merge_review_required';duplicate_of:string|null;status:'pending'|'accepted'|'ignored';prospect_id:string|null;reason?:string;source_class?:'COMPANY_CANDIDATE'|'SIGNAL_SOURCE'|'IRRELEVANT'|'UNCERTAIN'|null;
 // Where the actor stands in the project NOW (added to the project since this run?), computed when a run is
 // read — display only; the run's historical novelty snapshot and metrics are never rewritten. Absent on rows
 // that were not enriched (then the snapshot is shown as it is).
 current_project_status?:CurrentProjectStatus|null};
export type CurrentProjectStatus={status:'ADDED';prospect_id:string};
export type DiscoveryRun={id:string;status:string;provider:string;result_count:number;error_message:string|null;results?:DiscoveryResult[]};

// ── Saving an ICP: what a person meant, then a refusal that says where (audit B7, 11 nov. 2026) ───────────────────────────
// A rule left half-empty on the screen (one dimension cleared while another is filled, `rules:null`, a need without any
// signal) is "no value there", not a malformed criterion: those empty parts are dropped before validation. Nothing else is
// repaired — a value too short, too many values or an unknown field is still refused, with the criterion and the field named.
export function normalizeCriteriaInput(raw:unknown):unknown{
 if(!Array.isArray(raw))return raw;
 return raw.map(item=>{
  if(!item||typeof item!=='object'||Array.isArray(item))return item;
  const c={...(item as Record<string,unknown>)};
  const rules=c.rules as {type?:unknown;config?:unknown}|null|undefined;
  if(rules===null||rules===undefined){delete c.rules;return c}
  if(typeof rules!=='object'||!rules.config||typeof rules.config!=='object'||Array.isArray(rules.config))return c;
  const config={...(rules.config as Record<string,unknown>)};
  const empty=(v:unknown)=>v===null||v===undefined||(Array.isArray(v)&&v.every(x=>typeof x==='string'&&!x.trim()));
  if(rules.type==='target_fit'){
   for(const k of ['categories','locations','org_types'])if(k in config&&empty(config[k]))delete config[k];
   if(!['categories','locations','org_types'].some(k=>k in config)){delete c.rules;return c}
  }else if(rules.type==='need_fit'){
   if(empty(config.signals)){delete c.rules;return c}
  }
  c.rules={...rules,config};return c;
 });
}
const FIELD_LABELS:Record<string,string>={categories:'catégories',locations:'localisation',org_types:'types d’organisation',signals:'signaux',match:'mode de correspondance',label:'libellé',key:'identifiant',weight:'poids',rules:'règle'};
// « Critère 3 (« Zone ») — localisation : 2 caractères minimum par valeur. » — from the first validation issue.
export function criteriaIssueMessage(error:z.ZodError,raw:unknown):string{
 const issue=error.issues[0];if(!issue)return 'structure incorrecte';
 const [index,...rest]=issue.path;
 if(typeof index!=='number')return issue.code==='too_big'?'30 critères au maximum':'une liste de critères est attendue';
 const label=Array.isArray(raw)&&raw[index]&&typeof (raw[index] as {label?:unknown}).label==='string'?String((raw[index] as {label:string}).label).slice(0,60):null;
 const field=[...rest].reverse().find((p):p is string=>typeof p==='string'&&p in FIELD_LABELS);
 const inValue=typeof rest[rest.length-1]==='number';
 const i=issue as {code:string;minimum?:number;maximum?:number;origin?:string;keys?:string[]};
 const why=i.code==='too_small'?(i.origin==='array'?'au moins une valeur':`${i.minimum} caractères minimum${inValue?' par valeur':''}`)
  :i.code==='too_big'?(i.origin==='array'?`${i.maximum} valeurs au maximum`:`${i.maximum} caractères au maximum${inValue?' par valeur':''}`)
  :i.code==='unrecognized_keys'?`champ inconnu (${(i.keys??[]).join(', ').slice(0,60)})`
  :i.code==='custom'?'au moins une catégorie, une localisation ou un type d’organisation'
  :'valeur invalide';
 return `critère ${index+1}${label?` (« ${label} »)`:''}${field?` — ${FIELD_LABELS[field]}`:''} : ${why}`;
}
