import {z} from 'zod';
import {scopeOpen,NO_COVERAGE,type Coverage} from '../../domain/watch-coverage.ts';
import {WATCH_PRICES,isWatchRegion,watchLines,type BillingInterval,type WatchPriceKey,type WatchScope} from '../../domain/billing-catalog.ts';
import {tradeByKey} from '../../onboarding/target-table.ts';
import {watchPriceFor,type BillingConfig} from './config.ts';
import {recurringMatches,type BillingResult} from './checkout.ts';
import type {StripeApi,StripePrice,StripeSubscription} from './stripe-client.ts';
import type {BillingStore} from './store.ts';
// Veille en libre-service (migration 090; owner decisions, 12-14 Dec. 2026).
//  * Before the payment, the server stores WHAT is bought (regions or the whole of France, the trade, the interval) as a
//    PENDING watch of the caller's organization (create_watch_intent: members only). The browser never names a price,
//    an amount or a quantity: the Stripe lines are built here from the stored watch.
//  * Each price is re-read from Stripe and must be exactly the catalogue's (amount, EUR, interval, recurring).
//  * Paying on the Stripe page activates nothing by itself: the webhook re-reads the subscription, checks every line
//    again and lets the database activate the watch it already holds (apply_watch_subscription). A watch never grants
//    a Solo/Pro/Équipe plan — it never reaches apply_stripe_subscription_state.
//  * WATCH_CHECKOUT_ENABLED must be true (absent in Production until the owner confirms the move to Vercel Pro).

export type WatchRecord={id:string;organization_id:string;scope:'REGIONS'|'FRANCE';regions:string[];trade_key:string;
 billing_interval:BillingInterval;status:'PENDING'|'ACTIVE'|'PAST_DUE'|'CANCELED';stripe_subscription_id:string|null};
export interface WatchStore{
 // As the signed-in user (RLS + create_watch_intent's own membership check).
 createIntent(input:{organizationId:string;scope:'REGIONS'|'FRANCE';regions:string[];tradeKey:string;interval:BillingInterval}):Promise<{id:string}>;
 // The caller's organization's live watch (ACTIVE or PAST_DUE), read as the user (RLS: members only).
 liveWatch(organizationId:string):Promise<WatchRecord|null>;
}
export interface WatchAdminStore{
 apply(input:{watchId:string;eventId:string;subscriptionId:string;customerId:string;status:string;interval:BillingInterval;
  france:boolean;regionCount:number;periodEnd:string|null;cancelAtPeriodEnd:boolean}):Promise<{outcome:string;status?:string}>;
}
export type WatchWebhookDeps={store:WatchAdminStore};
export type WatchCheckoutDeps={config:BillingConfig|null;stripe:StripeApi;store:BillingStore;watch:WatchStore;log?:(m:string)=>void;
 // The regions open to self-service (src/domain/watch-coverage.ts, migration 091): all departments read AND the measured
 // re-read rate reached. A zone outside them is never sold online; absent or failing, nothing is open.
 coverage?:()=>Promise<Coverage>;
 partnerOf?:(userId:string)=>Promise<string|null>};

const fail=(status:number,code:string,error:string):BillingResult=>({status,body:{error,code}});
const UNAVAILABLE=()=>fail(503,'WATCH_CHECKOUT_UNAVAILABLE','La souscription en ligne de la veille n’est pas encore ouverte. Demandez-la depuis « Demander un devis ».');
const UUID=/^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;
// Strict: a price, an amount, a quantity or any other key is refused, never ignored.
const WatchCheckoutBody=z.object({
 organization_id:z.string().regex(UUID),
 scope:z.enum(['REGIONS','FRANCE']),
 regions:z.array(z.string()).max(18).default([]),
 trade_key:z.string().regex(/^[a-z0-9-]{1,40}$/),
 interval:z.enum(['month','year']).default('month'),
}).strict();

// A watch line price: the catalogue amount for its key and interval, a plain (not tiered) recurring EUR price.
export function watchPriceMatches(price:StripePrice,key:WatchPriceKey,interval:BillingInterval,mode:BillingConfig['mode']):boolean{
 return recurringMatches(price,interval,mode)&&price.billing_scheme!=='tiered'&&price.unit_amount===WATCH_PRICES[key][interval];
}
export const isWatchSubscription=(sub:Pick<StripeSubscription,'metadata'>)=>sub.metadata?.prospectos_kind==='watch';

