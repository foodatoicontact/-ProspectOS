// Veille en libre-service — routes /api/v1/watch/… (migration 090, docs/WATCH_SELF_SERVICE.md). Every read runs as the
// signed-in user: the database decides what they see (RLS: members of the organization; a delivery only once SENT).
//   GET  watch                              the caller's organization: its watch, its sent deliveries, the prefill from « Votre cible »
//   GET  watch/starter                      active, no list sent yet: the first companies of its zone and trade, nothing recorded
//   POST watch/company                      {siren} → the company to invoice, by its SIREN: its name in the official register, or to be typed
//   GET  watch/deliveries/<id>?format=csv|pdf   one sent delivery (JSON by default)
//   POST watch/checkout                     {organization_id,scope,regions,trade_key,interval,company} → Stripe Checkout URL
//   POST watch/annual                       {organization_id} → the watch moves to annual billing (Stripe proration)
//   GET  watch/admin/deliveries             administrator: the lists of the last 8 weeks (to validate first)
//   POST watch/admin/deliveries/<id>/validate   administrator: « Valider l'envoi » (then the customer is told by e-mail)
import type {SupabaseClient} from '@supabase/supabase-js';
import {z} from 'zod';
import {regionOfDepartment,WATCH_FRANCE_SUGGESTED_FROM} from '../domain/billing-catalog.ts';
import {NO_COVERAGE,type Coverage} from '../domain/watch-coverage.ts';
import {sirenTyped,sirenValid,type CompanyAnswer} from '../domain/company.ts';
import {tradeByKey} from '../onboarding/target-table.ts';
import {deliveryCsv,deliveryPdf,scopeLabel,toItem,watchQuery,type Candidate,type DeliveryItem,type WatchSpec} from './model.ts';
import {starterCompanies,starterSince,STARTER_LIMIT} from './starter.ts';
import type {BillingResult} from '../server/billing/checkout.ts';
type Json=(value:unknown,status?:number)=>Response;
export type WatchApiDeps={
 user:{id:string;email:string|null};
 checkout:(body:unknown)=>Promise<BillingResult>;
 annual:(body:unknown)=>Promise<BillingResult>;
 company:(siren:string)=>Promise<CompanyAnswer>;
 availability:()=>{month:boolean;year:boolean};
 coverage:()=>Promise<Coverage>;
 // The query of the Monday list (watch_candidates, 095), for a watch the caller can read.
 candidates:(args:{p_watch_id:string;p_departments:string[];p_kinds:string[];p_naf_prefixes:string[];p_since:string;p_limit:number})=>Promise<Candidate[]>;
 notifyCustomer:(validated:{owner_user_id:string;week_start:string;count:number;subscription_id:string})=>Promise<void>;
};
const uuid=z.string().uuid();
const frWeek=(iso:string)=>new Date(`${iso}T12:00:00Z`).toLocaleDateString('fr-FR',{day:'numeric',month:'long',year:'numeric',timeZone:'UTC'});

async function callerOrganization(db:SupabaseClient):Promise<string|null>{
 const {data,error}=await db.from('memberships').select('organization_id,role');
 if(error)throw Error('DATABASE_REQUEST_FAILED');
 const rows=(data??[]) as {organization_id:string;role:string}[];
 return (rows.find(m=>m.role==='member')??rows[0])?.organization_id??null;
}
// « Votre cible » (072): the trade, the regions of its zone and the SIREN found on its site, to prefill the choice — the customer
// can change them all.
async function prefill(db:SupabaseClient,organizationId:string){
 const {data}=await db.from('watch_profiles').select('trade_key,zone,client_siren,updated_at').eq('organization_id',organizationId).order('updated_at',{ascending:false}).limit(1);
 const w=(data??[])[0] as {trade_key:string|null;zone:{departments?:string[]}|null;client_siren?:string|null}|undefined;
 if(!w)return null;
 const regions=[...new Set((w.zone?.departments??[]).map(regionOfDepartment).filter((r):r is string=>!!r))].sort();
 return {trade_key:w.trade_key&&tradeByKey(w.trade_key)?w.trade_key:null,regions,siren:w.client_siren??null};
}

