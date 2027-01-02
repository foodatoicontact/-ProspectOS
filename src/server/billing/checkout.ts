import {z} from 'zod';
import {TEAM_PRICING,type CheckoutPlan} from '../../domain/plans.ts';
import {planUnitAmount,teamTiers,type BillingInterval} from '../../domain/billing-catalog.ts';
import {INVOICE_FOOTER} from '../../domain/invoice.ts';
import type {BillingConfig} from './config.ts';
import type {StripeApi,StripePrice} from './stripe-client.ts';
import type {BillingStore} from './store.ts';
// Self-service subscription (Stripe Checkout, hosted by Stripe — no card form in ProspectOS) and the Stripe
// Customer Portal. The browser only ever says WHICH offer (BETA, PRO or TEAM); the server decides the price id,
// checks that this price really is 49 € / 99 € per month, or the Équipe tiers, in EUR, and uses the customer it
// linked itself. For TEAM the number of accounts is chosen on the Stripe page, within 2–5 set by the server.
// Paying on the Stripe page grants nothing by itself: the plan is granted by the webhook (webhook.ts).
export type BillingResult={status:number;body:Record<string,unknown>};
// partnerOf: the partner programme (052), only when its flag is on — the referring partner, copied into the Stripe metadata.
export type BillingDeps={config:BillingConfig|null;stripe:StripeApi;store:BillingStore;log?:(message:string)=>void;partnerOf?:(userId:string)=>Promise<string|null>;
 // companyKnown: the user already pays for a watch, whose company they confirmed (src/domain/company.ts).
 companyKnown?:(userId:string)=>Promise<boolean>};
// Strict: a price_id, amount, currency, customer_id or any other key is refused, never ignored silently.
// interval: 'month' (default, unchanged) or 'year' (owner decision, 13 Dec. 2026). The browser never names a price.
const CheckoutBody=z.object({plan:z.string(),interval:z.enum(['month','year']).optional()}).strict();
const PortalBody=z.object({}).strict();
// A subscription in one of these states already covers (or still bills) the account: manage it in the portal.
const BLOCKING=new Set(['active','trialing','past_due','unpaid','paused']);
const fail=(status:number,code:string,error:string):BillingResult=>({status,body:{error,code}});

// ProspectOS Équipe: exactly two graduated tiers — up to `includedSeats` for the flat base amount, then
// `extraSeatAmount` per account. Any other shape (volume tiers, another amount or bound) is not the offer.
export function teamTiersMatch(price:Pick<StripePrice,'billing_scheme'|'tiers_mode'|'tiers'>,interval:BillingInterval='month'):boolean{
 const t=price.tiers;const e=teamTiers(interval);
 return price.billing_scheme==='tiered'&&price.tiers_mode==='graduated'&&Array.isArray(t)&&t.length===2
  &&t[0].up_to===TEAM_PRICING.includedSeats&&t[0].flat_amount===e.baseAmount&&!t[0].unit_amount
  &&t[1].up_to===null&&!t[1].flat_amount&&t[1].unit_amount===e.extraSeatAmount;
}
// A recurring EUR price billed every month or every year (never every 3 months, never a one-off), in the deployment's mode.
export function recurringMatches(price:StripePrice,interval:BillingInterval,mode:BillingConfig['mode']):boolean{
 return price.active===true&&price.type==='recurring'&&price.recurring?.interval===interval&&price.recurring.interval_count===1&&price.livemode===(mode==='live')&&price.currency==='eur';
}
export function priceMatches(price:StripePrice,plan:CheckoutPlan,mode:BillingConfig['mode'],interval:BillingInterval='month'):boolean{
 if(!recurringMatches(price,interval,mode))return false;
 if(plan==='TEAM')return teamTiersMatch(price,interval);
 return price.billing_scheme!=='tiered'&&price.unit_amount===planUnitAmount(plan,interval);
}

