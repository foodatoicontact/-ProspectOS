// Cockpit administrateur (migration 056, docs/ADMIN_COCKPIT.md) — administrator only: the database checks the INTERNAL
// entitlement in every function and RLS hides every row from anyone else; this module only shapes requests and answers.
//   GET cockpit/feed?kinds=SIGNUP,WATCH_REQUEST&from=2026-11-01&to=2026-11-26&before=123&limit=50
//   GET cockpit/clients?q=boulangerie&offset=0            the list of organizations (migration 059)
//   GET cockpit/clients/<id>                              one sheet, with its latest Stripe invoices (read now, never stored)
//   POST cockpit/clients/<id>/notes {body}                a timestamped note (append-only)
//   GET cockpit/pipeline?kinds=WATCH                     the requests of the two public forms, by stage (migration 060)
//   POST cockpit/pipeline/<id> {stage,version}           one move; a stale version → 409, the screen reloads
//   GET cockpit/activation?days=30                       the 48-hour indicator (migration 071): counts only
//   GET cockpit/department-pages?days=30                 the anonymous counts of the department pages (28 Dec. 2026)
//   GET cockpit/test-accounts                            the organizations marked « compte de test » (ids and dates)
//   POST cockpit/clients/<id>/test-account {test}        mark or unmark a test account (left out of every measure)
//   GET cockpit/demo-links                               every demo link with its openings (date and time only), and the
//                                                        projects a link « Aujourd'hui » can be made for (migration 087)
//   POST cockpit/demo-links {project_id}                 a link « Aujourd'hui », 7 days — its address is shown this once
//   POST cockpit/demo-links/<id>/revoke                  the link stops at once (« Lien expiré ou invalide »)
//   POST cockpit/test-alert                              one e-mail marked « Test » to the alerts' own address (27 Dec. 2026),
//                                                        and one message to the phone (2 Jan. 2027)
//   GET cockpit/alerts                                   whether each alert channel is set, and the last notice (2 Jan. 2027)
import {z} from 'zod';
import {newDemoToken,demoTokenHash,demoLink} from '../demo-share/token.ts';
import type {SupabaseClient} from '@supabase/supabase-js';
import {FEED_KINDS,PIPELINE_STAGES,TRIAL_REACTIVATION_DAYS} from './model.ts';
import {stripeDashboard,type InvoiceReader} from './clients.ts';
import type {TestAlert} from '../server/ops-alert.ts';
import {PUBLIC_EVENT_PREFIX,type PublicCounts} from '../server/public-events.ts';
import {lastNotice,type PhoneOutcome} from '../server/request-notice.ts';
type Json=(value:unknown,status?:number)=>Response;
const day=z.string().regex(/^\d{4}-\d{2}-\d{2}$/).refine(v=>!Number.isNaN(Date.parse(`${v}T00:00:00Z`)));
const Feed=z.object({kinds:z.array(z.enum(FEED_KINDS)).max(FEED_KINDS.length),from:day.nullable(),to:day.nullable(),
 before:z.number().int().positive().nullable(),limit:z.number().int().min(1).max(200)});
