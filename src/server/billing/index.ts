import {createAdminClient} from '../admin-client.ts';
import {billingConfig} from './config.ts';
import {createStripeClient,type StripeApi} from './stripe-client.ts';
import {supabaseBillingStore} from './store.ts';
import {supabasePartnerStore,partnerOfUser} from './partners.ts';
import {partnersEnabledIn} from '../../partners/flag.ts';
import type {SupabaseClient} from '@supabase/supabase-js';
import type {WatchAdminStore,WatchStore,WatchRecord} from './watch.ts';
// Production wiring of the billing services (the services themselves take their dependencies as arguments).
const unavailable:StripeApi=new Proxy({} as StripeApi,{get:()=>async()=>{throw Error('CONFIGURATION_REQUIRED')}});
export function billingDeps(){
 const config=billingConfig();
 const admin=createAdminClient();const client=config?createStripeClient(config.secretKey):null;
 // Programme partenaires (052): only when its flag is on — the commission lines, and the partner id in the Stripe metadata.
 const partners=partnersEnabledIn(process.env)&&client?{stripe:client,store:supabasePartnerStore(admin)}:null;
 return {config,stripe:client??unavailable,store:supabaseBillingStore(admin),log:(m:string)=>console.warn(m),partners,
  partnerOf:partners?partnerOfUser(admin):undefined,watch:{store:supabaseWatchAdminStore(admin)}};
}
// Veille en libre-service (090). The webhook side, as the server: apply_watch_subscription (service_role only).
export function supabaseWatchAdminStore(admin:SupabaseClient):WatchAdminStore{
 return {apply:async i=>{
  const {data,error}=await admin.rpc('apply_watch_subscription',{p_watch_id:i.watchId,p_event_id:i.eventId,p_subscription_id:i.subscriptionId,
   p_customer_id:i.customerId,p_status:i.status,p_interval:i.interval,p_france:i.france,p_region_count:i.regionCount,
   p_period_end:i.periodEnd,p_cancel_at_period_end:i.cancelAtPeriodEnd});
  if(error)throw Error('DATABASE_REQUEST_FAILED');return data as {outcome:string;status?:string};
 },paymentIssue:async i=>{
  const {error}=await admin.rpc('record_watch_payment_issue',{p_subscription_id:i.subscriptionId,p_watch_id:i.watchId,p_outcome:i.outcome});
  if(error)throw Error('DATABASE_REQUEST_FAILED');
 }};
}
// The customer side, AS THE SIGNED-IN USER: create_watch_intent checks the membership itself, and RLS limits the reads.
export function supabaseWatchStore(db:SupabaseClient):WatchStore{
 return {
  createIntent:async i=>{
   const {data,error}=await db.rpc('create_watch_intent',{p_organization_id:i.organizationId,p_scope:i.scope,p_regions:i.regions,p_trade_key:i.tradeKey,p_interval:i.interval});
   if(error)throw Error(error.message);return {id:(data as {id:string}).id};
  },
  liveWatch:async org=>{
   const {data,error}=await db.from('watch_subscriptions').select('id,organization_id,owner_user_id,scope,regions,trade_key,billing_interval,status,stripe_subscription_id')
    .eq('organization_id',org).in('status',['ACTIVE','PAST_DUE']).maybeSingle();
   if(error)throw Error('DATABASE_REQUEST_FAILED');return (data as WatchRecord|null)??null;
  },
 };
}
// The origin used for Stripe return URLs: the configured public URL, else the request's own origin.
export function appOrigin(request:Request){
 const configured=process.env.APP_BASE_URL;
 if(configured&&/^https:\/\/[a-z0-9.-]+(:\d+)?$/i.test(configured))return configured;
 return new URL(request.url).origin;
}
