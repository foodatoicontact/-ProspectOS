// C1 — the entry of a new client (owner decisions of 6 Dec. 2026). Signed-in users only (the router authenticates); the
// watch profile itself is protected by the database (migration 072: members of the project's organization only).
//   POST onboarding/site        {website}           the client's site → identity (or 2–3 candidates) + proposal(s)
//   POST onboarding/candidate   {siren,website?}    the candidate the person clicked → identity + proposal(s)
//   POST onboarding/phrase      {text,clients?}     « Que vendez-vous ? » in a few words, and the customers → proposal(s)
//   GET  onboarding/trades                          secours n°2: the trades and their targets, for the three questions
//   POST projects/<id>/watch-preview {…}            counts of contactable companies per event (30 days), counts only
//   GET  projects/<id>/watch-profile                the saved profile
//   PUT  projects/<id>/watch-profile {…}            the confirmed profile (« C'est bon »)
import {trialAutofillEnabled} from '../trial/model.ts';
import {z} from 'zod';
import type {SupabaseClient} from '@supabase/supabase-js';
import {TABLE,TABLE_VERSION,EVENT_KEYS,EVENT_LABEL,tradeOrOther,OTHER_TRADE,type Trade} from './target-table.ts';
import {eventShown} from './event-sources.ts';
import {previewNaf,storedTargets} from './preview-naf.ts';
import {fold} from './trade.ts';
import {recognise,splitCustomers,typed,type Passage,type Reading} from './recognise.ts';
import {proposalSentence,defaultProposal,zoneLabel,type Zone} from './proposal.ts';
import {identifyClient,identityBySiren,registerSilent,siteFacts,type ClientIdentity,type IdentifyDeps} from './identify.ts';
import {communesWithin,ZONE_RADIUS_KM,type Commune} from './zone.ts';
import {placeNamed} from '../geo/gazetteer.ts';
import {phraseDepartment} from './phrase-place.ts';
import {ZONE_DEPARTMENTS_MAX} from './zone-words.ts';
import {DEFAULT_CRITERIA} from '../domain/core.ts';
import {PROFILE_CRITERIA} from '../autoverify/rules.ts';
import {CORPS_KEYS,type CorpsKey} from '../tenders/table.ts';
import {preselectCorps,corpsOptions} from '../tenders/corps-naf.ts';

type Json=(value:unknown,status?:number)=>Response;
type Preview={days:number;total?:number;events:Record<string,{contactable:number;opposed_hidden:number;domiciliation?:number}>};
// The events the empty « Aujourd'hui » counts: head-office transfers and takeovers (creations are not counted). Owner decision
// (22 Dec. 2026): a merger is never counted nor shown.
export const HOME_EVENTS=['TRANSFERT','REPRISE'];
class Refusal extends Error{response:Response;constructor(r:Response){super('refused');this.response=r}}
export type OnboardingDeps=IdentifyDeps&{mayRead?:(website:string)=>Promise<boolean>;answerMs?:number;communes:(departments:string[])=>Promise<Commune[]>;arrondissements?:()=>Promise<Commune[]>;
 // Anonymous product measurement (src/server/product-events.ts): « cible_confirmee » once the profile is saved. Best effort.
 event?:(kind:'cible_confirmee',projectId:string)=>Promise<unknown>;
 // Migration 094 (owner, 20 Dec. 2026): once the trial is filled, its companies are verified in the background (after the
 // response, src/trial/verify.ts). Scheduled by the route; never awaited here, never breaks the save.
 verifyTrialFill?:(projectId:string)=>void};
const uuid=z.string().uuid();
const Site=z.object({website:z.string().trim().min(4).max(300)}).strict();
const Candidate=z.object({siren:z.string().regex(/^\d{9}$/),website:z.string().trim().min(4).max(300).optional()}).strict();
const Phrase=z.object({text:z.string().trim().min(2).max(400),clients:z.string().trim().max(200).optional()}).strict();
const Dep=z.string().trim().toUpperCase().regex(/^(\d{2,3}|2[AB])$/);
const Commune_=z.string().regex(/^(\d{2,3}|2[AB])\|[a-z0-9 ]{1,120}$/);
const Choice=z.object({trade_key:z.string().regex(/^[a-z0-9-]{1,40}$/),targets:z.array(z.string().regex(/^[a-z-]{1,30}$/)).min(1).max(30),
 departments:z.array(Dep).max(ZONE_DEPARTMENTS_MAX),communes:z.array(Commune_).max(3000),postal_codes:z.array(z.string().regex(/^\d{5}$/)).max(60).default([]),events:z.array(z.enum(EVENT_KEYS)).min(1).max(6)}).strict();
