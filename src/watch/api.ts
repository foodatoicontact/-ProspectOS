// Veille en libre-service — routes /api/v1/watch/… (migration 090, docs/WATCH_SELF_SERVICE.md). Every read runs as the
// signed-in user: the database decides what they see (RLS: members of the organization; a delivery only once SENT).
//   GET  watch                              the caller's organization: its watch, its sent deliveries, the prefill from « Votre cible »
//   GET  watch/deliveries/<id>?format=csv|pdf   one sent delivery (JSON by default)
//   POST watch/checkout                     {organization_id,scope,regions,trade_key,interval} → Stripe Checkout URL
//   POST watch/annual                       {organization_id} → the watch moves to annual billing (Stripe proration)
//   GET  watch/admin/deliveries             administrator: the lists of the last 8 weeks (to validate first)
//   POST watch/admin/deliveries/<id>/validate   administrator: « Valider l'envoi » (then the customer is told by e-mail)
import type {SupabaseClient} from '@supabase/supabase-js';
import {z} from 'zod';
import {regionOfDepartment,WATCH_FRANCE_SUGGESTED_FROM} from '../domain/billing-catalog.ts';
import {NO_COVERAGE,type Coverage} from '../domain/watch-coverage.ts';
import {tradeByKey} from '../onboarding/target-table.ts';
import {deliveryCsv,deliveryPdf,scopeLabel,type DeliveryItem} from './model.ts';
import {exportable} from '../dedicated/prospectable.ts';
import type {ReadFacts} from '../server/opposition.ts';
import {countedNow,type WatchSendCheck} from './prospectable.ts';
import type {BillingResult} from '../server/billing/checkout.ts';
type Json=(value:unknown,status?:number)=>Response;
export type WatchApiDeps={
 user:{id:string;email:string|null};
 checkout:(body:unknown)=>Promise<BillingResult>;
 annual:(body:unknown)=>Promise<BillingResult>;
 availability:()=>{month:boolean;year:boolean};
 coverage:()=>Promise<Coverage>;
 // Owner request (25 Dec. 2026): the refusal of prospecting, read again at each opening and before each sending.
 registerFacts?:ReadFacts;
 check?:WatchSendCheck;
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
// « Votre cible » (072): the trade and the regions of its zone, to prefill the choice — the customer can change both.
async function prefill(db:SupabaseClient,organizationId:string){
 const {data}=await db.from('watch_profiles').select('trade_key,zone,updated_at').eq('organization_id',organizationId).order('updated_at',{ascending:false}).limit(1);
 const w=(data??[])[0] as {trade_key:string|null;zone:{departments?:string[]}|null}|undefined;
 if(!w)return null;
 const regions=[...new Set((w.zone?.departments??[]).map(regionOfDepartment).filter((r):r is string=>!!r))].sort();
 return {trade_key:w.trade_key&&tradeByKey(w.trade_key)?w.trade_key:null,regions};
}

// What can be bought today: the open prices and the open regions, the same for every account.
async function offer(deps:WatchApiDeps){
 const c=await deps.coverage().catch(()=>NO_COVERAGE);
 return {offers:deps.availability(),france_suggested_from:WATCH_FRANCE_SUGGESTED_FROM,covered_regions:c.regions,france_available:c.france};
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
  if(!org)return json({organization_id:null,watch:null,deliveries:[],prefill:null,...await offer(deps)});
  const {data:subs,error}=await db.from('watch_subscriptions').select('id,owner_user_id,scope,regions,trade_key,billing_interval,status,current_period_end,cancel_at_period_end,first_delivery_on,activated_at')
   .eq('organization_id',org).in('status',['ACTIVE','PAST_DUE','CANCELED']).order('created_at',{ascending:false}).limit(1);
  if(error)throw Error('DATABASE_REQUEST_FAILED');
  const watch=(subs??[])[0]??null;
  let deliveries:unknown[]=[];
  if(watch){
   const d=await db.from('watch_deliveries').select('id,week_start,item_count,sent_at,items').eq('subscription_id',watch.id).eq('status','SENT').order('week_start',{ascending:false}).limit(12);
   if(d.error)throw Error('DATABASE_REQUEST_FAILED');
   deliveries=(await countedNow(d.data??[],'item_count',deps.registerFacts)).map(({items:_,...x})=>x);
  }
  // payer: may this person change the billing (annual, portal)? The payer's id itself is not sent.
  const view=watch?(({owner_user_id,...w})=>({...w,payer:owner_user_id===deps.user.id,scope_label:scopeLabel(w)}))(watch):null;
  return json({organization_id:org,watch:view,deliveries,prefill:await prefill(db,org),...await offer(deps)});
 }
 if(method==='GET'&&a==='deliveries'&&b&&!c){
  if(!uuid.safeParse(b).success)return json({error:'Livraison introuvable.'},404);
  // RLS: a member of the watch's organization, and only a SENT delivery.
  const {data,error}=await db.from('watch_deliveries').select('id,week_start,items,item_count,subscription_id').eq('id',b).eq('status','SENT').maybeSingle();
  if(error)throw Error('DATABASE_REQUEST_FAILED');
  if(!data)return json({error:'Livraison introuvable.'},404);
  const items=await exportable(data.items as DeliveryItem[],deps.registerFacts);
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
   return json({deliveries:await countedNow((data??[]) as {items?:unknown}[],'count',deps.registerFacts)});
  }
  if(method==='POST'&&c&&path[4]==='validate'&&!path[5]){
   if(!uuid.safeParse(c).success)return json({error:'Livraison introuvable.'},404);
   // The companies of the list, read again just before it leaves (RLS: the administrator reads every list). A refused one
   // is shown nowhere; a list the register does not answer about waits.
   let kept:number|null=null;
   if(deps.check){
    const list=await db.from('watch_deliveries').select('items').eq('id',c).maybeSingle();if(list.error)throw Error('DATABASE_REQUEST_FAILED');
    const items=(list.data?.items??[]) as DeliveryItem[];
    if(items.length){
     const {refused,unknown}=await deps.check(items.map(i=>i.siren));
     if(unknown.size)return json({error:`Liste non envoyée : ${unknown.size} entreprise${unknown.size>1?'s n’ont':' n’a'} pas encore pu être revérifiée${unknown.size>1?'s':''} au registre. Réessayez dans un instant.`,code:'DELIVERY_NOT_CHECKED'},503);
     kept=items.filter(i=>!refused.has(i.siren)).length;
     if(!kept)return json({error:'Liste non envoyée : plus aucune entreprise de cette liste ne peut être prospectée.',code:'DELIVERY_REFUSED_COMPANIES'},409);
    }
   }
   const {data,error}=await db.rpc('admin_validate_watch_delivery',{p_delivery_id:c});
   if(error){
    if(/Admin access required/.test(error.message))return json({error:'Accès administrateur requis.',code:'ADMIN_ACCESS_REQUIRED'},403);
    // Migration 097: unpaid, or past its scheduled end. The list stays to validate; it can leave once the watch is paid.
    if(/watch_not_in_force/.test(error.message))return json({error:'Cette veille est impayée ou terminée : la liste n’est pas envoyée.',code:'WATCH_NOT_IN_FORCE'},409);
    if(/delivery_not_to_validate/.test(error.message))return json({error:'Cette liste a déjà été envoyée.'},409);
    throw Error('DATABASE_REQUEST_FAILED');
   }
   // The delivery is SENT (the customer sees it in the app); the e-mail is best effort.
   await deps.notifyCustomer(kept===null?data:{...data,count:kept}).catch(()=>console.warn('watch: customer e-mail not sent'));
   return json({validated:true,id:data.id});
  }
 }
 return json({error:'Introuvable.'},404);
}