export async function startCheckout(input:{userId:string;email:string|null;body:unknown;origin:string;now?:number},deps:BillingDeps):Promise<BillingResult>{
 const parsed=CheckoutBody.safeParse(input.body);
 if(!parsed.success)return fail(400,'INVALID_CHECKOUT_REQUEST','Offre invalide.');
 const plan=parsed.data.plan;const interval:BillingInterval=parsed.data.interval??'month';
 if(plan==='ENTERPRISE')return fail(400,'ENTERPRISE_QUOTE_ONLY','Les configurations spécifiques sont sur devis : écrivez-nous à contact@prospectos.fr.');
 if(plan!=='BETA'&&plan!=='PRO'&&plan!=='TEAM')return fail(400,'INVALID_CHECKOUT_REQUEST','Offre invalide.');
 const {config,stripe,store}=deps;
 if(!config||!config.checkoutEnabled)return fail(503,'BILLING_UNAVAILABLE','Le paiement en ligne n’est pas disponible pour le moment.');
 if(plan==='BETA'&&!config.betaCheckoutOpen)return fail(409,'BETA_OFFER_CLOSED','L’offre ProspectOS Solo n’est plus proposée aux nouveaux abonnés.');
 const priceId=interval==='year'?config.yearPrices[plan]:config.prices[plan];
 if(!priceId)return fail(503,'BILLING_UNAVAILABLE','Le paiement en ligne n’est pas disponible pour le moment.');
 const price=await stripe.retrievePrice(priceId,plan==='TEAM');
 if(!priceMatches(price,plan,config.mode,interval)){deps.log?.(`billing: configured ${plan} ${interval} price does not match the offer`);return fail(503,'BILLING_UNAVAILABLE','Le paiement en ligne n’est pas disponible pour le moment.')}
 const account=await store.getAccount(input.userId);
 if(account?.subscription_status&&BLOCKING.has(account.subscription_status))return fail(409,'SUBSCRIPTION_EXISTS','Vous avez déjà un abonnement. Gérez-le depuis « Gérer mon abonnement ».');
 // One Stripe customer per user, even for two checkouts started at the same moment: the idempotency key makes
 // Stripe return the same customer, and link_stripe_customer keeps the first one stored.
 const partnerId=deps.partnerOf?await deps.partnerOf(input.userId):null;
 const customerId=account?.stripe_customer_id??await store.linkCustomer(input.userId,(await stripe.createCustomer({email:input.email,userId:input.userId,...(partnerId?{partnerId}:{})},`prospectos-customer-${input.userId}`)).id);
 // A customer of before gets the seller's text on the invoices to come (a new one is created with it).
 if(account?.stripe_customer_id)await stripe.updateCustomer?.(customerId,{invoice_settings:{footer:INVOICE_FOOTER}});
 // An existing customer gets the partner id too (best effort: the commission is decided by the database, not by this field).
 if(partnerId&&account?.stripe_customer_id&&stripe.updateCustomerMetadata)await stripe.updateCustomerMetadata(customerId,{prospectos_partner_id:partnerId}).catch(()=>deps.log?.('billing: partner metadata not copied to the customer'));
 const metadata={prospectos_user_id:input.userId,prospectos_plan:plan,...(interval==='year'?{prospectos_interval:'year'}:{}),...(partnerId?{prospectos_partner_id:partnerId}:{})};
 // Asked again on the Stripe page, another name would go on the invoices of the watch, beside its SIREN.
 const known=await deps.companyKnown?.(input.userId).catch(()=>false)??false;
 // Same user + offer within 5 minutes (double click, retry) → Stripe returns the same session.
 const bucket=Math.floor((input.now??Date.now())/300000);
 const session=await stripe.createCheckoutSession({
  mode:'subscription',customer:customerId,client_reference_id:input.userId,
  line_items:[plan==='TEAM'
   ?{price:priceId,quantity:TEAM_PRICING.minSeats,adjustable_quantity:{enabled:true,minimum:TEAM_PRICING.minSeats,maximum:TEAM_PRICING.maxSeats}}
   :{price:priceId,quantity:1}],
  success_url:`${input.origin}/?billing=success`,cancel_url:`${input.origin}/?billing=cancel`,
  metadata,subscription_data:{metadata},
  // B2B invoicing data collected by Stripe: company name, billing address, VAT number.
  billing_address_collection:'required',...(known?{customer_update:{address:'auto'}}:{tax_id_collection:{enabled:true},customer_update:{name:'auto',address:'auto'}}),
  // Always in euros (owner decision, 28 Dec. 2026), whatever the Stripe account says.
  adaptive_pricing:{enabled:false},
  allow_promotion_codes:false,
  ...(config.automaticTax?{automatic_tax:{enabled:true}}:{}),
 },`prospectos-checkout-${input.userId}-${plan}${interval==='year'?'-year':''}${known?'-known':''}-${bucket}`);
 if(!session.url||!/^https:\/\/checkout\.stripe\.com\//.test(session.url))throw Error('STRIPE_REQUEST_FAILED');
 return {status:200,body:{url:session.url}};
}

export async function openPortal(input:{userId:string;body:unknown;origin:string},deps:BillingDeps):Promise<BillingResult>{
 if(!PortalBody.safeParse(input.body??{}).success)return fail(400,'INVALID_PORTAL_REQUEST','Requête invalide.');
 if(!deps.config)return fail(503,'BILLING_UNAVAILABLE','Le paiement en ligne n’est pas disponible pour le moment.');
 // The customer is the one linked to the authenticated user — never an id sent by the browser.
 const account=await deps.store.getAccount(input.userId);
 if(!account)return fail(404,'NO_BILLING_ACCOUNT','Aucun abonnement associé à ce compte.');
 const session=await deps.stripe.createPortalSession({
  customer:account.stripe_customer_id,return_url:`${input.origin}/?billing=portal`,
  ...(deps.config.portalConfiguration?{configuration:deps.config.portalConfiguration}:{}),
 });
 if(!session.url||!/^https:\/\/billing\.stripe\.com\//.test(session.url))throw Error('STRIPE_REQUEST_FAILED');
 return {status:200,body:{url:session.url}};
}