function refusal(error:{message?:string;code?:string},json:Json):Response{
 if(/Admin access required/.test(String(error.message??'')))return json({error:'Accès administrateur requis.',code:'ADMIN_ACCESS_REQUIRED'},403);
 if(/admin_client_not_found/.test(String(error.message??'')))return json({error:'Organisation introuvable.',code:'NOT_FOUND'},404);
 if(/admin_request_not_found/.test(String(error.message??'')))return json({error:'Demande introuvable (supprimée après 12 mois ?).',code:'NOT_FOUND'},404);
 if(/admin_pipeline_conflict/.test(String(error.message??'')))return json({error:'Ce statut a changé entre-temps : le tableau est rechargé.',code:'CONFLICT'},409);
 if(/trial_reactivation_not_trial/.test(String(error.message??'')))return json({error:'Seul un essai peut être réactivé : ce compte a une offre payante ou aucune offre.',code:'NOT_A_TRIAL'},409);
 if(/trial_reactivation_revoked/.test(String(error.message??'')))return json({error:'Cet essai a été retiré : il ne se réactive pas depuis le cockpit.',code:'TRIAL_REVOKED'},409);
 if(error.code==='22023'||error.code==='22007'||error.code==='22008')return json({error:'Filtres invalides.',code:'INVALID'},422);
 throw Error('DATABASE_REQUEST_FAILED');
}
export function parseFeedQuery(q:URLSearchParams){
 const list=(q.get('kinds')??'').split(',').map(k=>k.trim()).filter(Boolean);
 const num=(k:string)=>q.get(k)?Number(q.get(k)):null;
 return Feed.safeParse({kinds:list,from:q.get('from')||null,to:q.get('to')||null,before:num('before'),limit:num('limit')??50});
}
const uuid=z.string().uuid();
const Note=z.object({body:z.string().trim().min(1).max(2000)}).strict();
const Move=z.object({stage:z.enum(PIPELINE_STAGES),version:z.number().int().min(0).max(1_000_000)}).strict();
const REQUEST_KINDS=['PROSPECTS','WATCH'] as const;
// Étape 1 (migration 071): the indicator's periods and the test-account switch.
export const ACTIVATION_DAYS=[7,30,90] as const;
const TestAccount=z.object({test:z.boolean()}).strict();
const TEST_ALERT:Record<Exclude<TestAlert,'SENT'>,[string,number]>={
 TOO_MANY:['Trois essais ont déjà été faits cette heure-ci. Réessayez plus tard.',429],
 NO_ADDRESS:['L’adresse des alertes n’est pas réglée sur ce site : aucune alerte ne peut arriver.',503],
 NOT_CONFIGURED:['L’envoi d’e-mails n’est pas réglé sur ce site.',503],
 UNSURE:['Envoi incertain. Regardez votre boîte mail avant de réessayer.',502],
 NOT_SENT:['L’alerte de test n’est pas partie. Réessayez dans quelques minutes.',502]};