export async function startWatchCheckout(input:{userId:string;email:string|null;body:unknown;origin:string;now?:number},deps:WatchCheckoutDeps):Promise<BillingResult>{
 const parsed=WatchCheckoutBody.safeParse(input.body);
 if(!parsed.success)return fail(400,'INVALID_WATCH_REQUEST','Choix de veille invalide.');
 const b=parsed.data;
 const regions=b.scope==='FRANCE'?[]:[...new Set(b.regions)].sort();
 if(b.scope==='REGIONS'&&(regions.length<1||regions.length!==b.regions.length||!regions.every(isWatchRegion)))return fail(400,'INVALID_WATCH_REQUEST','Choisissez au moins une région.');
 if(tradeByKey(b.trade_key)?.status!=='VALIDE')return fail(400,'INVALID_WATCH_REQUEST','Choisissez votre métier.');
 const {config,stripe,store}=deps;
 if(!config||!config.checkoutEnabled||!config.watchCheckoutEnabled)return UNAVAILABLE();
 const scope:WatchScope=b.scope==='FRANCE'?{scope:'FRANCE'}:{scope:'REGIONS',regions};
 // Never sell a zone that is not read — even when the request is forged (owner decision, 14 Dec. 2026).
 if(!scopeOpen(scope,await (deps.coverage?deps.coverage().catch(()=>NO_COVERAGE):Promise.resolve(NO_COVERAGE))))return fail(400,'WATCH_ZONE_NOT_COVERED','Cette zone n’est pas encore disponible en ligne : demandez un devis.');
 const lines=watchLines(scope);
 // Every configured price is re-read and checked before anything is stored or created.
 const priced:{price:string;quantity:number}[]=[];
 for(const l of lines){
  const id=config.watchPrices[l.key][b.interval];
  if(!id)return UNAVAILABLE();
  const p=await stripe.retrievePrice(id);
  if(!watchPriceMatches(p,l.key,b.interval,config.mode)){deps.log?.(`billing: configured ${l.key} ${b.interval} price does not match the watch offer`);return UNAVAILABLE()}
  priced.push({price:id,quantity:l.quantity});
 }
 let intent:{id:string};
 try{intent=await deps.watch.createIntent({organizationId:b.organization_id,scope:b.scope,regions,tradeKey:b.trade_key,interval:b.interval})}
 catch(e){
  const m=String((e as Error)?.message??e);
  if(m.includes('watch_exists'))return fail(409,'WATCH_EXISTS','Votre organisation a déjà une veille. Gérez-la depuis « Votre veille ».');
  if(m.includes('Organization access required'))return fail(403,'FORBIDDEN','Accès refusé.');
  throw e;
 }
 const account=await store.getAccount(input.userId);
 const partnerId=deps.partnerOf?await deps.partnerOf(input.userId):null;
 // The same Stripe customer as the user's other subscriptions: one customer per user (the partner commission follows it).
 const customerId=account?.stripe_customer_id??await store.linkCustomer(input.userId,(await stripe.createCustomer({email:input.email,userId:input.userId,...(partnerId?{partnerId}:{})},`prospectos-customer-${input.userId}`)).id);
 const metadata={prospectos_kind:'watch',prospectos_watch_id:intent.id,prospectos_user_id:input.userId,prospectos_organization_id:b.organization_id,
  ...(partnerId?{prospectos_partner_id:partnerId}:{})};
 const session=await stripe.createCheckoutSession({
  mode:'subscription',customer:customerId,client_reference_id:input.userId,
  // The quantity of regions is fixed by the server (owner decision): never adjustable on the Stripe page.
  line_items:priced,
  success_url:`${input.origin}/veille?souscription=ok`,cancel_url:`${input.origin}/veille`,
  metadata,subscription_data:{metadata},
  billing_address_collection:'required',tax_id_collection:{enabled:true},customer_update:{name:'auto',address:'auto'},
  allow_promotion_codes:false,
  ...(config.automaticTax?{automatic_tax:{enabled:true}}:{}),
 },`prospectos-watch-${intent.id}`);
 if(!session.url||!/^https:\/\/checkout\.stripe\.com\//.test(session.url))throw Error('STRIPE_REQUEST_FAILED');
 return {status:200,body:{url:session.url}};
}

// What a watch subscription bills, re-read from Stripe: every line must be a configured watch price with the catalogue
// amount, all on the same interval; whole of France = one France line; regions = one first region + n-1 extra regions.
export function watchSubscriptionShape(sub:StripeSubscription,config:Pick<BillingConfig,'watchPrices'|'mode'>):{interval:BillingInterval;france:boolean;regionCount:number}|null{
 const items=sub.items?.data??[];if(items.length<1||items.length>2)return null;
 let interval:BillingInterval|null=null;const q:Partial<Record<WatchPriceKey,number>>={};
 for(const it of items){
  const known=watchPriceFor(config,it.price?.id);if(!known)return null;
  if(interval&&interval!==known.interval)return null;interval=known.interval;
  // The subscription carries its prices in full: amount, currency and interval must still be the catalogue's.
  const p=it.price;
  if(p.unit_amount!==undefined&&(p.unit_amount!==WATCH_PRICES[known.key][known.interval]||p.currency!=='eur'||p.recurring?.interval!==known.interval))return null;
  if(q[known.key]!==undefined)return null;
  const n=typeof it.quantity==='number'&&Number.isInteger(it.quantity)?it.quantity:1;
  q[known.key]=n;
 }
 if(!interval)return null;
 if(q.WATCH_FRANCE!==undefined)return items.length===1&&q.WATCH_FRANCE===1?{interval,france:true,regionCount:0}:null;
 if(q.WATCH_REGION!==1)return null;
 const extra=q.WATCH_EXTRA??0;
 if(extra<0||extra>17||(q.WATCH_EXTRA!==undefined&&extra<1))return null;
 return {interval,france:false,regionCount:1+extra};
}

const iso=(s:unknown)=>typeof s==='number'&&Number.isFinite(s)?new Date(s*1000).toISOString():null;
export async function handleWatchSubscription(sub:StripeSubscription,event:{id:string;type:string},config:BillingConfig,deps:WatchWebhookDeps):Promise<{outcome:string}>{
 const watchId=sub.metadata?.prospectos_watch_id;
 if(!watchId||!UUID.test(watchId))return {outcome:'unknown_watch'};
 const shape=watchSubscriptionShape(sub,config);
 if(!shape)return {outcome:'invalid_lines'};
 const item=sub.items.data[0];
 const r=await deps.store.apply({watchId,eventId:event.id,subscriptionId:sub.id,customerId:sub.customer,status:sub.status,
  interval:shape.interval,france:shape.france,regionCount:shape.regionCount,
  periodEnd:iso(item?.current_period_end??sub.current_period_end),cancelAtPeriodEnd:sub.cancel_at_period_end===true});
 return {outcome:r.outcome};
}

// Monthly → annual, from « Votre veille » (the Stripe portal cannot do it for a subscription of several lines). Each line
// moves to its annual price, same quantity; Stripe prorates (the unused part of the month is credited) and bills now.
// Annual → monthly is not offered here: it happens at the annual term (owner decision).
export async function switchWatchToAnnual(input:{userId:string;body:unknown},deps:WatchCheckoutDeps&{stripe:StripeApi&{updateSubscription?:(id:string,params:Record<string,unknown>,key:string)=>Promise<unknown>}}):Promise<BillingResult>{
 const parsed=z.object({organization_id:z.string().regex(UUID)}).strict().safeParse(input.body);
 if(!parsed.success)return fail(400,'INVALID_WATCH_REQUEST','Demande invalide.');
 const {config,stripe}=deps;
 if(!config||!config.checkoutEnabled||!config.watchCheckoutEnabled||!stripe.updateSubscription)return UNAVAILABLE();
 const w=await deps.watch.liveWatch(parsed.data.organization_id);
 if(!w||w.status!=='ACTIVE'||!w.stripe_subscription_id)return fail(404,'NO_WATCH','Aucune veille active.');
 if(w.billing_interval==='year')return fail(409,'ALREADY_ANNUAL','Votre veille est déjà facturée à l’année.');
 const sub=await stripe.retrieveSubscription(w.stripe_subscription_id);
 const shape=watchSubscriptionShape(sub,config);
 if(!shape||shape.interval!=='month')return fail(409,'WATCH_NOT_SWITCHABLE','Cette veille ne peut pas passer à l’année en ligne : écrivez-nous.');
 const items:Record<string,unknown>[]=[];
 for(const it of sub.items.data){
  const known=watchPriceFor(config,it.price.id)!;
  const yearId=config.watchPrices[known.key].year;if(!yearId)return UNAVAILABLE();
  const p=await stripe.retrievePrice(yearId);
  if(!watchPriceMatches(p,known.key,'year',config.mode))return UNAVAILABLE();
  items.push({id:(it as {id?:string}).id,price:yearId,quantity:it.quantity??1});
 }
 await stripe.updateSubscription(sub.id,{items,proration_behavior:'always_invoice',metadata:{...(sub.metadata??{}),prospectos_interval:'year'}},`prospectos-watch-annual-${sub.id}`);
 return {status:200,body:{switched:true}};
}