const Profile=Choice.extend({source:z.enum(['SITE','NAME','PHRASE','QUESTIONS']),client_siren:z.string().regex(/^\d{9}$/).nullable(),
 radius_km:z.number().int().min(0).max(100),centre_label:z.string().trim().max(80).nullable(),
 // BOAMP (owner decision, 12 Dec. 2026): the trades of the building a BTP client ticked for the public tenders.
 boamp_corps:z.array(z.enum(CORPS_KEYS as [CorpsKey,...CorpsKey[]])).max(16).optional()}).strict();

// The NAF prefixes of the chosen targets (internal, never shown).
export function targetsOf(trade:Trade,keys:string[]){const s=new Set(keys);return trade.targets.filter(t=>s.has(t.key))}

// « ANNET-SUR-MARNE » → « Annet-sur-Marne » (the register writes communes in capitals).
const SMALL=new Set(['sur','sous','le','la','les','en','de','du','des','aux','au','lès','lez','et','d','l']);
export const cityName=(s:string)=>s.toLowerCase().split(/([\s'’-]+)/).map((w,i)=>i>0&&SMALL.has(w)?w:w.charAt(0).toUpperCase()+w.slice(1)).join('');
export async function zoneFor(client:ClientIdentity|null,departments:string[],deps:Pick<OnboardingDeps,'communes'|'arrondissements'>):Promise<Zone>{
 const deps_=[...new Set([...(client?.department?[client.department]:[]),...departments])];
 const centres=(client?.establishments??[]).filter(e=>e.lat!=null&&e.lon!=null).map(e=>({lat:e.lat!,lon:e.lon!}));
 if(!centres.length)return {departments:deps_,radius_km:0,centre_label:null,communes:[],postal_codes:[]};
 // The communes of the client's departments and of those touching the radius (a 30 km ring can cross a border); Paris, Lyon and
 // Marseille by arrondissement (C1-bis).
 let ring={communes:[] as string[],postal_codes:[] as string[]};
 try{ring=communesWithin(await deps.communes(deps_),centres,ZONE_RADIUS_KM,deps.arrondissements?await deps.arrondissements():[])}catch{/* geo service down: department only */}
 const any=ring.communes.length+ring.postal_codes.length>0;
 return {departments:deps_,radius_km:any?ZONE_RADIUS_KM:0,centre_label:any&&client?.city?cityName(client.city):null,...ring};
}
// What the confirmation screen shows for one trade.
export function proposalFor(trade:Trade,client:ClientIdentity|null,zone:Zone){
 const p=defaultProposal(trade);
 return {trade_key:trade.key,label:trade.label,status:trade.status,table_version:TABLE_VERSION,
  sentence:proposalSentence({trade,city:zone.centre_label??(client?.city?cityName(client.city):null),targets:p.targets,zone,events:p.events}),
  targets:trade.targets.map(t=>({key:t.key,label:t.label,priority:t.priority,by_default:t.byDefault})),
  events:trade.events.map(e=>({key:e.key,label:EVENT_LABEL[e.key],why:e.why})),
  zone:{...zone,label:zoneLabel(zone)}};
}
// Owner decisions (23 Dec. 2026): what the screen says of the trade. RECOGNISED → the person confirms it; CLOSE → up to three
// proposals and « Aucun des trois »; UNKNOWN → asked. With the exact words of the site and the customers it names.
const readingOf=(r:Reading)=>({kind:r.kind,passage:r.passage,customers:r.customers});
const decisionOf=(r:Reading)=>r.kind==='RECOGNISED'?'AGREED':r.kind==='UNKNOWN'?'UNKNOWN':r.trades.length>1?'CHOOSE':'CONFIRM';
const FREE_ZONE:Zone={departments:[],radius_km:0,centre_label:null,communes:[],postal_codes:[]};
// The customers named (« aux restaurants et hôtels ») tick the targets of the trade that carry those words.
export const targetsNamed=(trade:Trade,customers:string|null|undefined):string[]=>{const who=` ${fold(customers??'')} `;
 return who.trim()?trade.targets.filter(t=>t.words.some(w=>who.includes(' '+w+' '))).map(t=>t.key):[]};
const withNamed=<P extends {targets:{key:string;by_default:boolean}[]}>(p:P,named:string[]):P=>named.length?{...p,targets:p.targets.map(x=>({...x,by_default:named.includes(x.key)}))}:p;
// BOAMP (owner decision, 12 Dec. 2026): for a BTP client, the trades of the building pre-selected from its activity code and
// its site (src/tenders/corps-naf.ts), shown on the confirmation screen and editable. Nothing deduced → nothing ticked.
export function withBoamp<P extends {trade_key:string}>(p:P,naf:string|null|undefined,words:string){
 if(p.trade_key!=='btp-second-oeuvre')return p;
 const {preselected,from}=preselectCorps(naf,words);
 return {...p,boamp:{options:corpsOptions(),preselected,from}};
}
async function answer(client:ClientIdentity|null,words:string,said:Passage[],deps:OnboardingDeps,extra:Record<string,unknown>={}){
 const reading=recognise(client?.naf??null,said);
 const zone=client?await zoneFor(client,[],deps):FREE_ZONE;
 return {...extra,client:client&&{siren:client.siren,name:client.name,city:client.city,department:client.department,source_url:client.source_url,excerpt:client.excerpt},
  trade:{decision:decisionOf(reading)},reading:readingOf(reading),zone:{...zone,label:zoneLabel(zone)},
  proposals:reading.trades.map(t=>withBoamp(proposalFor(t,client,zone),client?.naf,words))};
}
// Secours n°1: « Je vends [quoi] à [qui] dans [où] » — the same dictionary; the targets named, the department named.
export function readPhrase(text:string){
 const f=fold(text);
 const [, , who='', where='']=/^(?:je\s+)?(?:vends|propose|fais|suis)?\s*(.*?)(?:\s+(?:a|aux|pour)\s+(?:des\s+|les\s+)?(.*?))?(?:\s+(?:dans|en|sur|a)\s+(?:le\s+|la\s+|les\s+)?([a-z0-9 ]+))?$/.exec(f)??[];
 // Only what the person SELLS counts, never the customers it names (src/onboarding/recognise.ts); the business next door is
 // never proposed (src/onboarding/neighbours.ts).
 const reading=recognise(null,typed(text)),trades=reading.trades;
 const place=where?placeNamed(where):null;
 const dep=place?.admin_area_level_2?.replace(/^FR-/,'')??(/^\d{2}$/.test(where.trim())?where.trim():null);
 const named=(trade:Trade)=>who?trade.targets.filter(t=>t.words.some(w=>(' '+who+' ').includes(' '+w+' '))).map(t=>t.key):[];
 return {trades,reading,department:dep&&/^(\d{2,3}|2[AB])$/.test(dep)?dep:null,named};
}

// Owner decision (27 Dec. 2026): ten seconds at most for the whole answer. What it asks of others (the counter of sites, the
// site, the register, the communes) has only its share of them; what comes too late is missing, what was read stays, and the
// person goes on with the free field.
export const ANSWER_MS=10_000;
const SHARE=Object.freeze({site:.8,register:.93,communes:.98}),COUNTER=.2;// the counter: two seconds from the moment it is asked
function timed(deps:OnboardingDeps):OnboardingDeps{
 const total=deps.answerMs??ANSWER_MS,start=performance.now();
 const by=async<T>(share:number,ask:(ms:number)=>Promise<T>,most=1):Promise<T>=>{
  const ms=Math.floor(Math.min(start+total*share-performance.now(),total*most));if(ms<=0)throw Error('TOO_LATE');
  let timer:ReturnType<typeof setTimeout>;const work=ask(ms);work.catch(()=>{});
  return Promise.race([work,new Promise<never>((_,no)=>{timer=setTimeout(()=>no(Error('TOO_LATE')),ms)})]).finally(()=>clearTimeout(timer));
 };
 return {...deps,readPages:w=>by(SHARE.site,ms=>deps.readPages(w,ms)),
  fetch:((input,init)=>by(SHARE.register,ms=>deps.fetch(input,{...init,signal:AbortSignal.timeout(ms)}))) as typeof fetch,
  communes:d=>by(SHARE.communes,()=>deps.communes(d)),
  ...(deps.mayRead?{mayRead:(w:string)=>by(SHARE.communes,()=>deps.mayRead!(w),COUNTER)}:{}),
  ...(deps.arrondissements?{arrondissements:()=>by(SHARE.communes,()=>deps.arrondissements!())}:{})};
}

export async function handleOnboarding(request:Request,path:string[],db:SupabaseClient,json:Json,deps:OnboardingDeps):Promise<Response|null>{
 const [a,b,c]=path;
 const isOnboarding=a==='onboarding',isProject=a==='projects'&&(c==='watch-preview'||c==='watch-profile'||c==='home-preview');
 if(!isOnboarding&&!isProject)return null;
 let body:unknown={};
 if(request.method==='POST'||request.method==='PUT'){const raw=await request.text();if(raw.length>200_000)return json({error:'Corps trop volumineux'},413);try{body=JSON.parse(raw||'{}')}catch{return json({error:'JSON invalide'},400)}}
 if(isOnboarding){
  if(b==='trades'&&request.method==='GET'){
   const shown=(t:Trade)=>({trade_key:t.key,label:t.label,status:t.status,
    targets:t.targets.map(x=>({key:x.key,label:x.label,priority:x.priority,by_default:x.byDefault})),events:t.events.map(e=>({key:e.key,label:EVENT_LABEL[e.key],why:e.why}))});
   return json({table_version:TABLE_VERSION,trades:TABLE.map(shown),other:shown(OTHER_TRADE)});
  }
  if(request.method!=='POST')return null;
  deps=timed(deps);
  if(b==='site'){
   const p=Site.safeParse(body);if(!p.success)return json({error:'Indiquez l’adresse de votre site.',code:'INVALID'},422);
   let may=true;try{may=!deps.mayRead||await deps.mayRead(p.data.website)}catch{return json({outcome:'NOT_FOUND',reason:'SITE_UNREADABLE'})}
   if(!may)return json({error:'Vous avez déjà essayé plusieurs sites. Dites-nous plutôt ce que vous vendez, en quelques mots.',code:'SITE_LIMIT'},429);
   const r=await identifyClient(p.data.website,deps);
   if(r.outcome==='IDENTIFIED')return json(await answer(r.client,r.words,r.said,deps,{outcome:'IDENTIFIED'}));
   // The company was not found, or is none of the candidates (`none`): the trade read on the site stays proposed (owner
   // decision, 23 Dec. 2026).
   const reason=r.outcome==='CANDIDATES'?'NO_MATCH':r.reason;
   const none=recognise(null,r.said).trades.length?{...await answer(null,r.words,r.said,deps,{outcome:'NOT_FOUND'}),reason}:{outcome:'NOT_FOUND',reason};
   return json(r.outcome==='CANDIDATES'?{outcome:'CANDIDATES',reason:r.reason,hint:r.hint,none,
    candidates:r.candidates.map(x=>({siren:x.siren,name:x.name,city:x.city,department:x.department}))}:none);
  }
  if(b==='candidate'){
   const p=Candidate.safeParse(body);if(!p.success)return json({error:'Choix invalide.',code:'INVALID'},422);
   let client:ClientIdentity|null;try{client=await identityBySiren(p.data.siren,deps.fetch)}catch(e){registerSilent(e);return json({error:'Le registre des entreprises ne répond pas pour le moment. Réessayez dans un instant.',code:'REGISTRY_UNAVAILABLE'},503)}
   if(!client)return json({error:'Entreprise introuvable au registre.',code:'NOT_FOUND'},404);
   let words='',said:Passage[]=[];
   if(p.data.website)try{if(!deps.mayRead||await deps.mayRead(p.data.website)){const site=await siteFacts(p.data.website,deps);if(site){words=site.words;said=site.said}}}catch{/* site unreadable: the register only */}
   return json(await answer(client,words,said,deps,{outcome:'IDENTIFIED'}));
  }
  if(b==='phrase'){
   const p=Phrase.safeParse(body);if(!p.success)return json({error:'Écrivez une phrase comme « Je vends … à … dans … ».',code:'INVALID'},422);
   const r=readPhrase(p.data.text);
   // Owner decision (20 Dec. 2026): a town or a department named ANYWHERE after a place preposition fills the department
   // (src/onboarding/phrase-place.ts); a homonym in several departments fills nothing. The communes list is the one
   // « Votre cible » already reads; unavailable → departments only.
   let communes:Commune[]|null=null;try{communes=await deps.communes([])}catch{/* departments only */}
   const placed=phraseDepartment(p.data.text,communes);
   const department=placed.department??(placed.ambiguous?null:r.department);
   const zone:Zone={departments:department?[department]:[],radius_km:0,centre_label:null,communes:[],postal_codes:[]};
   // Not in the list: its customers, its events and its zone, without a reason to call (OTHER_TRADE).
   const other=()=>withNamed(proposalFor(OTHER_TRADE,null,zone),targetsNamed(OTHER_TRADE,p.data.clients??splitCustomers(p.data.text).customers));
   return json({outcome:r.trades.length?'UNDERSTOOD':'NOT_UNDERSTOOD',...(r.trades.length?{}:{other:other()}),trade:{decision:r.trades.length===1?'CONFIRM':r.trades.length?'CHOOSE':'UNKNOWN'},reading:readingOf(r.reading),
    proposals:r.trades.map(t=>withNamed(withBoamp(proposalFor(t,null,zone),null,p.data.text),p.data.clients?targetsNamed(t,p.data.clients):r.named(t)))});
  }
  return null;
 }
 if(!uuid.safeParse(b).success)return json({error:'Identifiant invalide'},400);
 if(c==='watch-preview'&&request.method==='POST'){
  const p=Choice.safeParse(body);if(!p.success)return json({error:'Données invalides.',code:'INVALID'},422);
  const trade=tradeOrOther(p.data.trade_key);if(!trade)return json({error:'Métier inconnu.',code:'INVALID'},422);
  if(!p.data.departments.length&&!p.data.communes.length&&!p.data.postal_codes.length)return json({error:'Choisissez au moins une zone.',code:'INVALID'},422);
  // C1-bis: priority targets before the secondary ones — the total, then the priority targets alone; secondary = the rest.
  // Owner decision (7 Dec. 2026): an event whose source is not connected yet (src/onboarding/event-sources.ts) is neither
  // shown nor counted. Nothing to count → no line at all.
  const live=p.data.events.filter(eventShown);
  if(!live.length)return json({days:30,events:{}});
  const preview=async(naf:string[])=>{
   const {data,error}=await db.rpc('watch_preview',{p_project:b,p_naf:naf,p_departments:p.data.departments,p_communes:p.data.communes,p_postal_codes:p.data.postal_codes,p_events:live,p_days:30});
   if(error){if(/Project access required/.test(error.message))throw new Refusal(json({error:'Projet introuvable.',code:'NOT_FOUND'},404));if(error.code==='22023')throw new Refusal(json({error:'Données invalides.',code:'INVALID'},422));throw Error('DATABASE_REQUEST_FAILED')}
   return data as Preview;
  };
  try{
   const chosen=targetsOf(trade,p.data.targets),first=chosen.filter(t=>t.priority===1);
   // Table v2 (owner decision, 7 Dec. 2026): the same classification as the automatic verification — distance selling is
   // never counted among the priority targets, for every trade (src/onboarding/preview-naf.ts).
   const allNaf=previewNaf(trade,p.data.targets,'all'),firstNaf=first.length?previewNaf(trade,p.data.targets,'priority'):[];
   const all=await preview(allNaf);
   const prio=first.length&&firstNaf.join()!==allNaf.join()?await preview(firstNaf):all;
   const events=Object.fromEntries(Object.entries(all.events).map(([k,v])=>{const f=Math.min(v.contactable,first.length?(prio.events[k]?.contactable??0):0);
    return [k,{...v,first:f,second:v.contactable-f}]}));
   // The total, each company once even when two events concern it (owner decision, 7 Dec. 2026): given by the database
   // (watch_preview's `total`, migration 077) — never a sum of the per-event counts, which could count a company twice.
   return json({days:all.days,events,...(typeof all.total==='number'?{total:all.total}:{})});
  }catch(e){if(e instanceof Refusal)return e.response;throw e}
 }
 // Owner decision (6 Dec. 2026) — the empty « Aujourd'hui »: « X entreprises contactables dans votre département ce mois-ci »,
 // inside the app (no external link). The organization's department is the one of its own company, as the register gives it
 // for the SIREN a member confirmed on « Votre cible » (watch_profiles.client_siren, any project of the organization). Unknown
 // → nothing (department null), never a guess. The number: the companies that moved, were taken over or merged these 30 days
 // in that department and that can be contacted (rule 068), summed over the three events — a company counted under two of
 // them in the same month is counted twice (rare; watch_preview returns its counts per event). Counts only, never a name.
 // Owner decision (19 Dec. 2026): when the project has its own target zone (« Votre cible », watch_profiles.zone), the count
 // follows THAT zone and says so — « dans votre département » only for a zone of exactly one department, « dans votre zone »
 // otherwise (several departments, or communes / postal codes around them). The organization's own department stays the
 // fallback for a project without a zone. Counts only, never a name.
 if(c==='home-preview'&&request.method==='GET'){
  const none=()=>json({department:null,contactable:null});
  const {data:project,error:pe}=await db.from('projects').select('organization_id').eq('id',b).maybeSingle();
  if(pe)throw Error('DATABASE_REQUEST_FAILED');if(!project)return json({error:'Projet introuvable.',code:'NOT_FOUND'},404);
  const {data:wp,error:we}=await db.from('watch_profiles').select('zone,trade_key,targets,events').eq('project_id',b).maybeSingle();
  if(we)throw Error('DATABASE_REQUEST_FAILED');
  const zone=(wp as {zone?:{departments?:unknown;communes?:unknown;postal_codes?:unknown}}|null)?.zone;
  const list=(v:unknown)=>Array.isArray(v)?v.filter((x):x is string=>typeof x==='string'&&x.length>0):[];
  const zd=list(zone?.departments),zc=list(zone?.communes),zp=list(zone?.postal_codes);
  if(zd.length||zc.length||zp.length){
   // Owner decision (20 Dec. 2026): with a target, the SAME count as « Votre cible » — the profile's activities and events
   // (watch-preview above), never every activity of the zone (670 shown for 417 on the test account).
   const prof=wp as {trade_key?:string;targets?:unknown;events?:unknown}|null;const trade=prof?.trade_key?tradeOrOther(prof.trade_key):null;
   const keys=Array.isArray(prof?.targets)?(prof!.targets as {key?:unknown}[]).map(t=>t?.key).filter((k):k is string=>typeof k==='string'):[];
   const evs=Array.isArray(prof?.events)?(prof!.events as unknown[]).filter((e):e is (typeof EVENT_KEYS)[number]=>typeof e==='string'&&(EVENT_KEYS as readonly string[]).includes(e)).filter(eventShown):[];
   const naf=trade?previewNaf(trade,keys,'all'):[];
   const {data,error}=await db.rpc('watch_preview',{p_project:b,p_naf:naf,p_departments:zd,p_communes:zc,p_postal_codes:zp,p_events:trade&&evs.length?evs:HOME_EVENTS,p_days:30});
   if(error){if(/Project access required/.test(error.message))return json({error:'Projet introuvable.',code:'NOT_FOUND'},404);throw Error('DATABASE_REQUEST_FAILED')}
   const events=(data as Preview).events??{};const total=(data as Preview).total;
   const scope=zd.length===1&&!zc.length&&!zp.length?'department':'zone';
   return json({department:scope==='department'?zd[0]:null,scope,contactable:typeof total==='number'?total:HOME_EVENTS.reduce((n,k)=>n+(events[k]?.contactable??0),0)});
  }
  const {data:own,error:oe}=await db.from('watch_profiles').select('client_siren').eq('organization_id',(project as {organization_id:string}).organization_id)
   .not('client_siren','is',null).order('updated_at',{ascending:false}).limit(1).maybeSingle();
  if(oe)throw Error('DATABASE_REQUEST_FAILED');
  const siren=(own as {client_siren:string|null}|null)?.client_siren;if(!siren)return none();
  let department:string|null=null;
  try{department=(await identityBySiren(siren,deps.fetch))?.department??null}catch{return none()}
  if(!department||!/^(\d{2,3}|2[AB])$/.test(department))return none();
  const {data,error}=await db.rpc('watch_preview',{p_project:b,p_naf:[],p_departments:[department],p_communes:[],p_postal_codes:[],p_events:HOME_EVENTS,p_days:30});
  if(error){if(/Project access required/.test(error.message))return json({error:'Projet introuvable.',code:'NOT_FOUND'},404);throw Error('DATABASE_REQUEST_FAILED')}
  const events=(data as Preview).events??{};
  // Owner decision (7 Dec. 2026): each company once when the database gives the total (077); before it, the former sum.
  const total=(data as Preview).total;
  return json({department,scope:'department',contactable:typeof total==='number'?total:HOME_EVENTS.reduce((n,k)=>n+(events[k]?.contactable??0),0)});
 }
 if(c==='watch-profile'&&request.method==='GET'){
  const {data,error}=await db.from('watch_profiles').select('source,client_siren,table_version,trade_key,targets,zone,events,boamp_corps,updated_at').eq('project_id',b).maybeSingle();
  if(error)throw Error('DATABASE_REQUEST_FAILED');return json({profile:data??null});
 }
 if(c==='watch-profile'&&request.method==='PUT'){
  const p=Profile.safeParse(body);if(!p.success)return json({error:'Données invalides.',code:'INVALID'},422);
  const trade=tradeOrOther(p.data.trade_key);if(!trade)return json({error:'Métier inconnu.',code:'INVALID'},422);
  const events=p.data.events.filter(e=>trade.events.some(x=>x.key===e));
  const targets=targetsOf(trade,p.data.targets);
  if(!events.length||!targets.length)return json({error:'Choisissez au moins une cible et un événement.',code:'INVALID'},422);
  const {data:project,error:pe}=await db.from('projects').select('id,organization_id').eq('id',b).maybeSingle();
  if(pe)throw Error('DATABASE_REQUEST_FAILED');if(!project)return json({error:'Projet introuvable.',code:'NOT_FOUND'},404);
  const row={project_id:b,organization_id:(project as {organization_id:string}).organization_id,source:p.data.source,client_siren:p.data.client_siren,
   table_version:TABLE_VERSION,trade_key:trade.key,targets:storedTargets(targets),
   zone:{departments:p.data.departments,communes:p.data.communes,postal_codes:p.data.postal_codes,radius_km:p.data.radius_km,centre_label:p.data.centre_label},events,
   boamp_corps:trade.key==='btp-second-oeuvre'&&p.data.boamp_corps?[...new Set(p.data.boamp_corps)]:null,updated_at:new Date().toISOString()};
  const {error}=await db.from('watch_profiles').upsert(row,{onConflict:'project_id'});
  if(error){if(error.code==='42501'||/row-level security/.test(error.message))return json({error:'Projet introuvable.',code:'NOT_FOUND'},404);if(error.code==='23514')return json({error:'Données invalides.',code:'INVALID'},422);throw Error('DATABASE_REQUEST_FAILED')}
  // 076 (owner decision, 6–7 Dec. 2026): the target validated here is the client's criteria — zone 40 / event 30 / activity
  // 30 — confirmed once. Written only when the project has no criteria yet or still has the starter ones; criteria a person
  // wrote are never replaced.
  const {data:icp}=await db.from('icps').select('project_id,criteria').eq('project_id',b).maybeSingle();
  const starter=(c:unknown)=>Array.isArray(c)&&c.length===DEFAULT_CRITERIA.length&&DEFAULT_CRITERIA.every(d=>(c as {key?:unknown;weight?:unknown}[]).some(x=>x?.key===d.key&&x?.weight===d.weight));
  let criteria:'kept'|'set'='kept';
  if(!icp){const {error:ie}=await db.from('icps').insert({project_id:b,organization_id:row.organization_id,criteria:PROFILE_CRITERIA});if(!ie)criteria='set'}
  else if(starter((icp as {criteria:unknown}).criteria)){const {error:ie}=await db.from('icps').update({criteria:PROFILE_CRITERIA}).eq('project_id',b);if(!ie)criteria='set'}
  try{await deps.event?.('cible_confirmee',b!)}catch{/* a measurement never breaks the save */}
  // Migration 093 (owner, 20 Dec. 2026): on trial, « C'est bon » fills « Aujourd'hui » with up to 20 real companies of the
  // zone, once, as the member (the database checks the trial and membership). A failure never breaks the save.
  let trial_fill:unknown=null;
  // Only with TRIAL_AUTOFILL_ENABLED (owner decision, 20 Dec. 2026).
  if(trialAutofillEnabled(process.env))try{const {data,error:fe}=await db.rpc('fill_trial_today',{p_project:b});if(!fe){trial_fill=data;try{deps.verifyTrialFill?.(b!)}catch{/* the night verifies */}}}catch{/* the banner says what is missing */}
  return json({saved:true,table_version:TABLE_VERSION,criteria,trial_fill});
 }
 return null;
}
