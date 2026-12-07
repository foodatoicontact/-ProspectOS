import {z} from 'zod';
import type {SupabaseClient} from '@supabase/supabase-js';
import {checked} from '../discovery/repository.ts';
import {SIGNAL_TYPES,IntentProfileSchema,type SignalCandidate} from './types.ts';
import {runSignalScan,toCandidate,type ScanReport} from './service.ts';
import type {SignalProvider,SignalTarget} from './provider.ts';
import {FixtureSignalProvider} from './providers/fixture.ts';
import {OfficialSiteSignalProvider,type SiteFetcher} from './providers/site.ts';
import {BodaccSignalProvider,sirenOf} from './providers/bodacc.ts';
import {scoreIntent,type IntentSignal} from '../domain/intent.ts';
import {feedbackReport} from '../domain/feedback.ts';
import {withNoticeState} from '../notices/rules.ts';
import {intentProfileOf} from './context.ts';
import {resolveAnalysisAuthorization,type AcceptedDiscoveryResult,type AnalysisAuthorization} from '../discovery/analysis-authorization.ts';
import {analysisFailureCode} from '../discovery/services.ts';
import type {AnalysisAudit} from '../discovery/website-analysis.ts';
// Signal Engine API (docs/SIGNAL_ENGINE_V1_PLAN.md §14). Every route runs as the user (RLS, membership checked by the
// database in save_signals / review_signal / save_intent_profile). A signal is never evidence and never a status
// chosen by the browser: what a user types is saved PENDING_REVIEW like anything a provider found.
//
//  GET  /prospects/:id/signals          the prospect's signals and its INTENT (verified + estimated), recomputed now
//  POST /prospects/:id/signals          a signal the user found themself (URL + exact excerpt; nothing is fetched)
//  POST /prospects/:id/signal-scan      read the company's own website (same authorization, audit and plan unit as
//                                       "Analyser le site"; unit given back when nothing was read) and its legal
//                                       announcements (BODACC, by the SIREN read in the register; no plan unit)
//  POST /signals/:id/review             verify | reject | reset
//  GET|POST /projects/:id/intent-profile  the project's tracked types, weights and words
//  POST /prospects/:id/monitor          {enabled} start or stop monitoring (S9, plan cap in the database)
//  GET  /projects/:id/feedback          what produced answers (S8): rates by FIT, INTENT, signal type, source, age
type Json=(value:unknown,status?:number)=>Response;
export type SignalDeps={
 userId:string;now:()=>Date;
 // The server's privileged audit writer, or null when the server cannot audit (then nothing real is fetched).
 audit:()=>AnalysisAudit|null;
 sitePageFetcher:(policy:Extract<AnalysisAuthorization,{ok:true}>['fetchPolicy'])=>SiteFetcher;
 staticAllowlist:string[];dynamicEnabled:boolean;
 requireEntitlement:()=>Promise<void>;
 // S10: legal announcements by SIREN (public data, no key); off when SIGNALS_BODACC_ENABLED is "false".
 bodaccEnabled:boolean;bodaccProvider:()=>BodaccSignalProvider;
 refundAnalysis:()=>Promise<void>;
};
const uuid=z.string().uuid();
const ManualSchema=z.object({
 signal_type:z.enum(SIGNAL_TYPES),
 title:z.string().trim().min(1).max(300).optional(),
 excerpt:z.string().trim().min(1).max(500),
 source_url:z.string().max(2048),
 event_date:z.string().regex(/^\d{4}-\d{2}-\d{2}$/).nullable().optional(),
 published_at:z.string().datetime({offset:true}).nullable().optional(),
}).strict();
const ReviewSchema=z.object({decision:z.enum(['verify','reject','reset']),reason:z.string().max(300).optional()}).strict();
// Refusals of a site scan: the codes and sentences of "Analyser le site" (the same authorization decides both).
export const SCAN_REFUSALS:Record<string,[string,number]>={
 NO_OFFICIAL_WEBSITE:['Recherche non applicable : aucun site officiel n’est identifié pour cette entreprise.',422],
 SOURCE_POLICY_REQUIRED:['Lecture du site bloquée : ce site n’a pas été découvert et accepté via ProspectOS, et l’opérateur ne l’a pas autorisé.',503],
 DYNAMIC_ANALYSIS_DISABLED:['Lecture des sites découverts désactivée par l’opérateur pour le moment.',503],
 DISCOVERY_CAPABILITY_INVALID:['Lecture du site bloquée : ce prospect ne provient pas d’un site officiel découvert et accepté.',403],
 WEBSITE_MISMATCH:['Lecture du site bloquée : le site du prospect ne correspond plus au site découvert et accepté.',403],
 OFFICIAL_WEBSITE_REQUIRED:['Recherche non applicable : aucun site officiel n’est identifié pour cette entreprise.',422],
 CONFIGURATION_REQUIRED:['Recherche indisponible : configuration serveur incomplète.',503],
 ROBOTS_DENIED:['Lecture refusée : le robots.txt du site ne l’autorise pas.',422],
 ROBOTS_UNAVAILABLE:['Lecture impossible : le robots.txt du site est inaccessible. Par prudence, rien n’a été lu.',422],
 SITE_TIMEOUT:['Lecture impossible : le site n’a pas répondu à temps.',504],
 SITE_NOT_FOUND:['Lecture impossible : le nom de domaine du site ne répond pas.',422],
 SITE_BLOCKED:['Lecture impossible : le site refuse les visites automatisées.',422],
 SITE_HTTP_ERROR:['Lecture impossible : le site a renvoyé une erreur.',502],
 SITE_REDIRECT_REFUSED:['Lecture impossible : le site redirige vers un autre domaine que le site officiel accepté.',422],
 SITE_NOT_HTML:['Lecture impossible : la page du site n’est pas une page web lisible.',422],
 SITE_TOO_LARGE:['Lecture impossible : la page du site est trop volumineuse.',422],
 ANALYSIS_FAILED:['Lecture du site impossible.',502],
};
const refusal=(json:Json,code:string)=>{const r=SCAN_REFUSALS[code]??SCAN_REFUSALS.ANALYSIS_FAILED;return json({error:r[0],code},r[1])};
const SIGNAL_COLUMNS='id,prospect_id,signal_type,status,title,excerpt,source_url,source_domain,source_type,provider,confidence,event_date,published_at,observed_at,date_basis,matched_terms,reviewed_at,rejection_reason,created_at';
const toIntentSignal=(r:Record<string,any>):IntentSignal=>({id:r.id,signal_type:r.signal_type,status:r.status,title:r.title,excerpt:r.excerpt,source_url:r.source_url,source_domain:r.source_domain??null,
 confidence:Number(r.confidence),event_date:r.event_date??null,published_at:r.published_at??null,observed_at:r.observed_at,matched_terms:r.matched_terms??[]});

