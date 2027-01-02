import {after} from 'next/server';
import {z} from 'zod';
import {handleDiscovery} from '../../../../src/discovery/api';
import {handlePublicRecords} from '../../../../src/discovery/public-records-api';
import {legalNoticeStep} from '../../../../src/discovery/legal-notice';
import {registryCreationRefusal} from '../../../../src/discovery/registry-creation';
import {handleMorningDigest} from '../../../../src/digest/api';
import {projectCriteria} from '../../../../src/domain/relations';
import {authenticatedDb} from '../../../../src/server/db';
import {analyzeOffer,AnalyzeOfferError} from '../../../../src/server/ai';
import {composeOutreachMessage,structureIcp} from '../../../../src/server/ai';
import {handleIcpImport} from '../../../../src/icp-import/api';
import {icpImportEnabled} from '../../../../src/icp-import/flag';
import {handleTenders,tendersEnabled} from '../../../../src/tenders/api';
import {handleBoampWatch,boampWatchEnabled} from '../../../../src/tenders/watch-api';
import {handleDemoShares} from '../../../../src/demo-share/api';
import {handleDedicated,memberOrganizations} from '../../../../src/dedicated/api';
import {dedicatedTrackingEnabled} from '../../../../src/dedicated/flag';
import {notifyAcceptance} from '../../../../src/dedicated/send';
import {handleNotifications} from '../../../../src/notifications/api';
import {handleLeads} from '../../../../src/leads/api';
import {handleNotices} from '../../../../src/notices/api';
import {handleWhyCall,handleWhyCalls} from '../../../../src/whycall/api';
import {handleLastReading} from '../../../../src/nba/last-reading';
import {handleTrial} from '../../../../src/trial/api';
import {handleOnboarding} from '../../../../src/onboarding/api';
import {onboardingDeps} from '../../../../src/onboarding/server';
import {handlePartners} from '../../../../src/partners/api';
import {handleCockpit} from '../../../../src/cockpit/api';
import {stripeInvoiceReader} from '../../../../src/cockpit/clients';
// « Entreprises ayant cédé un fonds » (migration 058): the server registers the sellers' reader (never in a browser's bundle).
import '../../../../src/discovery/sellers-reader.server';
import {handleApp} from '../../../../src/pwa/api';
import {vapidConfig} from '../../../../src/pwa/webpush';
import {sendQueuedWebPush} from '../../../../src/pwa/send';
import {partnersEnabledIn} from '../../../../src/partners/flag';
import {analyzeCompanyGuarded} from '../../../../src/server/ai-guard';
import {checked as checkedRpc} from '../../../../src/discovery/repository';
import {CriterionContextSchema,normalizeCriteriaInput,criteriaIssueMessage} from '../../../../src/discovery/types';
import {requireActiveEntitlement,effectiveEntitlement} from '../../../../src/server/entitlement';
import {attachEvidenceSources} from '../../../../src/server/evidence-sources';
import {handleUserDeclared} from '../../../../src/server/user-declared';
import {buildAccountExportZip,anonymizeAuthUser} from '../../../../src/server/account';
import {recordApiUsage} from '../../../../src/server/usage';
import {readAllPages} from '../../../../src/server/paged';
import {hitForAccount,ruleForPath,tooManyRequests,SITE_RULE,COMPANY_RULE} from '../../../../src/server/rate-limit';
import {releaseCommercialUse} from '../../../../src/server/commercial-usage';
import {newInviteToken,inviteTokenHash,isInviteToken,inviteLink,teamError,TEAM_ERRORS} from '../../../../src/server/team';
import {createAdminClient} from '../../../../src/server/admin-client';
import {verifyTrialFill} from '../../../../src/trial/verify';
import {recordUxEvent,handleZfEvent,UX_KIND_BY_ACTION} from '../../../../src/server/ux-events';
import {handleProductEvent} from '../../../../src/server/product-events';
import {countTrialStarted,readPublicCounts} from '../../../../src/server/public-events';
import {writesBusinessData} from '../../../../src/server/read-only';
// The event-first search's own business resources, named here only (tests/signal-discovery.test.ts 14): read-only too.
const SIGNAL_FIRST_RESOURCES:ReadonlySet<string>=new Set(['signal-discovery-runs','signal-discovery-candidates']);
import {zeroFrictionTodayEnabledFor,zeroFrictionTodayGate} from '../../../../src/ux/zero-friction';
import {parseUxHeader,UX_HEADER} from '../../../../src/ux/variant';
import {createHash} from 'node:crypto';
import {handleSignals} from '../../../../src/signals/api';
import {autoVerifyProspect,registerGate} from '../../../../src/autoverify/run';
import {withSystemVerifier} from '../../../../src/autoverify/rules';
import {handleSignalDiscovery,signalDiscoveryEnabled} from '../../../../src/signal-discovery/api';
import {BraveSignalSearchProvider} from '../../../../src/signal-discovery/brave';
import {BodaccSignalProvider,bodaccEnabled} from '../../../../src/signals/providers/bodacc';
import {intentProfileOf,verifiedSignalsOf,recordContactSnapshot} from '../../../../src/signals/context';
import {createSupabaseAnalysisAudit} from '../../../../src/discovery/analysis-audit';
import {createPolicyFetcher} from '../../../../src/discovery/website-analysis';
import {dynamicAnalysisEnabled} from '../../../../src/discovery/analysis-authorization';
import {safeFetch} from '../../../../src/discovery/safe-fetch';
import {startCheckout,openPortal} from '../../../../src/server/billing/checkout';
import {billingDeps,appOrigin,supabaseWatchStore} from '../../../../src/server/billing';
import {startWatchCheckout,switchWatchToAnnual} from '../../../../src/server/billing/watch';
import {enrichDepartments} from '../../../../src/collect/config';
import {handleWatch} from '../../../../src/watch/api';
import {notifyWatchCustomer,sendOwedWatchMails} from '../../../../src/watch/send';
import {readCompany} from '../../../../src/watch/company';
import type {Candidate} from '../../../../src/watch/model';
import {loadWatchCoverage} from '../../../../src/watch/coverage';
import {sellableCoverage} from '../../../../src/domain/watch-coverage';
import {billingConfig,checkoutAvailability,watchTestOpenRegions} from '../../../../src/server/billing/config';
import {saveProviderCredential,listProviderCredentials,deleteProviderCredential,resolveProviderCredential,parseProviderCredentialSave} from '../../../../src/server/byok';
import {DEFAULT_CRITERIA,OUTREACH_STATUSES,validateCriteria,generateOutreach,scoreProspect,csv,safeLink} from '../../../../src/domain/core';
import {STATUSES} from '../../../../src/domain/statuses';
import {handleOutreachIntelligence,PUBLIC_CONTENT_COLUMNS} from '../../../../src/outreach/api';
import {handleNextBestActions,nextBestActionEnabled} from '../../../../src/nba/api';
import {registerFacts,markedNow,shownNow,isRefused,keepProspectable,withoutRefusedResults,contactStatusRefusal} from '../../../../src/server/opposition';
import {TO_IDENTIFY,hasSiren} from '../../../../src/domain/to-identify';
import {refreshNow} from '../../../../src/collect/refresh';
import {composeRuleBased,withOptOut,withRegistrySource,registrySourceSentence} from '../../../../src/outreach/compose';
import {latestBodaccDate} from '../../../../src/contact/contact-sheet';
import {handleContactSheet} from '../../../../src/contact/contact-api';
import {handlePhone} from '../../../../src/contact/phone-api';
import {googlePlacesConfig} from '../../../../src/contact/google-places';
import {hasContactData} from '../../../../src/domain/contact-mask';
import {recordProductEvent} from '../../../../src/server/product-events';
import {alertListRefused,sendTestAlert} from '../../../../src/server/ops-alert';
import {generateOutreachWithAi,type AiGenerateResult} from '../../../../src/outreach/ai-generate';
import {aiOutreachEnabled,withAiOutreachUsage} from '../../../../src/outreach/ai-switch';
import {styleOf} from '../../../../src/outreach/style';
import {OUTREACH_TRANSITIONS,isOutreachAction,allowedFrom,carriesContent,SOURCE_NOT_VERIFIED,isSourceNotVerified,REGISTRY_OPPOSITION,isRegistryOpposition,UNIDENTIFIED_COMPANY,isIdentifiedCompany} from '../../../../src/outreach/workflow';
export const runtime='nodejs';
export const maxDuration=60;
// Owner request (25 Dec. 2026, src/server/opposition.ts): the register's latest reading, asked again by every list, export
// and sending; before a delivery it is read now (40 s at most — the rest is said, never sent).
const readRegisterFacts=registerFacts(createAdminClient);
const refreshRegister=refreshNow(createAdminClient,()=>Date.now()+40_000);
export const dynamic='force-dynamic';
const json=(value:unknown,status=200)=>Response.json(value,{status,headers:{'Cache-Control':'no-store'}});
// Commercial plan refusals (migration 016): their own code, status and sentence (localized by the client).
const COMMERCIAL_REFUSALS:Record<string,[string,number]>={
 PLAN_LIMIT_REACHED:['Limite de votre offre atteinte pour la période en cours. Consultez votre utilisation dans Compte.',429],
 OFFER_LIMIT_REACHED:['Quota d’analyses d’offre atteint pour cette période.',429],
 OFFER_ANALYSIS_IN_PROGRESS:['Cette analyse d’offre est déjà en cours. Patientez quelques secondes.',409],
};
// 4A.5: runs the real provider call and, if it fails with a business-logic error that still carries real
// usage (AnalyzeOfferError — see src/server/ai.ts), meters that usage BEFORE propagating the exact same
// public error code the client has always received. A plain Error (network failure, non-2xx, a
// pre-provider guard like BYOK_CREDENTIAL_INVALID) carries no usage and is rethrown untouched, exactly
// as before — this never changes the UI message, the HTTP status, or the success path, and can never
// meter twice (analyzeOffer runs exactly once per call here, no retry is ever introduced).
async function callProviderMeteringFailure(call:()=>ReturnType<typeof analyzeOffer>,meter:{organizationId:string;projectId:string;userId:string}){
 try{
  return await call();
 }catch(err){
  if(err instanceof AnalyzeOfferError&&err.usage){
   await recordApiUsage({organizationId:meter.organizationId,projectId:meter.projectId,userId:meter.userId,provider:err.usage.provider as 'anthropic'|'openai',operation:'offer_analysis',model:err.usage.model,inputTokens:err.usage.input_tokens,outputTokens:err.usage.output_tokens,billingSource:err.usage.credential_source});
  }
  throw err instanceof AnalyzeOfferError?Error(err.message):err;
 }
}
async function dedicatedTrackingFor(db:Awaited<ReturnType<typeof authenticatedDb>>['db']){
 if(!dedicatedTrackingEnabled(process.env))return {enabled:false,client:false,proposals:0,statements:0};
 // A contract of one of the account's OWN organizations (the administrator reads every contract, but is not their client).
 try{
  const orgs=await memberOrganizations(db);if(!orgs.length)return {enabled:true,client:false,proposals:0,statements:0};
  const {count,error}=await db.from('dedicated_contracts').select('id',{count:'exact',head:true}).in('organization_id',orgs);
  // What waits for the client (the sign-in notice): proposals to accept, statements to validate.
  const [p,s]=await Promise.all([db.from('dedicated_contracts').select('id',{count:'exact',head:true}).in('organization_id',orgs).eq('status','PROPOSED'),
   db.from('dedicated_statements').select('id',{count:'exact',head:true}).in('organization_id',orgs).is('validated_at',null)]);
  return {enabled:true,client:!error&&(count??0)>0,proposals:p.error?0:p.count??0,statements:s.error?0:s.count??0};
 }catch{return {enabled:true,client:false,proposals:0,statements:0}}
}
async function handler(request:Request,context:{params:Promise<{path:string[]}>}){
 try {
 const {db,user}=await authenticatedDb(request);const {path}=await context.params;const [resource,id]=path;
 // Shared rate limit per account (migration 047, src/server/rate-limit.ts): fail-open if the counter is unavailable.
 const rate=await hitForAccount((fn,args)=>db.rpc(fn,args),ruleForPath(path),e=>console.warn(JSON.stringify(e)));
 if(!rate.allowed)return tooManyRequests(rate.retryAfter,{error:'Trop de requêtes. Réessayez dans un instant.',code:'RATE_LIMITED'});
 // UX A/B (src/ux/variant.ts): a presentation label for analytics only, never read by any check below.
 const ux=parseUxHeader(request.headers.get(UX_HEADER));
 const uxAdmin=()=>{try{return createAdminClient()}catch{return null}};
 // Fin d'essai en lecture seule (src/server/read-only.ts, migration 062): an ended access reads its data but changes none of it.
 if(writesBusinessData(request.method,path,SIGNAL_FIRST_RESOURCES))await requireActiveEntitlement(db,user.id);
 // ICP import (src/icp-import/api.ts, docs/ICP_IMPORT.md): a file arrives as the raw body (≤ 4 MiB) and pasted text up to
 // 50 000 characters — both read there with their own limits, BEFORE the generic JSON read below (20 000 characters).
 const icpImportResponse=await handleIcpImport(request,path,db,json,{enabled:icpImportEnabled(process.env),userId:user.id,now:Date.now,
  requireEntitlement:()=>requireActiveEntitlement(db,user.id),admin:createAdminClient,aiProvider:process.env.AI_PROVIDER,
  resolveCredential:organizationId=>resolveProviderCredential(organizationId,'anthropic'),structure:structureIcp,
  meter:({organizationId,projectId,usage,attempt})=>recordApiUsage({organizationId,projectId,userId:user.id,provider:usage.provider,operation:'offer_analysis',model:usage.model,inputTokens:attempt.input_tokens,outputTokens:attempt.output_tokens,billingSource:usage.credential_source}),
  release:()=>releaseCommercialUse(createAdminClient(),user.id,'ai_offer'),log:line=>console.info(JSON.stringify(line))});
 if(icpImportResponse)return icpImportResponse;
 // Open public tenders from the BOAMP (src/tenders/api.ts, docs/TENDERS.md): read-only, behind TENDERS_ENABLED.
 const tendersResponse=await handleTenders(request,path,json,{enabled:tendersEnabled(process.env),requireEntitlement:()=>requireActiveEntitlement(db,user.id),
  log:event=>console.info(JSON.stringify(event))});
 if(tendersResponse)return tendersResponse;
 // Veille dédiée (migration 043, src/dedicated/api.ts): reads its own body (a delivery or a proposal PDF exceeds the 20 kB
 // limit below), behind DEDICATED_TRACKING_ENABLED; independent of the subscription (no entitlement check).
 const dedicatedResponse=await handleDedicated(request,path,db,json,{enabled:dedicatedTrackingEnabled(process.env),now:()=>new Date(),userEmail:user.email??null,
  notifyAccepted:notifyAcceptance,registerFacts:readRegisterFacts,refresh:refreshRegister});
 // A veille delivery just created queued a web push for the client's members (migration 057): sent now, best effort.
 if(dedicatedResponse&&request.method==='POST'&&dedicatedResponse.ok)await sendQueuedWebPush(createAdminClient());
 if(dedicatedResponse)return dedicatedResponse;
 // Base entreprises de la veille (migration 049, src/leads/api.ts): administrator only, checked by the database.
 const leadsResponse=await handleLeads(request,path,db,json,{enabled:dedicatedTrackingEnabled(process.env),registerFacts:readRegisterFacts,refresh:refreshRegister});
 if(leadsResponse&&request.method==='POST'&&leadsResponse.ok)await sendQueuedWebPush(createAdminClient());
 if(leadsResponse)return leadsResponse;
 // Entrée d'un nouveau client (PR C, C1, src/onboarding/api.ts): the client's site → its trade → the companies proposed;
 // the watch profile is protected by the database (migration 072: members of the project's organization only).
 const onboardingResponse=await handleOnboarding(request,path,db,json,{...onboardingDeps(async()=>(await hitForAccount((fn,args)=>db.rpc(fn,args),SITE_RULE,e=>console.warn(JSON.stringify(e)))).allowed),
  event:(kind,project)=>recordProductEvent({kind,project_id:project},db,{admin:uxAdmin,now:()=>new Date()}),
  // Migration 094: the trial's companies verified right after the response (one run per project, the shared register limit).
  verifyTrialFill:project=>after(async()=>{const admin=uxAdmin();if(!admin)return;try{await verifyTrialFill(admin,project,{log:e=>console.info(JSON.stringify(e))})}catch{/* the night verifies */}})});
 if(onboardingResponse)return onboardingResponse;
 // Veille des marchés publics BOAMP (migration 081, src/tenders/watch-api.ts): members of the project's organization only
 // (the database checks it); read-only, each notice with the DILA's mention and its official link.
 const boampResponse=await handleBoampWatch(request,path,db,json,{enabled:boampWatchEnabled(process.env)});
 if(boampResponse)return boampResponse;
 // Veille en libre-service (migration 090, src/watch/api.ts): the customer's watch (members only, RLS), its Stripe
 // checkout (the server builds the lines; WATCH_CHECKOUT_ENABLED required) and the administrator's « Valider l'envoi ».
 // Owner decision (21 Dec. 2026): sold online = in the sale list AND measured open (src/domain/watch-coverage.ts).
 const watchCoverage=()=>loadWatchCoverage(createAdminClient,enrichDepartments(process.env)).then(c=>sellableCoverage(c,{testOpen:watchTestOpenRegions(process.env)}));
 const watchCompany=async(siren:string)=>readCompany(siren,{fetch,gate:registerGate(createAdminClient()),allowed:async()=>(await hitForAccount((fn,args)=>db.rpc(fn,args),COMPANY_RULE,e=>console.warn(JSON.stringify(e)))).allowed});
 const watchResponse=await handleWatch(request,path,db,json,{user:{id:user.id,email:user.email??null},
  checkout:b=>{const d=billingDeps();return startWatchCheckout({userId:user.id,email:user.email??null,body:b,origin:appOrigin(request)},{...d,watch:supabaseWatchStore(db),coverage:watchCoverage,company:watchCompany})},
  annual:b=>{const d=billingDeps();return switchWatchToAnnual({userId:user.id,body:b},{...d,watch:supabaseWatchStore(db)})},
  availability:()=>checkoutAvailability(billingConfig()).watch,
  coverage:watchCoverage,reading:()=>enrichDepartments(process.env),company:watchCompany,
  candidates:async args=>{const {data,error}=await createAdminClient().rpc('watch_candidates',args);if(error)throw Error('DATABASE_REQUEST_FAILED');return (data??[]) as Candidate[]},
  notifyCustomer:async v=>{await notifyWatchCustomer(v)}});
 // Back from the payment, the customer opens this page: an e-mail still waiting (migration 098) gets another try.
 if(watchResponse&&path[0]==='watch'&&!path[1])after(async()=>{await sendOwedWatchMails()});
 if(watchResponse)return watchResponse;
 // Programme partenaires (migration 052, src/partners/api.ts): the partner space and the administrator's dashboard, behind
 // NEXT_PUBLIC_PARTNERS_ENABLED; the database checks the partner and the administrator.
 const partnersResponse=await handlePartners(request,path,db,json,{enabled:partnersEnabledIn(process.env),origin:appOrigin(request)});
 if(partnersResponse)return partnersResponse;
 // Cockpit administrateur (migration 056, src/cockpit/api.ts): administrator only, checked by the database (INTERNAL + RLS).
 const cockpitResponse=await handleCockpit(request,path,db,json,{invoices:stripeInvoiceReader(),
  testAlert:()=>sendTestAlert({admin:uxAdmin,env:process.env,log:line=>console.error(JSON.stringify(line))}),
  publicCounts:async days=>{const admin=uxAdmin();return admin?readPublicCounts(admin,days,new Date()):null}});
 if(cockpitResponse)return cockpitResponse;
 // ProspectOS installable (migration 057, src/pwa/api.ts): the account's own notification settings and install invitation.
 const appResponse=await handleApp(request,path,db,json,{vapidPublicKey:vapidConfig(process.env)?.publicKey??null});
 if(appResponse)return appResponse;
 // Notification centre (migration 044): the bell of the v2 shell. The administrator flag is the caller's OWN active INTERNAL
 // entitlement, read under RLS (the database still decides what each one may read).
 if(path[0]==='notifications'){
  const {data:ent}=await db.from('account_entitlements').select('plan,status').eq('user_id',user.id).maybeSingle();
  const notificationsResponse=await handleNotifications(request,path,db,json,{dedicatedEnabled:dedicatedTrackingEnabled(process.env),now:()=>new Date(),
   admin:(ent as {plan?:string;status?:string}|null)?.plan==='INTERNAL'&&(ent as {status?:string}).status==='ACTIVE'});
  if(notificationsResponse)return notificationsResponse;
 }
 let body:Record<string,any>={};
 if(!['GET','HEAD'].includes(request.method)){const raw=await request.text();if(raw.length>20000)return json({error:'Corps trop volumineux'},413);try{body=JSON.parse(raw||'{}')}catch{return json({error:'JSON invalide'},400)}if(!body||Array.isArray(body))return json({error:'Objet requis'},400)}
 const discoveryResponse=await handleDiscovery(request,path,body,db,user);if(discoveryResponse)return withoutRefusedResults(path,discoveryResponse,readRegisterFacts);
 // Public registers of one prospect (src/discovery/public-records-api.ts): company register + public procurement awards,
 // gated and metered like "Analyser le site"; its plan unit is released through the privileged client on failure.
 const publicRecordsResponse=await handlePublicRecords(request,path,body,db,json,{requireEntitlement:()=>requireActiveEntitlement(db,user.id),
  release:()=>releaseCommercialUse(createAdminClient(),user.id,'analysis'),
  writeCompanyCache:async rows=>{const {error}=await createAdminClient().rpc('upsert_company_cache',{p_rows:rows});if(error)throw Error('COMPANY_CACHE_UNAVAILABLE')},log:event=>console.info(JSON.stringify({component:'public_records',...event})),legalNotice:legalNoticeStep()});if(publicRecordsResponse)return publicRecordsResponse;
 // « Joindre le décideur » (PR B1, src/contact/contact-api.ts): executives and head office read live from the register,
 // never stored; refused for a company that may not be prospected. A reading: no entitlement, no plan unit.
 const contactResponse=await handleContactSheet(request,path,db,json,{writeCompanyCache:async rows=>{const {error}=await createAdminClient().rpc('upsert_company_cache',{p_rows:rows});if(error)throw Error('COMPANY_CACHE_UNAVAILABLE')},
  log:event=>console.info(JSON.stringify(event))});if(contactResponse)return contactResponse;
 // « Confirmer l'entreprise » (migration 075, src/notices/api.ts): the register read live, written to the cache by the server,
 // then the database confirms (or refuses with the reason) and audits; « Annuler » adds a journal row, nothing is deleted.
 // « Pourquoi l'appeler » (owner decision, 20 Dec. 2026, src/whycall/api.ts): read-only, as the member.
 const lastReadingResponse=await handleLastReading(request,path,db,json,{admin:createAdminClient,now:()=>new Date()});if(lastReadingResponse)return lastReadingResponse;
 const whyCallResponse=await handleWhyCall(request,path,db,json)??await handleWhyCalls(request,path,db,json);if(whyCallResponse)return whyCallResponse;
 const noticesResponse=await handleNotices(request,path,body,db,json,{registerFacts:readRegisterFacts,writeCompanyCache:async rows=>{const {error}=await createAdminClient().rpc('upsert_company_cache',{p_rows:rows});if(error)throw Error('COMPANY_CACHE_UNAVAILABLE')},
  log:event=>console.info(JSON.stringify(event))});if(noticesResponse)return noticesResponse;
 // The watch's trial banner on « Aujourd'hui » (migration 093, src/trial/api.ts): read as the member, nothing outside a trial.
 const trialResponse=await handleTrial(request,path,db,json,process.env,Date.now(),()=>checkoutAvailability(billingConfig()).watch.month);if(trialResponse)return trialResponse;
 // « Afficher le téléphone » (PR B2, src/contact/phone-api.ts): the official site, then Google Places only once its key is
 // set (absent = off, silently). Only a number shown is counted (migration 064); the number is never stored nor logged.
 const google=googlePlacesConfig(process.env);
 const phoneResponse=await handlePhone(request,path,db,json,{
  fetchPage:(url,policy)=>safeFetch(url,{...policy,respectRobots:true,maxBytes:500000,timeoutMs:10000,maxRedirects:3,forbidHttpsDowngrade:true}),
  google:google?{config:google,fetch,take:async max=>{const {data,error}=await createAdminClient().rpc('google_places_take',{p_max:max});if(error)throw Error('GOOGLE_CEILING_UNAVAILABLE');return data===true},
   placeId:{get:async siren=>{const {data}=await createAdminClient().from('company_places').select('place_id').eq('siren',siren).maybeSingle();return (data as {place_id?:string}|null)?.place_id??null},
    set:async(siren,id)=>{await createAdminClient().from('company_places').upsert({siren,place_id:id,checked_at:new Date().toISOString()})}}}:null,
  writeCompanyCache:async rows=>{const {error}=await createAdminClient().rpc('upsert_company_cache',{p_rows:rows});if(error)throw Error('COMPANY_CACHE_UNAVAILABLE')},
  event:(kind,project)=>recordProductEvent({kind,project_id:project},db,{admin:uxAdmin,now:()=>new Date()}),
  log:event=>console.info(JSON.stringify(event))});if(phoneResponse)return phoneResponse;
 // Signal Engine (src/signals/api.ts): signals, review, site scan and intent profile. The site scan shares the
 // authorization, audit and plan unit of "Analyser le site"; its audit writer is the server's privileged client.
 const signalsResponse=await handleSignals(request,path,body,db,json,{
  userId:user.id,now:()=>new Date(),
  audit:()=>{try{return createSupabaseAnalysisAudit(createAdminClient(),user.id)}catch{return null}},
  sitePageFetcher:policy=>{const fetchPage=createPolicyFetcher(safeFetch);return url=>fetchPage(url,policy)},
  staticAllowlist:(process.env.DISCOVERY_ALLOWED_HOSTS??'').split(',').map(s=>s.trim().toLowerCase()).filter(Boolean),
  dynamicEnabled:dynamicAnalysisEnabled(process.env.DISCOVERY_DYNAMIC_ANALYSIS_ENABLED),
  requireEntitlement:()=>requireActiveEntitlement(db,user.id),
  bodaccEnabled:bodaccEnabled(process.env),bodaccProvider:()=>new BodaccSignalProvider(),
  refundAnalysis:()=>releaseCommercialUse(createAdminClient(),user.id,'analysis'),
 });
 // 076: the official notices a member's scan or monitoring run just added are verified automatically when every condition
 // holds (the database decides); best effort, the nightly run catches the rest.
 if(signalsResponse&&request.method==='POST'&&signalsResponse.ok&&path[0]==='prospects'&&(path[2]==='signal-scan'||path[2]==='monitor'))
  await autoVerifyProspect(createAdminClient(),path[1]!,{log:event=>console.info(JSON.stringify(event))}).catch(()=>0);
 if(signalsResponse)return signalsResponse;
 // Signal-first Discovery (src/signal-discovery/api.ts): event search before any prospect exists; same Discovery unit,
 // candidates reviewed by a person, added as PENDING_REVIEW signals. Brave usage metered like company Discovery.
 const signalDiscoveryResponse=await handleSignalDiscovery(request,path,body,db,json,{
  enabled:signalDiscoveryEnabled(process.env),userId:user.id,now:()=>new Date(),
  requireEntitlement:()=>requireActiveEntitlement(db,user.id),writer:()=>createAdminClient(),
  provider:()=>new BraveSignalSearchProvider(process.env.BRAVE_SEARCH_API_KEY??''),
  meter:(run,requestCount)=>recordApiUsage({organizationId:run.organization_id,projectId:run.project_id,userId:user.id,provider:'brave',operation:'search',requestCount}),
  log:line=>console.info(JSON.stringify(line)),
 });if(signalDiscoveryResponse)return signalDiscoveryResponse;
 // O1/O2 (src/outreach/api.ts): the caller's own style profile, and public content (pasted by a person, reviewed by a person).
 const outreachResponse=await handleOutreachIntelligence(request,path,body,db,json,{requireEntitlement:()=>requireActiveEntitlement(db,user.id)});if(outreachResponse)return outreachResponse;
 // Next Best Action (src/nba/api.ts, migration 031): decisions and drafts only — nothing is sent. Flag off = 404.
 const nbaResponse=await handleNextBestActions(request,path,body,db,json,{enabled:nextBestActionEnabled(process.env)||zeroFrictionTodayGate(process.env),now:()=>new Date(),
  alert:e=>after(async()=>{await alertListRefused(e,{admin:uxAdmin,env:process.env,log:line=>console.error(JSON.stringify(line))})}),
  requireEntitlement:()=>requireActiveEntitlement(db,user.id),registerFacts:readRegisterFacts});if(nbaResponse)return nbaResponse;
 // Morning recap (src/digest/api.ts, migration 040): the member's own choice — nothing is enabled without it.
 const morningDigestResponse=await handleMorningDigest(request,path,body,db,json,{env:process.env,userId:user.id});if(morningDigestResponse)return morningDigestResponse;
 // Demo links (src/demo-share/api.ts, migration 042): owner-only create / list / revoke, and the copy after sign-up.
 const demoShareResponse=await handleDemoShares(request,path,body,db,json);if(demoShareResponse)return demoShareResponse;
 const checked=async(query:PromiseLike<any>)=>{const {data,error}=await query;if(error)throw Error('DATABASE_REQUEST_FAILED');return data};
 if(resource==='organizations'){
 if(request.method==='GET')return json(await checked(db.from('organizations').select('*')));
 if(request.method==='POST'){if(typeof body.name!=='string'||!body.name.trim()||body.name.length>120)return json({error:'Nom requis'},400);return json(await checked(db.rpc('create_organization',{name:body.name.trim()})),201)}
 }
 if(resource==='projects'){
 if(request.method==='GET')return json(await checked(db.from('projects').select('*,icps(*)').order('created_at')));
 if(request.method==='POST'){
 if(typeof body.name!=='string'||!body.name.trim()||body.name.length>120||typeof body.organization_id!=='string')return json({error:'Projet invalide'},400);
 return json(await checked(db.from('projects').insert({name:body.name.trim(),organization_id:body.organization_id,offer:String(body.offer??'').slice(0,4000)}).select().single()),201);
 }
 if(request.method==='PATCH'&&id){if(typeof body.offer!=='string')return json({error:'Offre requise'},400);return json(await checked(db.from('projects').update({offer:body.offer.slice(0,4000)}).eq('id',id).select().single()))}
 }
 if(resource==='icps'&&request.method==='POST'){
 // The same schema Discovery search uses for its own criteria context — a single source of truth for
 // "what is a valid Criterion", including a user-authored `rules` (bounds, dedup, discriminant all
 // enforced here). A malformed direct API payload is rejected here, not silently accepted.
 // Half-empty rules are dropped first, and a refusal names the criterion and the field (src/discovery/types.ts).
 const rawCriteria=normalizeCriteriaInput(body.criteria??DEFAULT_CRITERIA);const parsedCriteria=z.array(CriterionContextSchema).max(30).safeParse(rawCriteria);
 if(!parsedCriteria.success)return json({error:`Critères invalides : ${criteriaIssueMessage(parsedCriteria.error,rawCriteria)}`,code:'INVALID_CRITERIA'},400);
 const criteria=parsedCriteria.data;
 try{validateCriteria(criteria)}catch{return json({error:'Critères invalides : poids total 100 requis'},400)}
 const project=await checked(db.from('projects').select('*').eq('id',body.project_id).single());
 return json(await checked(db.from('icps').upsert({project_id:project.id,organization_id:project.organization_id,criteria},{onConflict:'project_id'}).select().single()));
 }
 if(resource==='prospects'){
 // Q1 (audit): every prospect of the project, page by page (src/server/paged.ts) — never cut silently at 1 000 rows.
 if(request.method==='GET'){const pid=new URL(request.url).searchParams.get('project_id');if(!pid)return json({error:'Projet requis'},400);
  const all=await readAllPages((from,to)=>db.from('prospects').select('*,evidence(*),channels(*)').eq('project_id',pid).order('created_at',{ascending:false}).order('id').range(from,to));
  return Response.json(await attachEvidenceSources(db,await shownNow(all.rows,readRegisterFacts)),{headers:{'Cache-Control':'no-store',...(all.truncated?{'X-ProspectOS-Truncated':String(all.rows.length)}:{})}})}
 if(request.method==='POST'){
 if(typeof body.name!=='string'||!body.name.trim()||body.name.length>160||!safeLink(String(body.website??'')))return json({error:'Nom et URL HTTP(S) requis'},400);
 const project=await checked(db.from('projects').select('*').eq('id',body.project_id).single());
 // Migration 068: a record from the register's address gets its SIREN at once; the same SIREN in the project, a sole
 // trader or a ceased company is refused with the reason (and the existing record, for a SIREN already taken).
 const created=await db.from('prospects').insert({project_id:project.id,organization_id:project.organization_id,name:body.name.trim(),website:body.website,city:String(body.city??'').slice(0,120),status:'À analyser'}).select().single();
 const refusal=registryCreationRefusal(created.error);if(refusal)return json(refusal,409);
 return json(await checked(Promise.resolve(created)),201);
 }
 if(request.method==='PATCH'&&id){if(!STATUSES.includes(body.status))return json({error:'Statut invalide'},400);const no=await contactStatusRefusal(db,id,body.status,readRegisterFacts);if(no)return json(no,409);const updated=await checked(db.from('prospects').update({status:body.status}).eq('id',id).select().single());
 // Signal Engine S8: moving a prospect to "Contacté" freezes why it was contacted (best-effort, never blocks the change).
 if(body.status==='Contacté')await recordContactSnapshot(db,id,null,'status_contacted');
 return json(updated)}
 }
 if(resource==='evidence'&&request.method==='POST'){
 // UI-4: a declaration without a source has its own closed contract (src/server/user-declared.ts); the sourced path below is unchanged.
 if(body?.status==='USER_DECLARED'){const r=await handleUserDeclared(body,db,user);return json(r.body,r.status)}
 if(typeof body.criterion!=='string'||typeof body.value!=='boolean'||!safeLink(String(body.source_url??''))||typeof body.excerpt!=='string'||!body.excerpt.trim()||body.excerpt.length>1500||!['VERIFIED','NOT_VERIFIED','CONTRADICTED','INFERRED_UNCONFIRMED'].includes(body.status))return json({error:'Preuve invalide'},400);
 const observed=new Date(body.observed_at);if(!Number.isFinite(+observed)||+observed>Date.now())return json({error:'Date invalide'},400);
 const p=await checked(db.from('prospects').select('*').eq('id',body.prospect_id).single());
 const icp=await checked(db.from('icps').select('criteria').eq('project_id',p.project_id).single());if(!icp.criteria.some((c:{key:string})=>c.key===body.criterion))return json({error:'Critère absent de votre cible'},400);
 return json(await checked(db.from('evidence').insert({prospect_id:p.id,organization_id:p.organization_id,criterion:body.criterion,value:body.value,status:body.status,source_url:body.source_url,excerpt:body.excerpt,observed_at:body.observed_at,verified_by:body.status==='VERIFIED'||body.status==='CONTRADICTED'?user.id:null}).select().single()),201);
 }
 if(resource==='channels'&&request.method==='POST'){
 // Owner decision (5 Dec. 2026, PR D1): a phone number or an e-mail address is never recorded as a contact channel.
 if(body.kind==='phone'||body.kind==='email'||hasContactData(String(body.value??''))||hasContactData(String(body.source_url??'')))return json({error:'Un téléphone ou un e-mail n’est jamais enregistré : le numéro de l’entreprise s’affiche avec « Afficher le téléphone ».',code:'CONTACT_DATA_NOT_STORED'},400);
 if(!['form','linkedin','whatsapp','instagram'].includes(body.kind)||typeof body.value!=='string'||!body.value.trim()||body.value.length>500||!safeLink(String(body.source_url??'')))return json({error:'Canal invalide'},400);
 if(['form','linkedin','whatsapp','instagram'].includes(body.kind)&&!safeLink(body.value))return json({error:'URL de canal invalide'},400);
 const p=await checked(db.from('prospects').select('*').eq('id',body.prospect_id).single());return json(await checked(db.from('channels').insert({prospect_id:p.id,organization_id:p.organization_id,kind:body.kind,value:body.value,source_url:body.source_url,verified:body.verified===true}).select().single()),201);
 }
 if(resource==='outreach'&&request.method==='POST'){
 await requireActiveEntitlement(db,user.id);
 // Under the name of the screen: a message never greets « l'équipe » of a page title (src/domain/shown-name.ts).
 const [p]=await shownNow(withSystemVerifier([await checked(db.from('prospects').select('*,evidence(*)').eq('id',body.prospect_id).single())]),readRegisterFacts);
 // Owner rule (5 Dec. 2026, migration 063): no message for a company that refused prospecting — nothing generated, no cost.
 if(p.registry_opposition_at)return json({error:REGISTRY_OPPOSITION.error,code:REGISTRY_OPPOSITION.code},409);
 // Owner decision (5 Dec. 2026, PR D1): no SIREN, the opposition is not checked — nothing generated, no cost.
 if(!isIdentifiedCompany(p))return json({error:UNIDENTIFIED_COMPANY.error,code:UNIDENTIFIED_COMPANY.code},409);
 const project=await checked(db.from('projects').select('*,icps(*)').eq('id',p.project_id).single());
 // Locale only ever picks the fixed human-language template inside generateOutreach — never a new
 // input to scoring or evidence eligibility (both computed identically inside it regardless of locale).
 // Case-insensitive by design ("EN"/"En" from a non-standard caller must not silently fall back to
 // French) and safe against non-string input (String() never throws, even on an object/array/null).
 const draftLocale=String(body.locale).toLowerCase()==='en'?'en':'fr';
 // O2: the angle — pinned verified public content > strongest verified signal (the S7 "why now") > recent verified public
 // content > the verified evidence the factual template quotes > generic — chosen deterministically (src/outreach/angle.ts),
 // quoted verbatim right after the greeting. Signals, public content and the user's own style profile are best-effort:
 // unreadable means "none", and the factual template stays exactly as it was.
 let signals:Awaited<ReturnType<typeof verifiedSignalsOf>>=[];let intentProfile=null;
 try{signals=await verifiedSignalsOf(db,p.id);intentProfile=await intentProfileOf(db,p.project_id)}catch{signals=[]}
 const publicContent=await db.from('prospect_public_content').select(PUBLIC_CONTENT_COLUMNS).eq('prospect_id',p.id).eq('status','VERIFIED').limit(50).then(r=>r.error?[]:r.data??[],()=>[]);
 const styleRow=await db.from('outreach_style_profiles').select('*').eq('organization_id',p.organization_id).limit(1).then(r=>r.error?null:(r.data??[])[0]??null,()=>null);
 const styleProfileId:string|null=styleRow?.id??null;
 // PR B1 (owner decision, 5 Dec. 2026): a company identified in the register is told where its details come from — the
 // register, with the date of its latest BODACC notice when one of its signals is one (best effort: none → no date).
 const registrySource=typeof p.siren==='string'&&/^\d{9}$/.test(p.siren)?{bodacc_date:await db.from('signals').select('source_url,event_date,published_at').eq('prospect_id',p.id).neq('status','REJECTED').limit(200)
  .then(r=>latestBodaccDate(r.error?[]:r.data??[]),()=>null)}:null;
 const composed=composeRuleBased({name:p.name,offer:project.offer,criteria:projectCriteria(project.icps),evidence:p.evidence,signals,profile:intentProfile,publicContent,now:new Date(),locale:draftLocale,registrySource,style:styleOf(styleRow),optOut:true});
 // O1/O2 — AI only when the user asks for it (body.ai === true): one attempt = one "AI outreach" unit, reserved before the
 // provider call (reserve_ai_outreach, migration 028); its rule-based fallback is the same attempt. Nothing possible before
 // the reservation (AI not configured, BYOK broken, no unit) → the rule-based message, 0 unit. The model gets only the
 // angle, the verified excerpts the rule-based message relies on, the user's style profile and ≤ 5 of the user's own edits.
 let ai:AiGenerateResult|null=null;
 if(body.ai===true){
  const verifiedExcerpts=(p.evidence??[]).filter((e:{id:string;status:string})=>composed.evidence_ids.includes(e.id)&&e.status==='VERIFIED').map((e:{excerpt:string})=>e.excerpt);
  ai=await generateOutreachWithAi({composed,name:p.name,offer:project.offer,locale:draftLocale,style:styleOf(styleRow),sources:[...(composed.angle.excerpt?[composed.angle.excerpt]:[]),...verifiedExcerpts],userId:user.id},{
   // Kill switch (AI_OUTREACH_ENABLED, absent = off): off, nothing below runs — no BYOK read, no unit, no call.
   enabled:aiOutreachEnabled(process.env),
   userId:user.id,
   availability:async()=>{
    // Same provider, model and BYOK rule as the offer analysis: BYOK only on Anthropic; a broken BYOK key never falls
    // back to the platform key (no attempt instead).
    const provider=process.env.AI_PROVIDER;if((provider!=='anthropic'&&provider!=='openai')||!process.env.AI_MODEL)return {ok:false,reason:'AI_NOT_CONFIGURED'};
    if(provider==='anthropic'){const credential=await resolveProviderCredential(p.organization_id,'anthropic');if(credential.status==='INVALID')return {ok:false,reason:'BYOK_CREDENTIAL_INVALID'};if(credential.status==='VALID')return {ok:true,apiKeyOverride:credential.apiKey,billingSource:'BYOK'}}
    return process.env.AI_API_KEY?{ok:true,apiKeyOverride:null,billingSource:'PLATFORM'}:{ok:false,reason:'AI_NOT_CONFIGURED'};
   },
   reserve:()=>checked(db.rpc('reserve_ai_outreach',{p_prospect_id:p.id})),
   loadExampleRows:async()=>{
    const rows=await checked(db.from('outreach').select('id,prospect_id,created_by,generated_content,content,created_at').eq('organization_id',p.organization_id).eq('created_by',user.id).not('generated_content','is',null).order('created_at',{ascending:false}).limit(30));
    const ids=[...new Set((rows??[]).map((r:{prospect_id:string})=>r.prospect_id))];
    const names=ids.length?await checked(db.from('prospects').select('id,name').in('id',ids)):[];
    return (rows??[]).map((r:{prospect_id:string})=>({...r,prospect_name:(names??[]).find((n:{id:string})=>n.id===r.prospect_id)?.name??null}));
   },
   call:(req,apiKeyOverride)=>composeOutreachMessage(req,{apiKeyOverride}),
   meter:(usage,billingSource)=>recordApiUsage({organizationId:p.organization_id,projectId:p.project_id,userId:user.id,provider:usage.provider,operation:'outreach_generation',model:usage.model,inputTokens:usage.input_tokens,outputTokens:usage.output_tokens,billingSource}),
  });
 }
 // The manual draft always ends with the right-to-object line (audit R2): the rule-based text carries it, an AI text gets it here.
 // PR B1: an AI text of a company identified in the register gets the same source line as the rule-based one, before STOP.
 if(ai&&registrySource)ai={...ai,text:withRegistrySource(ai.text,registrySourceSentence(draftLocale,draftLocale==='fr'&&styleOf(styleRow).address_mode==='tu'?'tu':'vous',registrySource.bodacc_date))};
 const text=ai?withOptOut(ai.text,draftLocale,draftLocale==='fr'&&styleOf(styleRow).address_mode==='tu'?'tu':'vous'):composed.text;
 // At most one live DRAFT per prospect: a regeneration supersedes the previous one instead of
 // leaving an ambiguous pile of undecided drafts. Already-decided rows (APPROVED/USED/DISCARDED)
 // are historical record and are never touched here. The invariant itself is enforced by a partial
 // unique index (migration 007), not by this discard-then-insert sequence alone: two concurrent
 // generations can still both reach the insert below, but only one can ever succeed.
 await checked(db.from('outreach').update({status:'DISCARDED'}).eq('prospect_id',p.id).eq('organization_id',p.organization_id).eq('status','DRAFT'));
 // generated_content keeps the generated text for good (database: immutable); content is the copy a person edits.
 const {data:row,error:insertError}=await db.from('outreach').insert({organization_id:p.organization_id,prospect_id:p.id,generated_content:text,content:text,angle:composed.angle,public_content_ids:composed.public_content_ids,signal_ids:composed.signal_ids,evidence_ids:composed.evidence_ids,style_profile_id:styleProfileId,provider:ai?ai.provider:composed.provider}).select('id,status,created_at').single();
 // The attempt's audit: closed once with its outcome and the message it produced (none if the insert lost a race).
 if(ai?.usage_id)await db.rpc('finish_ai_outreach',{p_usage_id:ai.usage_id,p_outcome:ai.outcome,p_reason:ai.fallback_reason,p_outreach_id:row?.id??null}).then(()=>{},()=>{});
 if(insertError){
 // 23505 = unique_violation: a concurrent generation for the same prospect won the race and its
 // DRAFT is now the live one. This is expected under concurrency, never a raw DB exception — the
 // loser is told plainly to retry, and retrying immediately succeeds (it discards the winner's
 // DRAFT first, exactly like any other regeneration).
 if(insertError.code==='23505')return json({error:'Une autre génération est en cours pour ce prospect. Réessayez.'},409);
 if(isRegistryOpposition(insertError))return json({error:REGISTRY_OPPOSITION.error,code:REGISTRY_OPPOSITION.code},409);
 throw Error('DATABASE_REQUEST_FAILED');
 }
 if(ux)await recordUxEvent({admin:uxAdmin(),env:process.env,now:()=>new Date(),kind:'outreach_generated',ux,userId:user.id,row:{organization_id:p.organization_id,prospect_id:p.id},outreach:{id:row.id,angle_type:composed.angle?.type,provider:ai?ai.provider:composed.provider}});
 return json({...composed,text,provider:ai?ai.provider:composed.provider,ai:ai?{attempted:ai.attempted,outcome:ai.outcome,fallback_reason:ai.fallback_reason}:null,mode:draftLocale==='en'?'Factual template':'Modèle factuel',generated_at:new Date().toISOString(),id:row.id,status:row.status,created_at:row.created_at},201);
 }
 if(resource==='outreach'&&request.method==='GET'&&!id){
 // The prospect's live message (DRAFT or APPROVED), with both texts and the frozen angle — so it survives a reload.
 const pid=new URL(request.url).searchParams.get('prospect_id');if(!z.string().uuid().safeParse(pid).success)return json({error:'Identifiant invalide'},400);
 const rows=await checked(db.from('outreach').select('id,status,content,generated_content,angle,evidence_ids,signal_ids,public_content_ids,style_profile_id,provider,created_at,last_edited_at').eq('prospect_id',pid).in('status',['DRAFT','APPROVED']).order('created_at',{ascending:false}).limit(1));
 return json((rows??[])[0]??null);
 }
 if(resource==='outreach'&&request.method==='PATCH'&&id){
 // O1 workflow (src/outreach/workflow.ts, OUTREACH_TRANSITIONS): SAVE (no status) and APPROVED apply to a DRAFT only;
 // USED (Copy) to an APPROVED message only; DISCARDED to a DRAFT or APPROVED one. Only SAVE and APPROVED carry a text.
 // The generated original is never sent: the database keeps it immutable (migration 027). Never re-enters
 // DRAFT, and never touches the prospect's own business status: copying a message is not proof it was sent.
 const action=body.status===undefined?'SAVE':body.status;
 if(!isOutreachAction(action))return json({error:'Statut de brouillon invalide'},400);
 const patch:Record<string,unknown>=action==='SAVE'?{}:{status:action};
 if(body.content!==undefined){
 if(!carriesContent(action))return json({error:'Ce statut ne modifie pas le texte'},400);
 if(typeof body.content!=='string'||!body.content.trim()||body.content.length>4000)return json({error:'Contenu de brouillon invalide'},400);
 patch.content=body.content;
 }
 if(action==='SAVE'&&patch.content===undefined)return json({error:'Contenu de brouillon invalide'},400);
 // Owner decision (5 Dec. 2026, PR D1): a message of a company without a SIREN is never approved nor copied.
 if(action==='APPROVED'||action==='USED'){const target=await checked(db.from('outreach').select('prospect_id,prospects(siren)').eq('id',id).single());if(!isIdentifiedCompany(target?.prospects))return json({error:UNIDENTIFIED_COMPANY.error,code:UNIDENTIFIED_COMPANY.code},409)}
 // Owner request (25 Dec. 2026): the refusal of prospecting is checked again before a message is approved or copied.
 if(action==='APPROVED'||action==='USED'){const row=await checked(db.from('outreach').select('prospect_id').eq('id',id).single());if(!(await keepProspectable(db,[row],readRegisterFacts)).length)return json({error:REGISTRY_OPPOSITION.error,code:REGISTRY_OPPOSITION.code},409)}
 // A message not in an allowed status matches nothing (0 rows -> the same generic error as any not-found/wrong-tenant
 // case); USED/DISCARDED terminality and the APPROVED text lock are enforced again by the database (migrations 007, 027).
 // Migration 029: a cited public content or signal that is no longer VERIFIED blocks APPROVED and USED — answered plainly,
 // the message left exactly as it was (never regenerated, no source re-verified here). Any other failure stays generic.
 const {data:changed,error:updateError}=await db.from('outreach').update(patch).eq('id',id).in('status',allowedFrom(action)).select().single();
 if(updateError){if(isSourceNotVerified(updateError))return json({error:SOURCE_NOT_VERIFIED.error,code:SOURCE_NOT_VERIFIED.code},409);if(isRegistryOpposition(updateError))return json({error:REGISTRY_OPPOSITION.error,code:REGISTRY_OPPOSITION.code},409);throw Error('DATABASE_REQUEST_FAILED')}
 // Signal Engine S8: a message marked used freezes why the prospect was contacted (best-effort).
 if(action==='USED'&&changed?.prospect_id)await recordContactSnapshot(db,changed.prospect_id,changed.id,'outreach_used');
 if(ux&&UX_KIND_BY_ACTION[action]&&changed)await recordUxEvent({admin:uxAdmin(),env:process.env,now:()=>new Date(),kind:UX_KIND_BY_ACTION[action],ux,userId:user.id,row:{organization_id:changed.organization_id,prospect_id:changed.prospect_id},outreach:{id:changed.id,angle_type:changed.angle?.type,provider:changed.provider}});
 return json(changed);
 }
 if(resource==='events'&&request.method==='GET'){const pid=new URL(request.url).searchParams.get('prospect_id');return json(await checked(db.from('events').select('*').eq('prospect_id',pid??'').not('kind','like','ux.%').order('created_at',{ascending:false}).limit(100)))}
 if(resource==='zf-events'&&request.method==='POST'){
 // ZF1 measurement (src/server/ux-events.ts handleZfEvent): closed numeric payload, organization from a project the user
 // can read (RLS), outcome logged. Always 202.
 await handleZfEvent(body,db,user,{admin:uxAdmin,env:process.env,enabled:zeroFrictionTodayGate(process.env),log:line=>console.info(JSON.stringify(line))});
 return json({accepted:true},202);
 }
 if(resource==='product-events'&&request.method==='POST'){
 // Product measurement (src/server/product-events.ts): anonymous, production included, independent of the A/B. Always 202.
 await handleProductEvent(body,db,{admin:uxAdmin,now:()=>new Date(),log:line=>console.info(JSON.stringify(line))});
 return json({accepted:true},202);
 }
 if(resource==='ux-events'&&request.method==='POST'){
 // UX A/B: the only event a browser may ask for is a view, of a prospect the user can read (RLS decides). The organization
 // comes from that row, the user from the session; nothing else from the body is used. Always answered 202: analytics never
 // fails the page, and the answer says nothing about a prospect the user cannot see.
 const b=z.object({kind:z.literal('prospect_detail_viewed'),prospect_id:z.string().uuid()}).strict().parse(body);
 const {data:seen}=await db.from('prospects').select('id,organization_id').eq('id',b.prospect_id).maybeSingle();
 if(seen&&ux)await recordUxEvent({admin:uxAdmin(),env:process.env,now:()=>new Date(),kind:b.kind,ux,userId:user.id,row:{organization_id:seen.organization_id,prospect_id:seen.id}});
 return json({accepted:true},202);
 }
 if(resource==='analyze-company'&&request.method==='POST'){
 await requireActiveEntitlement(db,user.id);
 if(typeof body.text!=='string'||body.text.length<30||body.text.length>10000||!safeLink(String(body.source_url??'')))return json({error:'URL source et texte public de 30 à 10 000 caractères requis'},400);
 // analyzeCompanyGuarded rejects a malformed project_id before either the quota RPC or the paid
 // provider ever run, then consumes the quota BEFORE calling the provider, never after — fail-closed
 // by construction at every step (invalid id, quota exceeded, not a member, or the check itself
 // failing all stop here, before any cost is incurred). organizationId is resolved INSIDE the
 // callProvider closure (so it only ever runs after the id is validated and the quota consumed) and
 // captured here only to address the cost-ledger write below — never used to decide access.
 let organizationId:string|undefined;
 // Commercial plan (migration 016): the reservation also counts one AI offer analysis against the plan,
 // still BEFORE the provider. The same text for the same project, already analysed by this user in the last
 // 24 hours, comes back from the stored result — no unit, no AI call; a duplicate still running (double
 // click, retry) is refused instead of paying twice. A unit is given back only when the AI was never called.
 const textHash=createHash('sha256').update(body.text).digest('hex');
 let cached:Record<string,unknown>|null=null;let providerCalled=false;
 const {usage,credential_source,...analysis}=await analyzeCompanyGuarded(
  body.project_id,
  async(projectId)=>{const reservation=await checkedRpc(db.rpc('reserve_offer_analysis',{p_project_id:projectId,p_text_hash:textHash}));cached=reservation?.cached??null},
  async()=>{
   if(cached)return {...cached,usage:{provider:'',model:'',input_tokens:0,output_tokens:0},credential_source:null} as unknown as Awaited<ReturnType<typeof analyzeOffer>>;
   try{
   const project=await checked(db.from('projects').select('organization_id').eq('id',body.project_id).single());
   organizationId=project.organization_id;
   // BYOK never changes which provider/model is called — only which key pays — and only ever
   // activates when the platform is already configured for Anthropic (see src/server/ai.ts). NONE
   // (no BYOK credential saved) legitimately falls back to the platform key. INVALID (a credential
   // exists but cannot be decrypted/used — corrupted ciphertext, wrong BYOK_MASTER_KEY, etc.) is NEVER
   // treated the same as NONE: falling back to the platform key there would silently bill the
   // platform's own key for an organization whose BYOK setup is broken. Fail closed instead — no
   // provider call, no quota refund (same as any other provider-side failure).
   const meter={organizationId:project.organization_id,projectId:body.project_id,userId:user.id};
   if(process.env.AI_PROVIDER==='anthropic'){
    const credential=await resolveProviderCredential(project.organization_id,'anthropic');
    if(credential.status==='INVALID')throw Error('BYOK_CREDENTIAL_INVALID');
    providerCalled=true;
    return await callProviderMeteringFailure(()=>analyzeOffer(body.text,{apiKeyOverride:credential.status==='VALID'?credential.apiKey:null}),meter);
   }
   providerCalled=true;
   return await callProviderMeteringFailure(()=>analyzeOffer(body.text),meter);
   }catch(error){
    // The reservation is closed so an identical retry can run. Its plan unit goes back only when no AI call
    // happened (project read, invalid BYOK key, provider not configured); a provider call keeps it spent.
    await Promise.resolve(db.rpc('abandon_offer_analysis',{p_project_id:body.project_id,p_text_hash:textHash})).catch(()=>{});
    if(!providerCalled||(error instanceof Error&&error.message==='AI_NOT_CONFIGURED')){try{await releaseCommercialUse(createAdminClient(),user.id,'ai_offer')}catch{/* best-effort */}}
    throw error;
   }
  },
 );
 // Best-effort cost-ledger write for the real LLM call that just happened — never allowed to turn an
 // already-successful (and already billed) analysis into a failed response for the user.
 if(usage.input_tokens||usage.output_tokens){try{
 await recordApiUsage({organizationId:organizationId!,projectId:body.project_id,userId:user.id,provider:usage.provider as 'anthropic'|'openai',operation:'offer_analysis',model:usage.model,inputTokens:usage.input_tokens,outputTokens:usage.output_tokens,billingSource:credential_source});
 }catch{/* Cost-ledger visibility is best-effort; the analysis itself already succeeded. */}}
 // Kept so an identical request (double click, retry, reload) reads it back instead of paying again.
 if(!cached)await Promise.resolve(db.rpc('complete_offer_analysis',{p_project_id:body.project_id,p_text_hash:textHash,p_result:analysis})).catch(()=>{});
 return json(analysis);
 }
 if(resource==='provider-credentials'){
 // BYOK storage/management surface, shared by all providers. Anthropic credentials saved here are
 // actually routed through analyzeOffer (see the analyze-company block above and docs/COST_METERING.md)
 // — Brave/OpenAI credentials remain stored but not yet wired into a provider call. Every mutation goes
 // through a SECURITY DEFINER RPC that itself requires the caller to be an OWNER of the target
 // organization — never trusted from the request beyond that check. The plaintext API key is encrypted
 // here, in this request's memory, before save_provider_credential ever sees it; it is never read back
 // (list/GET only ever returns provider/key_last4/created_at/updated_at).
 const organizationId=z.string().uuid().parse(id);
 if(request.method==='GET')return json(await listProviderCredentials(db,organizationId));
 if(request.method==='POST'){
 const b=parseProviderCredentialSave(body);
 return json(await saveProviderCredential(db,organizationId,b.provider,b.api_key),201);
 }
 if(request.method==='DELETE'){
 const b=z.object({provider:z.enum(['brave','anthropic','openai'])}).strict().parse(body);
 await deleteProviderCredential(db,organizationId,b.provider);return json({deleted:true});
 }
 }
 if(resource==='billing'&&request.method==='POST'&&(id==='checkout'||id==='portal')){
 // Stripe Checkout / Customer Portal (src/server/billing/checkout.ts). The user is the authenticated session
 // user; the browser only names an offer (BETA or PRO) — price, amount, currency and customer are server-side.
 const deps=billingDeps();
 const result=id==='checkout'
  ?await startCheckout({userId:user.id,email:user.email??null,body,origin:appOrigin(request)},{...deps,companyKnown:async payer=>{const {data}=await db.from('watch_subscriptions').select('id').eq('owner_user_id',payer).in('status',['ACTIVE','PAST_DUE']).limit(1);return !!data?.length}})
  :await openPortal({userId:user.id,body,origin:appOrigin(request)},deps);
 return json(result.body,result.status);
 }
 if(resource==='account'){
 if(request.method==='GET'&&!id){
 // V0's own single-org-per-user assumption (same one createProject already makes): role/organization
 // are read from this user's own membership row(s), never from anything the client asserts.
 // Owner request (28 Dec. 2026): five independent readings, asked at the same time instead of one after the other.
 const own=(async()=>{const memberships=await checked(db.from('memberships').select('organization_id,role'));
 // A team membership (role 'member', migration 022) is the account's workspace; otherwise its own organization.
 const membership=memberships.find((m:any)=>m.role==='member')??memberships[0]??null;
 return {membership,organization:membership?await checked(db.from('organizations').select('name').eq('id',membership.organization_id).single()):null}})();
 const [{membership,organization},entitlement,usageAnswer,billingAnswer,dedicated]=await Promise.all([own,
  // The effective access (023): a team member sees and uses its owner's team plan.
  effectiveEntitlement(db,user.id).then(r=>{if(r.error)throw Error('DATABASE_REQUEST_FAILED');return r.data}),
  // Commercial counters (migration 016). Best-effort and read-only: until that migration is applied the
  // function does not exist and the account answer simply carries usage:null, exactly as before.
  db.rpc('get_commercial_usage'),
  // Subscription summary (migration 017, own row only, no Stripe identifier) and which offers can be bought
  // on this deployment (booleans: no configuration value ever reaches the browser). Best-effort like usage.
  db.rpc('get_billing_status'),dedicatedTrackingFor(db)]);
 return json({
  email:user.email??null,
  organization:organization?{name:organization.name}:null,
  organization_id:membership?.organization_id??null,
  role:membership?.role??null,
  entitlement:entitlement?{plan:entitlement.plan,status:entitlement.status,expires_at:entitlement.expires_at,active:entitlement.status==='ACTIVE'&&new Date(entitlement.expires_at).getTime()>Date.now()}:null,
  usage:usageAnswer.error?null:withAiOutreachUsage(usageAnswer.data??null,aiOutreachEnabled(process.env)),
  // AI outreach kill switch: only a boolean, never the variable itself. Off = the browser offers no AI outreach.
  ai_outreach_enabled:aiOutreachEnabled(process.env),
  next_best_action_enabled:nextBestActionEnabled(process.env),
  // ZF org canary: the organization of the account's own membership (resolved above), never one the client sends.
  zero_friction_today_enabled:zeroFrictionTodayEnabledFor(process.env,membership?.organization_id??null),
  // Veille dédiée (migration 043): the flag, and whether this account has a contract to follow (RLS: its own) — the
  // administrator's dashboard is shown from the INTERNAL entitlement above.
  dedicated_tracking:dedicated,
  billing:billingAnswer.error?null:billingAnswer.data??null,
  billing_offers:checkoutAvailability(billingConfig()),
 });
 }
 if(id==='export'&&request.method==='POST'){
 const zip=await buildAccountExportZip(db,user);
 try{await db.rpc('log_account_export')}catch{/* best-effort audit only — never blocks the export itself */}
 return new Response(zip as BodyInit,{headers:{'content-type':'application/zip','content-disposition':`attachment; filename="prospectos-export-${new Date().toISOString().slice(0,10)}.zip"`,'Cache-Control':'no-store'}});
 }
 // ProspectOS Pro team (migration 022). Every rule is the database's (owner, active team plan, 5 seats, confirmed
 // matching e-mail, single use, 7 days); these routes run as the user and only map refusals to stable codes.
 if(id==='team'){
 const op=path[2]??'';
 const refused=(rpcError:unknown)=>{const t=teamError(rpcError);if(t)return json({error:t.error,code:t.code},t.status);if(/Invalid email/.test(String((rpcError as {message?:unknown})?.message)))return json({error:'Adresse e-mail invalide'},400);throw Error('DATABASE_REQUEST_FAILED')};
 if(request.method==='GET'&&!op){const {data,error:rpcError}=await db.rpc('list_team');if(rpcError)return refused(rpcError);let invitations=null;if(data?.is_owner){const r=await db.rpc('list_team_invitations');if(!r.error)invitations=r.data}return json({team:data??null,invitations})}
 if(request.method==='POST'&&op==='invite'){const token=newInviteToken();const {data,error:rpcError}=await db.rpc('create_team_invitation',{p_email:String(body.email??'').slice(0,254),p_token_hash:inviteTokenHash(token)});if(rpcError)return refused(rpcError);return json({invitation:data,link:inviteLink(request,token)},201)}
 if(request.method==='POST'&&op==='accept'){if(!isInviteToken(body.token))return json({error:TEAM_ERRORS.invitation_invalid[1],code:TEAM_ERRORS.invitation_invalid[0]},400);const {data,error:rpcError}=await db.rpc('accept_team_invitation',{p_token_hash:inviteTokenHash(body.token)});if(rpcError)return refused(rpcError);return json(data)}
 if(request.method==='POST'&&op==='revoke'){if(!z.string().uuid().safeParse(body.id).success)return json({error:'Invitation requise'},400);const {data,error:rpcError}=await db.rpc('revoke_team_invitation',{p_id:body.id});if(rpcError)return refused(rpcError);return json({revoked:data===true})}
 if(request.method==='POST'&&op==='remove'){if(!z.string().uuid().safeParse(body.user_id).success)return json({error:'Membre requis'},400);const {error:rpcError}=await db.rpc('remove_team_member',{p_user_id:body.user_id});if(rpcError)return refused(rpcError);return json({removed:true})}
 if(request.method==='POST'&&op==='leave'){const {error:rpcError}=await db.rpc('leave_team');if(rpcError)return refused(rpcError);return json({left:true})}
 }
 if(id==='activate-trial'&&request.method==='POST'){
 // Never takes a target from the client: activate_trial() derives auth.uid() itself. Idempotent by
 // construction (see migration 012) — safe to call on every login, never re-extends an existing row.
 const {data,error:rpcError}=await db.rpc('activate_trial');
 if(rpcError){
  if(rpcError.message?.includes('BETA_CAPACITY_REACHED'))return json({error:'Les places d’essai gratuit sont momentanément complètes. Choisissez une offre pour continuer, ou écrivez-nous à contact@prospectos.fr.',code:'BETA_CAPACITY_REACHED'},409);
  throw Error('DATABASE_REQUEST_FAILED');
 }
 // Owner request (28 Dec. 2026): a trial that began on a department page, counted without the account (src/server/public-events.ts).
 await countTrialStarted(request.headers.get('referer'),data?.expires_at,{admin:uxAdmin,now:()=>new Date(),log:line=>console.info(JSON.stringify(line))});
 return json(data,201);
 }
 if(id==='delete'&&request.method==='POST'){
 // A typed confirmation is required at the API layer too — this is never enforced by the UI alone.
 if(body.confirm!=='SUPPRIMER')return json({error:'Confirmation requise'},400);
 const {error:rpcError}=await db.rpc('delete_own_account');
 if(rpcError){
  // The watch has its own words (owner decision, 23 Dec. 2026). RLS: the caller's organization; the payer's own watch only.
  if(rpcError.message?.includes('active_subscription_blocked')){
   const w=await db.from('watch_subscriptions').select('id').eq('owner_user_id',user.id).not('stripe_subscription_id','is',null).in('status',['PENDING','ACTIVE','PAST_DUE']).eq('cancel_at_period_end',false).limit(1);
   if(w.data?.length)return json({error:'Votre veille se renouvelle encore. Résiliez-la depuis « Gérer mon abonnement », puis supprimez votre compte.',code:'ACTIVE_WATCH_BLOCKED'},409);
  }
  if(rpcError.message?.includes('active_subscription_blocked'))return json({error:'Votre abonnement est toujours actif. Résiliez-le depuis « Gérer mon abonnement » avant de supprimer votre compte.',code:'ACTIVE_SUBSCRIPTION_BLOCKED'},409);
  if(rpcError.message?.includes('last_owner_blocked'))return json({error:'Vous êtes le dernier propriétaire d’une organisation encore active (membres ou données). Transférez la propriété ou supprimez l’organisation avant de supprimer votre compte.',code:'LAST_OWNER_BLOCKED'},409);
  throw Error('DATABASE_REQUEST_FAILED');
 }
 // Memberships are already gone at this point — the account is already unusable inside the app.
 // A failure here is reported plainly rather than silently claimed as a full success.
 // Web push (migration 057): the account's devices stop receiving notifications (best effort: no notification is queued
 // for an account without membership anyway).
 try{await createAdminClient().rpc('drop_user_push_subscriptions',{p_user:user.id})}catch{}
 try{await anonymizeAuthUser(user.id)}catch{return json({error:'Vos accès ont été retirés, mais la fermeture définitive du compte a échoué. Contactez le support.'},500)}
 return json({deleted:true});
 }
 }
 if(resource==='admin'&&id==='beta-analytics'&&request.method==='GET'){
 // Never a new admin role/table: beta_analytics() itself checks the caller's OWN
 // account_entitlements.plan='INTERNAL'/status='ACTIVE' before reading anything cross-user (migration
 // 013) and raises 'Admin access required' otherwise — mapped here to a clean 403, never a raw 500.
 const {data,error:rpcError}=await db.rpc('beta_analytics');
 if(rpcError){
  if(rpcError.message?.includes('Admin access required'))return json({error:'Accès administrateur requis.',code:'ADMIN_ACCESS_REQUIRED'},403);
  throw Error('DATABASE_REQUEST_FAILED');
 }
 return json(data);
 }
 if(resource==='export'&&request.method==='GET'){
 const pid=new URL(request.url).searchParams.get('project_id');const project=await checked(db.from('projects').select('*,icps(*)').eq('id',pid??'').single());const rows=(await readAllPages((from,to)=>db.from('prospects').select('*,evidence(*)').eq('project_id',project.id).order('created_at').order('id').range(from,to))).rows.map((p:any)=>withSystemVerifier([p])[0]);
 // Owner request (25 Dec. 2026): a company that refused prospecting is never exported, checked again now.
 const listed=(await shownNow(rows as any[],readRegisterFacts)).filter((p:any)=>!isRefused(p));
 return new Response(csv([['Nom','Ville','Statut','Score','Couverture','URL','À savoir'],...listed.map((p:any)=>{const s=scoreProspect(projectCriteria(project.icps),p.evidence);return [p.name,p.city,p.status,s.score,s.coverage,p.website,hasSiren(p)?'':TO_IDENTIFY.fr]})]),{headers:{'content-type':'text/csv; charset=utf-8','content-disposition':'attachment; filename="prospectos.csv"','Cache-Control':'no-store'}});
 }
 return json({error:'Route ou action non disponible'},404);
 }catch(error){const refusal=error instanceof Error?COMMERCIAL_REFUSALS[error.message]:undefined;if(refusal)return json({error:refusal[0],code:(error as Error).message},refusal[1]);if(error instanceof Error&&(error.message==='STRIPE_REQUEST_FAILED'||error.message==='INVALID_STRIPE_ID'))return json({error:'Le service de paiement est momentanément indisponible. Réessayez.',code:'BILLING_PROVIDER_ERROR'},502);const code=error instanceof Error?error.message:'';const status=code==='UNAUTHORIZED'?401:code==='CONFIGURATION_REQUIRED'||code==='AI_NOT_CONFIGURED'||code==='BYOK_CREDENTIAL_INVALID'?503:code==='QUOTA_EXCEEDED'?429:code==='BETA_ACCESS_EXPIRED'?402:code==='ENTITLEMENT_REQUIRED'?403:400;return json({error:code==='UNAUTHORIZED'?'Connexion requise':code==='CONFIGURATION_REQUIRED'?'Supabase reste à connecter':code==='AI_NOT_CONFIGURED'?'Fournisseur IA et modèle non configurés':code==='BYOK_CREDENTIAL_INVALID'?'Clé Anthropic personnalisée invalide ou illisible. Remplacez-la dans Compte.':code==='AI_UNAVAILABLE'?"Le fournisseur IA n'a pas pu traiter la demande.":code==='AI_TRUNCATED_RESULT'?"La réponse IA a été interrompue avant d'être complète.":code==='AI_INVALID_RESULT'?"La réponse du fournisseur IA n'a pas pu être exploitée.":code==='QUOTA_EXCEEDED'?'Quota horaire de votre organisation atteint.':code==='BETA_ACCESS_EXPIRED'?'Votre accès a expiré : vos données restent consultables. Choisissez une offre pour continuer.':code==='ENTITLEMENT_REQUIRED'?'Un accès actif est nécessaire : choisissez une offre pour continuer.':code==='INVALID_PROJECT_ID'?'Identifiant de projet invalide':code==='INVALID_CREDENTIAL_FORMAT'?'Clé refusée : uniquement des caractères ASCII visibles, sans espace ni caractère invisible. Recopiez-la depuis la console du fournisseur.':'Opération impossible. Vérifiez les données et vos droits.',code:code==='BETA_ACCESS_EXPIRED'?'BETA_ACCESS_EXPIRED':code==='BYOK_CREDENTIAL_INVALID'?'BYOK_CREDENTIAL_INVALID':code==='ENTITLEMENT_REQUIRED'?'ENTITLEMENT_REQUIRED':code==='INVALID_CREDENTIAL_FORMAT'?'INVALID_CREDENTIAL_FORMAT':undefined},status)}
}
// Next.js answers a method this file does not export with an empty 405, before the handler (and its session check) runs:
// export every method the handler or a module it delegates to answers (tests/route-method-exports.test.ts).
export {handler as GET,handler as POST,handler as PATCH,handler as PUT,handler as DELETE};