// What can be bought today: the open prices and the open regions, the same for every account.
async function offer(deps:WatchApiDeps){
 const c=await deps.coverage().catch(()=>NO_COVERAGE);
 return {offers:deps.availability(),france_suggested_from:WATCH_FRANCE_SUGGESTED_FROM,covered_regions:c.regions,france_available:c.france};
}

// Owner decision (28 Dec. 2026, migration 102): a paid watch keeps the daily work open after the trial. The database's own rule is asked, so the
// screen never says otherwise. Before that migration: no. Not read: an error, never a « no » told to someone who pays.
async function accessOpen(db:SupabaseClient):Promise<boolean>{
 const {data,error}=await db.rpc('watch_access_open');
 if(!error)return data===true;
 if(error.code==='PGRST202'||error.code==='42883')return false;
 throw Error('DATABASE_REQUEST_FAILED');
}
export async function handleWatch(request:Request,path:string[],db:SupabaseClient,json:Json,deps:WatchApiDeps):Promise<Response|null>{
 if(path[0]!=='watch')return null;
 const [,a,b,c]=path;const method=request.method;
 const body=method==='POST'?await request.json().catch(()=>null):null;
 const answer=(r:BillingResult)=>json(r.body,r.status);

 if(method==='GET'&&!a){
  const org=await callerOrganization(db);
  // A new account has no organization until its first project: it can still choose a watch and pay. The screen creates the
  // organization with the click on « Payer » (POST organizations, like the first project does); reading creates nothing.
  if(!org)return json({organization_id:null,watch:null,deliveries:[],prefill:null,access_open:false,...await offer(deps)});
  const {data:subs,error}=await db.from('watch_subscriptions').select('id,owner_user_id,scope,regions,trade_key,billing_interval,status,current_period_end,cancel_at_period_end,first_delivery_on,activated_at')
   .eq('organization_id',org).in('status',['ACTIVE','PAST_DUE','CANCELED']).order('created_at',{ascending:false}).limit(1);
  if(error)throw Error('DATABASE_REQUEST_FAILED');
  const watch=(subs??[])[0]??null;
  let deliveries:unknown[]=[];
  if(watch){
   const d=await db.from('watch_deliveries').select('id,week_start,item_count,sent_at').eq('subscription_id',watch.id).eq('status','SENT').order('week_start',{ascending:false}).limit(12);
   if(d.error)throw Error('DATABASE_REQUEST_FAILED');deliveries=d.data??[];
  }
  // payer: may this person change the billing (annual, portal)? The payer's id itself is not sent.
  const view=watch?(({owner_user_id,...w})=>({...w,payer:owner_user_id===deps.user.id,scope_label:scopeLabel(w)}))(watch):null;
  return json({organization_id:org,watch:view,deliveries,prefill:await prefill(db,org),access_open:await accessOpen(db),...await offer(deps)});
 }
 if(method==='GET'&&a==='starter'&&!b){
  // RLS decides which watch is the caller's; only then does the server run its query. Once a list was sent, the lists speak.
  const org=await callerOrganization(db);if(!org)return json({companies:[]});
  const {data,error}=await db.from('watch_subscriptions').select('id,scope,regions,trade_key').eq('organization_id',org).eq('status','ACTIVE').limit(1);
  if(error)throw Error('DATABASE_REQUEST_FAILED');
  const watch=(data??[])[0] as (WatchSpec&{id:string})|undefined;const q=watch&&watchQuery(watch);if(!watch||!q)return json({companies:[]});
  const sent=await db.from('watch_deliveries').select('id').eq('subscription_id',watch.id).eq('status','SENT').limit(1);
  if(sent.error)throw Error('DATABASE_REQUEST_FAILED');if(sent.data?.length)return json({companies:[]});
  const now=new Date();
  // A few more than shown: a company without a name is left out.
  const found=await deps.candidates({p_watch_id:watch.id,p_departments:q.departments,p_kinds:q.kinds,p_naf_prefixes:q.nafPrefixes,p_since:starterSince(now),p_limit:STARTER_LIMIT*2});
  return json({companies:starterCompanies(found.map(c=>({...toItem(c,watch.trade_key),named:!!c.name?.trim()})),now)});
 }
 // POST: the number of a sole trader is not left in the addresses the servers keep. It records nothing.
 if(method==='POST'&&a==='company'&&!b){
  const siren=typeof body?.siren==='string'?sirenTyped(body.siren.slice(0,40)):'';
  if(!sirenValid(siren))return json({error:'Vérifiez ce numéro : il compte 9 chiffres.',code:'INVALID_SIREN'},400);
  return json(await deps.company(siren).catch(():CompanyAnswer=>({status:'SILENT'})));
 }
 if(method==='GET'&&a==='deliveries'&&b&&!c){
  if(!uuid.safeParse(b).success)return json({error:'Livraison introuvable.'},404);
  // RLS: a member of the watch's organization, and only a SENT delivery.
  const {data,error}=await db.from('watch_deliveries').select('id,week_start,items,item_count,subscription_id').eq('id',b).eq('status','SENT').maybeSingle();
  if(error)throw Error('DATABASE_REQUEST_FAILED');
  if(!data)return json({error:'Livraison introuvable.'},404);
  const items=data.items as DeliveryItem[];
  const format=new URL(request.url).searchParams.get('format');
  const file=`veille-${data.week_start}`;
  if(format==='csv')return new Response(deliveryCsv(items),{headers:{'Content-Type':'text/csv; charset=utf-8','Content-Disposition':`attachment; filename="${file}.csv"`,'Cache-Control':'no-store'}});
  if(format==='pdf'){
   const pdf=deliveryPdf({title:`Votre veille — semaine du ${frWeek(data.week_start)}`,subtitle:'Les entreprises à appeler cette semaine, avec la raison et la source officielle.',items});
   return new Response(pdf as unknown as BodyInit,{headers:{'Content-Type':'application/pdf','Content-Disposition':`attachment; filename="${file}.pdf"`,'Cache-Control':'no-store'}});
  }
  return json({id:data.id,week_start:data.week_start,items});
 }
 if(method==='POST'&&a==='checkout'&&!b)return answer(await deps.checkout(body));
 if(method==='POST'&&a==='annual'&&!b)return answer(await deps.annual(body));
 if(a==='admin'&&b==='deliveries'){
  if(method==='GET'&&!c){
   const {data,error}=await db.rpc('admin_watch_deliveries');
   if(error){if(/Admin access required/.test(error.message))return json({error:'Accès administrateur requis.',code:'ADMIN_ACCESS_REQUIRED'},403);throw Error('DATABASE_REQUEST_FAILED')}
   return json({deliveries:data});
  }
  if(method==='POST'&&c&&path[4]==='validate'&&!path[5]){
   if(!uuid.safeParse(c).success)return json({error:'Livraison introuvable.'},404);
   const {data,error}=await db.rpc('admin_validate_watch_delivery',{p_delivery_id:c});
   if(error){
    if(/Admin access required/.test(error.message))return json({error:'Accès administrateur requis.',code:'ADMIN_ACCESS_REQUIRED'},403);
    // Migration 097: unpaid, or past its scheduled end. The list stays to validate; it can leave once the watch is paid.
    if(/watch_not_in_force/.test(error.message))return json({error:'Cette veille est impayée ou terminée : la liste n’est pas envoyée.',code:'WATCH_NOT_IN_FORCE'},409);
    if(/delivery_not_to_validate/.test(error.message))return json({error:'Cette liste a déjà été envoyée.'},409);
    throw Error('DATABASE_REQUEST_FAILED');
   }
   // The delivery is SENT (the customer sees it in the app); the e-mail is best effort.
   await deps.notifyCustomer(data).catch(()=>console.warn('watch: customer e-mail not sent'));
   return json({validated:true,id:data.id});
  }
 }
 return json({error:'Introuvable.'},404);
}