// Owner request (28 Dec. 2026): the anonymous counts of the department pages are never anyone's activity. The journal keeps them under the
// administrator's own organization (src/server/public-events.ts), the only one whose last activity they could move: it is read without them.
type Active={last_activity?:string|null};
async function ownActivity(db:SupabaseClient,org:string){
 const {data}=await db.from('events').select('created_at').eq('organization_id',org).not('kind','like',`${PUBLIC_EVENT_PREFIX}%`).order('created_at',{ascending:false}).limit(1).maybeSingle();
 return (data as {created_at?:string}|null)?.created_at??null;
}
export async function handleCockpit(request:Request,path:string[],db:SupabaseClient,json:Json,deps:{invoices?:InvoiceReader;testAlert?:()=>Promise<TestAlert>;testPhone?:()=>Promise<PhoneOutcome>;alertsSet?:()=>{phone:boolean;email:boolean};publicCounts?:(days:number)=>Promise<PublicCounts|null>}={}):Promise<Response|null>{
 if(path[0]!=='cockpit')return null;
 if(path[1]==='activation'&&request.method==='GET'&&path.length===2){
  const days=Number(new URL(request.url).searchParams.get('days')??'30');
  if(!(ACTIVATION_DAYS as readonly number[]).includes(days))return json({error:'Période invalide (7, 30 ou 90 jours).',code:'INVALID'},422);
  const {data,error}=await db.rpc('admin_activation',{p_days:days});
  return error?refusal(error,json):json(data);
 }
 // The administrator only: an existing function of the database refuses anyone else, before anything is counted.
 if(path[1]==='department-pages'&&request.method==='GET'&&path.length===2){
  const days=Number(new URL(request.url).searchParams.get('days')??'30');
  if(!(ACTIVATION_DAYS as readonly number[]).includes(days))return json({error:'Période invalide (7, 30 ou 90 jours).',code:'INVALID'},422);
  const {error}=await db.rpc('admin_test_accounts');if(error)return refusal(error,json);
  const counts=await deps.publicCounts?.(days);if(!counts)throw Error('DATABASE_REQUEST_FAILED');
  return json({days,...counts});
 }
 if(path[1]==='demo-links'){
  if(request.method==='GET'&&path.length===2){
   const {data,error}=await db.rpc('admin_demo_shares',{p_limit:100});
   return error?refusal(error,json):json(data);
  }
  if(request.method==='POST'&&path.length===2){
   let body:unknown;try{body=JSON.parse((await request.text())||'{}')}catch{return json({error:'JSON invalide'},400)}
   const p=z.object({project_id:uuid}).strict().safeParse(body);if(!p.success)return json({error:'Projet requis.',code:'INVALID'},422);
   // The token is drawn here and only its SHA-256 reaches the database: the address below is shown this one time.
   const token=newDemoToken();
   const {data,error}=await db.rpc('admin_demo_today_create',{p_project_id:p.data.project_id,p_token_hash:demoTokenHash(token)});
   if(error){
    if(/demo_share_limit/.test(String(error.message??'')))return json({error:'Ce projet a déjà 20 liens actifs. Révoquez-en un avant d’en créer un autre.',code:'DEMO_SHARE_LIMIT'},409);
    if(error.code==='P0002')return json({error:'Projet introuvable.',code:'NOT_FOUND'},404);
    return refusal(error,json);
   }
   // Owner decision (19 Dec. 2026): a demo project never feeds the morning recap. The project is left out of it as soon as
   // a demo link is created (the members' own switch, set_project_digest, migration 076 — audited). Never silent: the
   // answer says whether it was done.
   const {error:de}=await db.rpc('set_project_digest',{p_project:p.data.project_id,p_included:false});
   return json({link:demoLink(new URL(request.url).origin,token),share:data,recap_excluded:!de},201);
  }
  if(request.method==='POST'&&path.length===4&&path[3]==='revoke'){
   if(!uuid.safeParse(path[2]).success)return json({error:'Lien introuvable.',code:'NOT_FOUND'},404);
   const {error}=await db.rpc('admin_demo_share_revoke',{p_id:path[2]});
   if(error){if(error.code==='P0002')return json({error:'Lien introuvable.',code:'NOT_FOUND'},404);return refusal(error,json)}
   return json({revoked:true});
  }
 }
 if(path[1]==='test-alert'&&request.method==='POST'&&path.length===2){
  // The database says who the administrator is, before anything is sent: this read is refused to every other account.
  const {error}=await db.rpc('admin_test_accounts');if(error)return refusal(error,json);
  const sent=deps.testAlert?await deps.testAlert():'NOT_CONFIGURED';
  // The phone is told whatever became of the e-mail, within the same three tries an hour.
  const phone=sent==='TOO_MANY'?null:await deps.testPhone?.()??'NOT_CONFIGURED';
  return sent==='SENT'?json({sent:true,phone}):json({error:TEST_ALERT[sent][0]+(phone==='SENT'?' Le message sur le téléphone, lui, est parti.':''),code:sent,...(phone?{phone}:{})},TEST_ALERT[sent][1]);
 }
 // The administrator only, like above: which channels are set on this site (yes or no, never a value), and the last notice.
 if(path[1]==='alerts'&&request.method==='GET'&&path.length===2){
  const {error}=await db.rpc('admin_test_accounts');if(error)return refusal(error,json);
  const set=deps.alertsSet?.()??{phone:false,email:false};
  return json({...set,last:await lastNotice(db).catch(()=>null)});
 }
 if(path[1]==='test-accounts'&&request.method==='GET'&&path.length===2){
  const {data,error}=await db.rpc('admin_test_accounts');
  return error?refusal(error,json):json({accounts:data});
 }
 if(path[1]==='clients'){
  if(request.method==='GET'&&path.length===2){
   const q=new URL(request.url).searchParams;const query=(q.get('q')??'').trim().slice(0,80);const offset=Math.max(0,Math.min(100000,Number(q.get('offset'))||0));
   const {data,error}=await db.rpc('admin_clients',{p_query:query||null,p_limit:50,p_offset:offset});
   if(error)return refusal(error,json);
   const list=((data as {clients?:unknown}|null)?.clients??[]) as (Active&{id:string;plan?:string|null})[];
   await Promise.all(list.filter(c=>c.plan==='INTERNAL').map(async c=>{c.last_activity=await ownActivity(db,c.id)}));
   return json(data);
  }
  const id=path[2];
  if(!id||!uuid.safeParse(id).success)return json({error:'Organisation introuvable.',code:'NOT_FOUND'},404);
  if(request.method==='GET'&&path.length===3){
   const {data,error}=await db.rpc('admin_client',{p_org:id});
   if(error)return refusal(error,json);
   // Only now, the database having checked the administrator: the invoices, from Stripe.
   const sheet=data as {billing?:{customer_id?:string|null}|null;entitlement?:{plan?:string}|null;usage?:Active};
   if(sheet?.entitlement?.plan==='INTERNAL'&&sheet.usage)sheet.usage.last_activity=await ownActivity(db,id);
   const customer=sheet?.billing?.customer_id;
   const read=customer&&/^cus_[A-Za-z0-9]+$/.test(customer)&&deps.invoices?await deps.invoices(customer):null;
   return json({...(data as Record<string,unknown>),stripe:read?{mode:read.mode,customer_url:stripeDashboard(read.mode,`customers/${customer}`),invoices:read.invoices}
    :{mode:null,customer_url:null,invoices:null,unavailable:!!customer}});
  }
  if(request.method==='POST'&&path.length===4&&path[3]==='notes'){
   let body:unknown;try{body=JSON.parse((await request.text())||'{}')}catch{return json({error:'JSON invalide'},400)}
   const p=Note.safeParse(body);if(!p.success)return json({error:'Note vide ou trop longue (2 000 caractères au plus).',code:'INVALID'},422);
   const {data,error}=await db.rpc('admin_add_note',{p_org:id,p_body:p.data.body});
   return error?refusal(error,json):json(data,201);
  }
  // Étape 1 (migration 071): a test account is left out of every measure; the database checks the administrator and notes it.
  if(request.method==='POST'&&path.length===4&&path[3]==='test-account'){
   let body:unknown;try{body=JSON.parse((await request.text())||'{}')}catch{return json({error:'JSON invalide'},400)}
   const p=TestAccount.safeParse(body);if(!p.success)return json({error:'Choix invalide.',code:'INVALID'},422);
   const {data,error}=await db.rpc('admin_set_test_account',{p_org:id,p_test:p.data.test});
   return error?refusal(error,json):json(data);
  }
  // Fin d'essai (migration 062): reactivate the owner's trial for 14 days; the database checks the administrator and the plan.
  if(request.method==='POST'&&path.length===4&&path[3]==='reactivate-trial'){
   const {data,error}=await db.rpc('admin_reactivate_trial',{p_org:id,p_days:TRIAL_REACTIVATION_DAYS});
   return error?refusal(error,json):json(data);
  }
  return json({error:'Route ou action non disponible'},404);
 }
 if(path[1]==='pipeline'){
  if(request.method==='GET'&&path.length===2){
   const kinds=(new URL(request.url).searchParams.get('kinds')??'').split(',').map(k=>k.trim()).filter(Boolean);
   if(!z.array(z.enum(REQUEST_KINDS)).max(2).safeParse(kinds).success)return json({error:'Filtres invalides.',code:'INVALID'},422);
   const {data,error}=await db.rpc('admin_pipeline',{p_kinds:kinds.length?kinds:null});
   return error?refusal(error,json):json(data);
  }
  const id=path[2];
  if(request.method==='POST'&&path.length===3){
   if(!id||!uuid.safeParse(id).success)return json({error:'Demande introuvable.',code:'NOT_FOUND'},404);
   let body:unknown;try{body=JSON.parse((await request.text())||'{}')}catch{return json({error:'JSON invalide'},400)}
   const p=Move.safeParse(body);if(!p.success)return json({error:'Statut invalide.',code:'INVALID'},422);
   const {data,error}=await db.rpc('admin_pipeline_move',{p_request:id,p_stage:p.data.stage,p_version:p.data.version});
   return error?refusal(error,json):json(data);
  }
  return json({error:'Route ou action non disponible'},404);
 }
 if(request.method==='GET'&&path[1]==='feed'&&path.length===2){
  const p=parseFeedQuery(new URL(request.url).searchParams);
  if(!p.success)return json({error:'Filtres invalides.',code:'INVALID'},422);
  if(p.data.from&&p.data.to&&p.data.from>p.data.to)return json({error:'La date de début est après la date de fin.',code:'INVALID'},422);
  const {data,error}=await db.rpc('admin_feed',{p_kinds:p.data.kinds.length?p.data.kinds:null,p_from:p.data.from,p_to:p.data.to,p_before:p.data.before,p_limit:p.data.limit});
  return error?refusal(error,json):json(data);
 }
 return json({error:'Route ou action non disponible'},404);
}
