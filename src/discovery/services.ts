import {loadPage} from './bounded-page.ts';
import type {Criterion} from '../domain/core.ts';
import {DiscoveryInputSchema,ObservationSchema,type DiscoveryInput,type DiscoveryProvider,type Candidate,type Observation,type DiscoveryResult,type DiscoveryRun,type ProviderSearchReport} from './types.ts';
import {DeduplicationService,type Identity} from './deduplication.ts';
import {ObservationService,EvidenceProposalService} from './observations.ts';
import {diagnoseDiscoveryFailure,type DiscoveryStage} from './failure-diagnostics.ts';
import {mergeSameEntityCandidates,sameCanonicalOrganization} from './admissibility.ts';
import {pageIntentsFor,internalLinkScore} from './strategies/icp-intents.ts';
import {officialAddressIn,addressCity} from './strategies/address.ts';
import {webPresenceObservations} from './strategies/web-presence.ts';
import {eligibleNoveltyCounts,isEligibleCandidate,noveltyRates,type ProjectMemory,type Novelty} from './novelty.ts';
import {ProjectNovelty} from './novelty-engine.ts';
import {reviewPriority} from './review-priority.ts';
import {buildSearchVariants,desiredNewResults,searchUntilNewTarget,MAX_PROVIDER_CALLS,PASS_TIMEOUT_MS,TIME_BUDGET_MS,type SearchUntilNewResult} from './search-until-new.ts';
import {planSecondaryExpansion,resolveSecondaryCandidates,secondaryQuery} from './secondary-sources.ts';
export interface DiscoveryRepository {
 start(input:DiscoveryInput,provider:string):Promise<DiscoveryRun>;
 existing(projectId:string):Promise<Identity[]>;
 // Project Discovery memory (novelty.ts): the project's earlier results and runs, one batch read under RLS.
 // Optional — without it (or if it fails) results carry no novelty label rather than a wrong "new".
 memory?(projectId:string,excludeRunId:string):Promise<Omit<ProjectMemory,'prospects'>>;
 saveResults(run:DiscoveryRun,candidates:Array<{candidate:Candidate;dedupe:ReturnType<DeduplicationService['match']>}>):Promise<DiscoveryResult[]>;
 finish(runId:string,resultCount:number,metrics:Record<string,unknown>,error?:string):Promise<void>;
 prospect(id:string):Promise<{id:string;website:string|null;organization_id:string;project_id:string}>;
 projectCriteria(projectId:string):Promise<Criterion[]>;
 consumeAnalysis(id:string):Promise<void>;
 saveObservations(id:string,observations:Observation[]):Promise<unknown[]>;
 // Fills the prospect's city ONLY while it is empty (never overwrites what a member wrote), from the address the
 // organization publishes on its own analyzed site. Optional: without it the address stays an observation only.
 fillProspectCity?(id:string,city:string):Promise<void>;
 // Gives back the Discovery unit of a FAILED run whose source answered nothing (migration 021, server-only RPC).
 // Optional: without it a failed run stays billed, as before.
 releaseFailedRun?(runId:string):Promise<void>;
}
export type PageFetcher=(url:string)=>Promise<{url:string;html:string}>;
export type SafeLogger=(event:Record<string,string|number|null>)=>void;
const noop:SafeLogger=()=>{};
// Records the provider requests a run actually sent (the cost ledger) — called at most once per run, as
// soon as the search step is over, whether it succeeded, partly failed or failed: a request that was
// sent is never left unmetered, and N requests are never recorded as one.
export type SearchMeter=(run:DiscoveryRun,requestCount:number)=>Promise<void>;
// True when the source delivered nothing at all: no request sent, or none answered (a 429 and its retry are one
// failed request — the provider's explicit answered count wins when it has one). Such a failed run is not billed.
export function nothingAnswered(report:ProviderSearchReport|undefined):boolean{
 if(!report||report.requests_sent===0)return true;
 if(typeof report.requests_answered==='number')return report.requests_answered===0;
 return report.requests_failed>=report.requests_sent;
}
// Run metrics describing the search step: counts, codes and the market only — never a query or a URL.
function searchMetrics(report:ProviderSearchReport|undefined):Record<string,string|number|null>{
 return report?{search_queries_planned:report.queries_planned,search_requests:report.requests_sent,search_requests_failed:report.requests_failed,search_failure_codes:report.failure_codes.join(',')||null,search_country:report.country,search_country_reason:report.country_reason,
  ...(report.requests_retried?{search_requests_retried:report.requests_retried}:{}),...(typeof report.source_total==='number'?{search_source_total:report.source_total}:{}),...(typeof report.opposed_hidden==='number'?{search_opposed_hidden:report.opposed_hidden}:{}),...(report.failed_groups?.length?{search_failed_groups:report.failed_groups.join(',')}:{}),
  ...(report.registry?registryMetrics(report.registry):{}),
  ...(report.reused_from?{reused_from_run_id:report.reused_from.run_id,reused_from_email:report.reused_from.by_email,reused_from_started_at:report.reused_from.started_at}:{})}:{};
}
// Register runs: what the next canary must show without reconstruction (requested vs queried NAF groups, scope,
// examined / admitted / rejected by reason / duplicates). Keys and counts only.
function registryMetrics(r:NonNullable<ProviderSearchReport['registry']>):Record<string,string|number|null>{
 const reasons=Object.entries(r.rejected).filter(([,n])=>(n??0)>0).sort(([a],[b])=>a.localeCompare(b));
 return {registry_groups_requested:r.groups_requested.join(',')||null,registry_groups_kept:r.groups_kept.join(',')||null,registry_groups_narrowed:r.narrowed.map(n=>`${n.key}>${n.into.join('+')}`).join(',')||null,
  registry_naf_scope:r.naf_scope.join(',')||null,registry_naf_code_count:r.naf_code_count,registry_examined:r.examined,registry_admitted:r.admitted,
  registry_rejected:reasons.reduce((n,[,c])=>n+(c??0),0),registry_rejected_reasons:reasons.map(([k,c])=>`${k}:${c}`).join(',')||null,registry_duplicates:r.duplicates};
}
// Search-Until-New run metrics: counts, durations and the stop reason only — never a query (like searchMetrics).
// new_results_found: exploitable candidates finally kept and classified NEW (the run's own new_results);
// pass_new_results: exploitable new actors each pass brought (not cumulative).
function deepSearchMetrics(deep:SearchUntilNewResult<Candidate>,desired:number,unique:number,finalNew:number){
 return {provider_calls:deep.providerCalls,search_passes:deep.passes.length,provider_results_total:deep.passes.reduce((n,p)=>n+p.results,0),unique_candidates_total:unique,desired_new_results:desired,new_results_found:finalNew,stop_reason:deep.stopReason,
  pass_durations_ms:deep.passes.map(p=>p.duration_ms),pass_results:deep.passes.map(p=>p.results),pass_new_results:deep.passes.map((p,i)=>p.new_after-(i?deep.passes[i-1]!.new_after:0)),pass_kinds:deep.passes.map(p=>p.query_kind)};
}
// A register or BODACC result carries its SIREN (raw_metadata.registry.siren, raw_metadata.siren): the strongest identity.
function withRegistrySiren<T extends {raw_metadata:Record<string,any>}>(c:T):T&{siren:string|null}{
 const s=c.raw_metadata?.registry?.siren??c.raw_metadata?.siren;return {...c,siren:typeof s==='string'&&/^\d{9}$/.test(s)?s:null};
}
export class DiscoveryService {
 repo:DiscoveryRepository;provider:DiscoveryProvider;dedupe:DeduplicationService;log:SafeLogger;meter?:SearchMeter;
 constructor(repo:DiscoveryRepository,provider:DiscoveryProvider,log:SafeLogger=noop,meter?:SearchMeter){this.repo=repo;this.provider=provider;this.dedupe=new DeduplicationService();this.log=log;this.meter=meter}
 // Read through a method: the provider sets it during the awaited search, which flow analysis cannot see.
 lastSearch():ProviderSearchReport|undefined{return this.provider.lastSearch}
 expandSecondarySources(input:DiscoveryInput,normalized:Candidate[],known:Identity[],start:number,pool:Candidate[]=normalized){return expandSecondary.call(this,input,normalized,known,start,pool)}
 async find_prospects(raw:unknown){
 const input=DiscoveryInputSchema.parse(raw);this.provider.lastSearch=undefined;const run=await this.repo.start(input,this.provider.id);const start=Date.now();
 let metered=false;const meterSearch=async()=>{const sent=this.lastSearch()?.requests_sent??0;if(metered||!this.meter||sent<1)return;metered=true;try{await this.meter(run,sent)}catch{/* Cost-ledger visibility is best-effort (see usage.ts). */}};
 // Tracks which step was running, for the server-side failure diagnosis only (see failure-diagnostics.ts).
 let stage:DiscoveryStage='existing';
 try{const known=await this.repo.existing(input.project_id);
 // What this project already saw (its prospects, its earlier runs): read once, matched in memory. A memory
 // read failure never fails the search — the results are simply not labelled.
 let novelty:ProjectNovelty|null=null,memoryTruncated=false,memory:ProjectMemory|null=null;
 if(this.repo.memory){try{const m=await this.repo.memory(input.project_id,run.id);memoryTruncated=!!m.truncated;memory={...m,prospects:known.filter((k):k is typeof k&{id:string}=>!!k.id).map(k=>({id:k.id,name:k.name,website:k.website,phone:k.phone,city:k.city,siren:k.siren??null}))};novelty=new ProjectNovelty(memory,input.location)}catch{novelty=null;memory=null}}
 const mode=input.optional_filters.search_mode??'all';
 stage='provider_search';let normalizationRejected=0;
 const normalizeAll=(raws:unknown[])=>{const out:Candidate[]=[];for(const raw of raws.slice(0,input.max_results)){stage='normalize';
 // A result that cannot be normalized is dropped on its own — never repaired, never guessed — and
 // counted; the other results of the same single search are kept. The log carries codes only.
 try{out.push(this.provider.normalizeResult(raw))}catch(error){normalizationRejected++;this.log({provider:this.provider.id,event:'normalization_rejected',...diagnoseDiscoveryFailure('normalize',error)})}}return out};
 // Search-Until-New (search-until-new.ts): only on the user's explicit choice, only with the project memory
 // (it cannot tell a new actor otherwise) and a provider able to send one request per variant. Same
 // budget as a normal run: at most 3 provider requests. Otherwise the normal search runs unchanged.
 let deep:SearchUntilNewResult<Candidate>|null=null,desired=0,uniqueTotal=0,deepMerged=0,fallback:string|null=null;const normalized:Candidate[]=[];
 if(mode==='search_new'&&this.provider.searchVariant&&memory){const mem=memory;desired=desiredNewResults(input.optional_filters.desired_new_results,input.max_results);
  // Exploitable new actors only: every merged candidate is classified in order (so a second occurrence is a
  // CURRENT_RUN_DUPLICATE), then only COMPANY_CANDIDATEs classified NEW count — never a page set aside.
  const newCount=(all:Candidate[])=>{const engine=new ProjectNovelty(mem,input.location);return mergeSameEntityCandidates(all).kept.map(c=>({c,status:engine.classify(c).status})).filter(x=>isEligibleCandidate(x.c.raw_metadata.source_class)&&x.status==='NEW').length};
  deep=await searchUntilNewTarget<Candidate>({variants:buildSearchVariants(input),desiredNewResults:desired,maxProviderCalls:input.optional_filters.max_provider_calls,startedAt:start,
   runPass:async variant=>{stage='provider_search';return normalizeAll(await this.provider.searchVariant!(input,variant.query))},countNew:newCount,
   // The last request goes to SECONDARY_RESOLUTION instead of a third primary pass when the passes so far already
   // surfaced cited companies worth resolving (same selection as expandSecondary below). Same cap: 3 requests.
   reserveLastCall:all=>planSecondaryExpansion(mergeSameEntityCandidates(all).kept,known,{query:input.query,categories:input.categories,location:input.location}).names.length>0});
  // Every pass merged (the same actor met twice is one candidate), then: exploitable NEW actors, the other
  // exploitable candidates (seen, added, ignored), and only then the results set aside — capped at max_results.
  // A page set aside never pushes out a known exploitable organization.
  const merged=mergeSameEntityCandidates(deep.candidates);deepMerged=merged.merged;uniqueTotal=merged.kept.length;
  const engine=new ProjectNovelty(mem,input.location);const rank=merged.kept.map(c=>!isEligibleCandidate(c.raw_metadata.source_class)?2:engine.classify(c).status==='NEW'?0:1);
  normalized.push(...[0,1,2].flatMap(g=>merged.kept.filter((_,i)=>rank[i]===g)).slice(0,input.max_results));
 }else{if(mode==='search_new')fallback=memory?'provider_unsupported':'novelty_unavailable';normalized.push(...normalizeAll(await this.provider.searchCompanies(input)))}
 // Planned from EVERY result the passes returned (the same pool the reservation decision read), not only the ones
 // kept within max_results — a citing source cut from the list still names its companies.
 const secondary=await this.expandSecondarySources(input,normalized,known,start,deep?mergeSameEntityCandidates(deep.candidates).kept:normalized);
 await meterSearch();
 const search=this.lastSearch();
 // Partial search failure: some queries failed, at least one succeeded — the run continues on the results
 // actually received (nothing is retried or invented) and the failure stays observable (log + run metrics).
 if(search&&search.requests_failed>0)this.log({provider:this.provider.id,event:'search_partial_failure',search_requests:search.requests_sent,search_requests_failed:search.requests_failed,search_failure_codes:search.failure_codes.join(',')});const candidates:Array<{candidate:Candidate;dedupe:ReturnType<DeduplicationService['match']>}>=[];const seen:Identity[]=[];
 // The same organization reached through several pages of this search becomes one candidate with
 // several sources (admissibility.ts) — never one prospect per page.
 const {kept,merged:entitiesMerged}=mergeSameEntityCandidates(normalized);
 for(const candidate of kept){
 stage='dedupe';const dedupe=this.dedupe.match(withRegistrySiren(candidate),known);
 // Resolution first, project dedup second: a resolved organization already in the project by name is
 // flagged for review (never silently merged, never dropped) even without a shared website/phone.
 if(dedupe.status==='unique'&&candidate.raw_metadata.source_class==='COMPANY_CANDIDATE'){const same=known.find(k=>sameCanonicalOrganization(k.name,candidate.name));if(same){dedupe.status='merge_review_required';dedupe.duplicate_of=same.id??null;dedupe.reason='Organisation déjà présente dans ce projet (même nom canonique) : revue nécessaire'}}const within=this.dedupe.match(withRegistrySiren(candidate),seen);if(dedupe.status==='unique'&&within.status!=='unique'){dedupe.status='merge_review_required';dedupe.reason='Résultat similaire dans cette recherche : revue nécessaire'}const labelled=novelty?{...candidate,raw_metadata:{...candidate.raw_metadata,novelty:novelty.classify(candidate,{duplicateOf:dedupe.status==='duplicate_candidate'?dedupe.duplicate_of:null})}}:candidate;
 // Review priority (review-priority.ts): which candidate to look at first, computed after the in-run merge
 // (several concordant sources count). Stored for traceability only — never an evidence status, never a score.
 const prioritized={...labelled,raw_metadata:{...labelled.raw_metadata,review_priority:reviewPriority(labelled.raw_metadata,labelled.website)}};candidates.push({candidate:prioritized,dedupe});seen.push(withRegistrySiren(candidate))}
 stage='save';const results=await this.repo.saveResults(run,candidates);const counts=novelty?eligibleNoveltyCounts(candidates,c=>c.candidate.raw_metadata.source_class,c=>c.candidate.raw_metadata.novelty as Novelty,entitiesMerged+deepMerged):null;const metrics={provider:this.provider.id,duration_ms:Date.now()-start,...searchMetrics(search),results:results.length,normalization_rejected:normalizationRejected,entities_merged:entitiesMerged+deepMerged,ai_tokens:0,ai_cost_estimate:0,search_mode:mode,...(fallback?{search_mode_fallback:fallback}:{}),...(deep?{...deepSearchMetrics(deep,desired,uniqueTotal,counts?.new_results??0),
  // Every request sent, split by purpose: PRIMARY_SEARCH passes and the SECONDARY_RESOLUTION request (≤ 3 in all).
  provider_calls:deep.providerCalls+(secondary.secondary_requests??0),primary_calls:deep.providerCalls,secondary_resolution_calls:secondary.secondary_requests??0,...(deep.lastCallReserved?{secondary_call_reserved:1}:{})}:{}),...secondary,...(counts?{...counts,...noveltyRates(counts)}:{novelty_unavailable:1}),...(memoryTruncated?{novelty_memory_truncated:1}:{})};stage='finish';await this.repo.finish(run.id,results.length,metrics);this.log(Object.fromEntries(Object.entries(metrics).map(([k,v])=>[k,Array.isArray(v)?v.join(','):v])) as Record<string,string|number|null>);return {...run,status:'completed',provider_mode:this.provider.mode,results,result_count:results.length};
 }catch(error){await meterSearch();await this.repo.finish(run.id,0,{duration_ms:Date.now()-start,...searchMetrics(this.lastSearch())},'DISCOVERY_FAILED');this.log({provider:this.provider.id,duration_ms:Date.now()-start,error:'DISCOVERY_FAILED',...searchMetrics(this.lastSearch()),...diagnoseDiscoveryFailure(stage,error)});
  // The source answered nothing: this launch is not billed. Best-effort — a failed refund never hides the run's error.
  if(this.repo.releaseFailedRun&&nothingAnswered(this.lastSearch())){try{await this.repo.releaseFailedRun(run.id);this.log({provider:this.provider.id,event:'discovery_unit_released'})}catch{this.log({provider:this.provider.id,event:'discovery_unit_release_failed'})}}
  throw Error('DISCOVERY_FAILED')}
 }
}
// Secondary sources (secondary-sources.ts): names cited by the directories, rankings and articles of this run are
// looked for ONCE, with one request of the run's own budget (never beyond MAX_PROVIDER_CALLS, never past the time
// budget), and only the ones found on their own official site join the results — then the normal pipeline decides.
// Results set aside make room for them (max_results unchanged); a failure never fails the run. Counts only in metrics.
async function expandSecondary(this:DiscoveryService,input:DiscoveryInput,normalized:Candidate[],known:Identity[],start:number,pool:Candidate[]):Promise<Record<string,number>>{
 const plan=planSecondaryExpansion(pool,known,{query:input.query,categories:input.categories,location:input.location});
 const metrics:Record<string,number>={secondary_sources:plan.sources,secondary_names_extracted:plan.extracted,secondary_names_known:plan.skippedKnown,secondary_names_searched:0,secondary_requests:0,secondary_candidates:0,secondary_unresolved:0};
 const sent=this.lastSearch()?.requests_sent??0;
 if(!plan.names.length||!this.provider.searchVariant||sent>=MAX_PROVIDER_CALLS||Date.now()-start+PASS_TIMEOUT_MS>TIME_BUDGET_MS)return metrics;
 metrics.secondary_names_searched=plan.names.length;metrics.secondary_requests=1;
 let found:Candidate[]=[];
 try{for(const raw of (await this.provider.searchVariant(input,secondaryQuery(plan.names))).slice(0,input.max_results)){try{found.push(this.provider.normalizeResult(raw))}catch{/* dropped like any unnormalizable result */}}}
 catch{metrics.secondary_failed=1;return metrics}
 const {resolved,unresolved}=resolveSecondaryCandidates(found,plan.names);metrics.secondary_unresolved=unresolved;
 const fresh=resolved.filter(r=>!normalized.some(n=>n.website&&r.website&&new URL(n.website).hostname.replace(/^www\./,'')===new URL(r.website).hostname.replace(/^www\./,'')));
 const cites=new Set(plan.names.map(n=>n.source_url));
 for(const keepCiting of [false,true])for(let i=normalized.length-1;i>=0&&normalized.length+fresh.length>input.max_results;i--){const c=normalized[i]!;if(!isEligibleCandidate(c.raw_metadata.source_class)&&(keepCiting||!cites.has(c.source_url)))normalized.splice(i,1)}
 const added=fresh.slice(0,Math.max(0,input.max_results-normalized.length));normalized.push(...added);metrics.secondary_candidates=added.length;
 return metrics;
}
// Depth 1, same origin, at most MAX_EXTRA_PAGES pages besides the first one (3 in total, unchanged). The
// link words used to be restaurant-only (menu, carte, commande, livraison); they are kept, and the generic
// pages any organization publishes are added — the number of pages fetched is not.
export const MAX_EXTRA_PAGES=2;
const COVERED_CONFIDENCE=.5;
const RELEVANT_INTERNAL_LINK=/contact|about|a-propos|apropos|qui-sommes-nous|produits?|products?|services?|solutions?|catalogue|menu|carte|command|order|livraison/i;
// Which internal pages to read with that fixed budget: the ones naming what the ICP asks for and the first
// page did not already show (pricing, schedule, activities, booking, events… — icp-intents.ts), before the
// generic pages above; ties keep the page's own link order. Only the ORDER changes: same origin, same
// fetcher (robots.txt, SSRF policy, redirects, size and time limits), same number of pages.
export function selectInternalPages(links:Array<{url:string;text:string}>,criteria:Criterion[],covered:Set<string>):string[]{
 const intents=pageIntentsFor(criteria.filter(c=>!covered.has(c.key)));
 return links.map((l,order)=>{const path=new URL(l.url).pathname;return {url:l.url,order,score:internalLinkScore(`${path} ${l.text}`,intents,RELEVANT_INTERNAL_LINK.test(`${path} ${l.text}`))}})
  .filter(l=>l.score>0).sort((a,b)=>b.score-a.score||a.order-b.order).slice(0,MAX_EXTRA_PAGES).map(l=>l.url);
}
// What one analysis saves (the RPC accepts at most 40 rows): every observation that carries information
// first — proposals and observed facts of every page — then ONE "absent from the analyzed pages" row per
// criterion that no page informed. The bound can therefore never drop a proposal of page 2 behind the
// UNKNOWN rows of page 1, and a criterion is never listed as missing once per page.
export function prioritizeObservations(all:Observation[]):Observation[]{
 const informative=all.filter(o=>o.status!=='UNKNOWN');const informed=new Set(informative.map(o=>o.criterion));
 const unknown=all.filter(o=>{if(o.status!=='UNKNOWN'||informed.has(o.criterion))return false;informed.add(o.criterion);return true});
 return [...informative,...unknown].slice(0,40);
}
// Why "Analyser le site" failed, as a code the user can act on. Only the fetcher's own messages are read; the
// SSRF/policy refusals that must not be explained (non-public address, forbidden host…) stay ANALYSIS_FAILED.
// A code never carries a host, an address or a URL.
export type AnalysisFailureCode='ROBOTS_DENIED'|'ROBOTS_UNAVAILABLE'|'SITE_TIMEOUT'|'SITE_NOT_FOUND'|'SITE_BLOCKED'|'SITE_HTTP_ERROR'|'SITE_REDIRECT_REFUSED'|'SITE_NOT_HTML'|'SITE_TOO_LARGE'|'ANALYSIS_FAILED';
export function analysisFailureCode(message:string):AnalysisFailureCode{
 if(message==='Blocked by robots.txt')return 'ROBOTS_DENIED';
 const robots=/^Robots check failed: /.test(message);const inner=message.replace(/^Robots check failed: /,'');
 if(robots&&(/^HTTP status (401|403|429|5\d\d)$/.test(inner)||/^Unsupported robots content type/.test(inner)))return 'ROBOTS_UNAVAILABLE';
 if(/timed out/i.test(inner))return 'SITE_TIMEOUT';
 if(/^DNS returned no addresses$|ENOTFOUND|EAI_AGAIN|getaddrinfo/.test(inner))return 'SITE_NOT_FOUND';
 if(/^HTTP status (401|403|429)$/.test(inner))return 'SITE_BLOCKED';
 if(/^HTTP status \d{3}$/.test(inner))return 'SITE_HTTP_ERROR';
 if(/^(Host is outside the authorized domain|HTTPS downgrade is forbidden|Maximum redirects exceeded|Redirect response has no location)$/.test(inner))return 'SITE_REDIRECT_REFUSED';
 if(/^Unsupported content type/.test(inner))return 'SITE_NOT_HTML';
 if(/^Response is too large$/.test(inner))return 'SITE_TOO_LARGE';
 return 'ANALYSIS_FAILED';
}
export class CompanyAnalysisService {
 repo:DiscoveryRepository;fetchPage:PageFetcher;log:SafeLogger;
 constructor(repo:DiscoveryRepository,fetchPage:PageFetcher,log:SafeLogger=noop){this.repo=repo;this.fetchPage=fetchPage;this.log=log}
 // options.url: the destination the server authorized (analysis-authorization.ts) — for a Discovery-derived
 // authorization, the accepted result's own website rather than the member-editable prospects.website.
 // Never a URL from the request.
 async analyze_company(prospectId:string,sourceType:Observation['source_type']='official_website',options:{url?:string}={}){
 const p=await this.repo.prospect(prospectId);if(!p.website)throw Error('OFFICIAL_WEBSITE_REQUIRED');const target=options.url??p.website;
 const criteria=await this.repo.projectCriteria(p.project_id);
 await this.repo.consumeAnalysis(prospectId);const start=Date.now();
 try{const page=await this.fetchPage(target);const pages=[page];const links=new Map<string,string>();const $=loadPage(page.html);
 $('a[href]').each((_,element)=>{try{const href=$(element).attr('href')!;const url=new URL(href,page.url);url.hash='';if(url.origin===new URL(page.url).origin&&url.href!==page.url)links.set(url.href,`${links.get(url.href)??''} ${$(element).text()}`.trim().slice(0,500))}catch{/* Invalid links are not fetched. */}});
 const extractor=new ObservationService();const firstObservations=extractor.extract(page.html,page.url,criteria,sourceType);
 // A weak proposal (a menu heading such as "Tarifs & planning") does not make the page behind it useless.
 const covered=new Set(firstObservations.filter(o=>o.criterion&&o.value===true&&o.confidence>=COVERED_CONFIDENCE).map(o=>o.criterion!));
 let failedPages=0;for(const url of selectInternalPages([...links].map(([url,text])=>({url,text})),criteria,covered)){try{pages.push(await this.fetchPage(url))}catch{failedPages++}}
 // The web presence diagnostic (strategies/web-presence.ts) reads the pages already fetched — no extra request —
 // and only on the organization's own site: context notes after the ICP's own observations, never a proposal.
 const presence=sourceType==='official_website'?webPresenceObservations(pages,sourceType):[];
 const observations=prioritizeObservations([...firstObservations,...pages.slice(1).flatMap(item=>extractor.extract(item.html,item.url,criteria,sourceType)),...presence].map(o=>ObservationSchema.parse(o)));const proposed=new EvidenceProposalService().propose(observations,criteria);const saved=await this.repo.saveObservations(prospectId,observations);
 // The official address, read on the authorized site itself: reported to the prospect card while its city is empty.
 const address=sourceType==='official_website'?observations.map(o=>o.observation_type==='OFFICIAL_ADDRESS'?officialAddressIn([o.source_excerpt]):null).find(Boolean):null;
 let cityFilled=0;if(address&&this.repo.fillProspectCity){try{await this.repo.fillProspectCity(prospectId,addressCity(address));cityFilled=1}catch{/* The observation is saved; the card keeps "à confirmer". */}}this.log({provider:'http_html',duration_ms:Date.now()-start,pages:pages.length,failed_pages:failedPages,proposed_evidence:proposed.length,official_address:address?1:0,city_filled:cityFilled,web_presence:presence.length,ai_tokens:0,ai_cost_estimate:0});return {observations:saved,pages_analyzed:pages.length,failed_pages:failedPages,proposals:proposed.length,ai_tokens:0,ai_cost_estimate:0};
 // The original cause (never sent to the client — the route always returns the generic mapped
 // message) is logged here so a real failure stays diagnosable from server logs alone.
 // Each failure gets a precise code (analysisFailureCode) so the user knows WHY — never an address, a host or
 // the raw message, which stays in the server log only.
 }catch(cause){const originalCause=cause instanceof Error?cause.cause:undefined;const original=originalCause instanceof Error?originalCause.message:cause instanceof Error?cause.message:String(cause);const code=analysisFailureCode(original);this.log({provider:'http_html',duration_ms:Date.now()-start,pages:0,error:code,cause:original});throw Error(code)}
 }
}