const profileOf=intentProfileOf;
function repoOf(db:SupabaseClient){
 return {saveSignals:async(prospectId:string,runId:string|null,list:SignalCandidate[])=>{
  const r=await checked(db.rpc('save_signals',{p_prospect_id:prospectId,p_run_id:runId,p_signals:list}));
  return {inserted:Number(r?.inserted??0),duplicates:Number(r?.duplicates??0)};
 }};
}

export async function handleSignals(request:Request,path:string[],body:Record<string,unknown>,db:SupabaseClient,json:Json,deps:SignalDeps):Promise<Response|null>{
 const [resource,id,action]=path;const method=request.method;
 const applies=resource==='prospects'&&(action==='signals'||action==='signal-scan'||action==='monitor')||resource==='signals'&&action==='review'||resource==='projects'&&(action==='intent-profile'||action==='feedback');
 if(!applies)return null;
 if(!uuid.safeParse(id).success)return json({error:'Identifiant invalide'},400);
 if(resource==='projects'&&action==='feedback'){
  if(method!=='GET')return null;
  // S8: what produced answers, from the contact snapshots and each prospect's current status only.
  const snapshots=await checked(db.from('contact_snapshots').select('prospect_id,fit_score,intent_score,signals,contacted_at').eq('project_id',id).order('contacted_at').limit(5000));
  const ids=[...new Set((snapshots??[]).map((r:{prospect_id:string})=>r.prospect_id))];
  const statusOf:Record<string,string>={};
  for(let i=0;i<ids.length;i+=200){for(const r of await checked(db.from('prospects').select('id,status').in('id',ids.slice(i,i+200))))statusOf[r.id]=r.status}
  return json(feedbackReport(snapshots??[],statusOf));
 }
 if(resource==='projects'){
  if(method==='GET')return json({profile:await profileOf(db,id)});
  if(method==='POST'){
   const parsed=IntentProfileSchema.safeParse(body);if(!parsed.success)return json({error:'Profil d’intention invalide'},400);
   return json(await checked(db.rpc('save_intent_profile',{p_project_id:id,p_profile:parsed.data})));
  }
  return null;
 }
 if(resource==='signals'){
  if(method!=='POST')return null;
  const parsed=ReviewSchema.safeParse(body);if(!parsed.success)return json({error:'Décision invalide'},400);
  return json(await checked(db.rpc('review_signal',{p_signal_id:id,p_decision:parsed.data.decision,p_reason:parsed.data.reason??null})));
 }
 const prospect=await checked(db.from('prospects').select('id,name,website,city,project_id,organization_id').eq('id',id).single());
 const now=deps.now();
 if(action==='signals'&&method==='GET'){
  const stored=await checked(db.from('signals').select(SIGNAL_COLUMNS).eq('prospect_id',id).order('observed_at',{ascending:false}).limit(200));
  // Migration 075: a revoked official notice reads « à vérifier » again (the row is untouched; the journal decides).
  const notices=(stored??[]).filter((r:{provider?:string})=>r.provider==='bodacc').map((r:{id:string})=>r.id);
  const rows=notices.length?withNoticeState(stored,(await checked(db.from('notice_reviews').select('signal_id,action,seq,evidence_ids').in('signal_id',notices)))??[]):stored;
  const profile=await profileOf(db,prospect.project_id);
  // Which sources a scan can read for this prospect (the UI enables its button from this, never guesses).
  const accepted=await checked(db.from('discovery_results').select('provider,raw_payload').eq('prospect_id',id).eq('status','accepted'));
  const sources={official_site:!!prospect.website,bodacc:deps.bodaccEnabled&&!!sirenOf(accepted)};
  const monitorRows=await checked(db.from('monitored_prospects').select('frequency_days,next_run_at,last_run_at,paused_reason').eq('prospect_id',id));
  return json({signals:rows,intent:scoreIntent(rows.map(toIntentSignal),profile,now),profile,sources,monitor:monitorRows?.[0]??null});
 }
 if(action==='signals'&&method==='POST'){
  const parsed=ManualSchema.safeParse(body);if(!parsed.success)return json({error:'Signal invalide : type, extrait et URL HTTP(S) requis.'},400);
  const b=parsed.data;const profile=await profileOf(db,prospect.project_id);
  // A link to any page the user read, a LinkedIn post included: it is stored as the user's source, never fetched.
  const checkedItem=toCandidate('user_provided',{signal_type:b.signal_type,title:b.title??b.excerpt.slice(0,120),excerpt:b.excerpt,source_url:b.source_url,source_type:'user_provided',
   event_date:b.event_date??null,published_at:b.published_at??null,metadata:{entered_by:'user'}},profile?.terms??[],now);
  if(!checkedItem.ok)return json({error:checkedItem.code==='FUTURE_DATE'?'Date future refusée.':'Signal invalide : type, extrait et URL HTTP(S) requis.',code:checkedItem.code},400);
  const r=await repoOf(db).saveSignals(id,null,[checkedItem.candidate]);
  return json({...r,duplicate:r.inserted===0},r.inserted?201:200);
 }
 if(action==='monitor'&&method==='POST'){
  // S9: weekly (or daily on Enterprise) monitoring, capped by the plan in the database.
  if(typeof body.enabled!=='boolean'||Object.keys(body).length!==1)return json({error:'Choix invalide'},400);
  if(body.enabled)await deps.requireEntitlement();
  const {data,error}=await db.rpc('set_prospect_monitoring',{p_prospect_id:id,p_enabled:body.enabled});
  if(error){if(String(error.message).includes('monitoring_limit_reached'))return json({error:'Limite de surveillance de votre offre atteinte. Arrêtez la surveillance d’un autre prospect ou passez à l’offre supérieure.',code:'MONITORING_LIMIT_REACHED'},429);throw Error('DATABASE_REQUEST_FAILED')}
  return json(data);
 }
 if(action==='signal-scan'&&method==='POST'){
  await deps.requireEntitlement();
  const accepted:AcceptedDiscoveryResult[]=await checked(db.from('discovery_results').select('status,provider,source_class,website,source_url,raw_payload').eq('prospect_id',id).eq('status','accepted'));
  // S10: the SIREN ProspectOS read in the public register when the prospect was accepted (never typed by a member).
  const siren=deps.bodaccEnabled?sirenOf(accepted):null;
  if(!prospect.website&&!siren)return refusal(json,'NO_OFFICIAL_WEBSITE');
  const profile=await profileOf(db,prospect.project_id);
  const target:SignalTarget={prospect_id:prospect.id,name:prospect.name,website:prospect.website||null,siren,city:prospect.city||null};
  const fixture=accepted.length>0&&accepted.every(r=>r.provider==='fixture');
  const consume=async()=>{await checked(db.rpc('consume_analysis_quota',{p_prospect_id:id}))};
  const scan=(providers:SignalProvider[])=>runSignalScan({targets:[target],providers,profile,budget:{maxRequests:providers.length,deadlineMs:45000},now,runId:null,repo:repoOf(db)});
  // A fixture prospect never touches the network: TEST signals, clearly marked.
  if(fixture){await consume();const {report}=await scan([new FixtureSignalProvider()]);return json({report,pages:0,sources:{official_site:false,bodacc:false},warnings:[]})}
  const bodacc=siren?deps.bodaccProvider():null;
  // The official website: same authorization, audit and plan unit as "Analyser le site". When it cannot be read
  // but the legal announcements can, the scan goes on with them alone (the refusal is still audited).
  let site:OfficialSiteSignalProvider|null=null;let close:((o:'ANALYZED'|'ANALYSIS_FAILED'|'ROBOTS_DENIED'|'QUOTA_EXCEEDED',pages:number|null,failed:number|null)=>Promise<void>)|null=null;
  let siteRefusal:string|null=null;
  if(prospect.website){
   const auth=resolveAnalysisAuthorization({prospectWebsite:prospect.website,acceptedResults:accepted,staticAllowlist:deps.staticAllowlist,dynamicEnabled:deps.dynamicEnabled});
   const audit=deps.audit();
   if(!auth.ok){if(audit){try{await audit.record({userId:deps.userId,prospectId:id,host:null,mode:null,outcome:auth.code})}catch{/* best-effort */}}siteRefusal=auth.code}
   // No audit writer, no fetch.
   else if(!audit)siteRefusal='CONFIGURATION_REQUIRED';
   else{
    // Same rule as the analysis audit: only a plain host name is ever written (never an address or an odd string).
    const auditId=await audit.record({userId:deps.userId,prospectId:id,host:/^[a-z0-9.-]{1,253}$/.test(auth.host)?auth.host:null,mode:auth.mode,outcome:'STARTED'});
    close=async(outcome,pages,failed)=>{try{await audit.complete(auditId,deps.userId,outcome,pages,failed)}catch{/* best-effort */}};
    try{await consume()}catch(error){await close('QUOTA_EXCEEDED',null,null);throw error}
    site=new OfficialSiteSignalProvider(deps.sitePageFetcher(auth.fetchPolicy),auth.url);
   }
  }
  if(!site&&!bodacc)return refusal(json,siteRefusal??'NO_OFFICIAL_WEBSITE');
  const providers:SignalProvider[]=[...(site?[site]:[]),...(bodacc?[bodacc]:[])];
  let report:ScanReport;
  try{({report}=await scan(providers))}catch(error){if(close){await close('ANALYSIS_FAILED',null,null);try{await deps.refundAnalysis()}catch{/* best-effort */}}throw error}
  let siteError:string|null=null;
  if(site&&close){
   if(site.lastError){
    // The home page could not be read: nothing was learned from the site, its plan unit is given back.
    const cause=site.lastError instanceof Error?site.lastError.message:String(site.lastError);
    siteError=analysisFailureCode(cause);
    await close(siteError==='ROBOTS_DENIED'?'ROBOTS_DENIED':'ANALYSIS_FAILED',0,null);
    try{await deps.refundAnalysis()}catch{/* best-effort */}
    if(!bodacc)return refusal(json,siteError);
   }else await close('ANALYZED',site.lastReport.pages,site.lastReport.failed_pages);
  }
  // A collective proceeding is never a reason to call: it is not saved as a signal, and the user is told.
  const warnings=bodacc&&bodacc.lastReport.collective_procedures>0?['COLLECTIVE_PROCEDURE']:[];
  return json({report,pages:site&&!site.lastError?site.lastReport.pages:0,sources:{official_site:!!site&&!site.lastError,bodacc:!!bodacc},site_refusal:siteRefusal??siteError,warnings});
 }
 return null;
}
