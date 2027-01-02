import {CHECKOUT_TO_DB,type CheckoutPlan,type PaidDbPlan} from '../../domain/plans.ts';
import {WATCH_REGIONS,type BillingInterval,type WatchPriceKey} from '../../domain/billing-catalog.ts';
// Billing configuration, read on the server only. No value read here is ever returned to the browser.
//
// Locks, all fail-closed:
//  - the key must be a Stripe secret/restricted key; its prefix tells TEST from LIVE;
//  - a TEST key is refused on the production deployment (VERCEL_ENV=production): the sandbox can never be
//    reached from Production; a LIVE key is refused everywhere unless BILLING_ALLOW_LIVE=true, and never
//    outside production;
//  - self-service checkout additionally needs BILLING_ENABLED=true (off by default: unset in Production today);
//  - the self-service watch (veille en libre-service, 090) additionally needs WATCH_CHECKOUT_ENABLED=true (off by default:
//    owner decision, 14 Dec. 2026 — not opened in Production before the move to Vercel Pro);
//  - BILLING_BETA_CHECKOUT_OPEN=false closes the 49 € offer to NEW customers only (grandfathering: existing
//    subscribers keep their price, and the webhook keeps mapping it).
export type StripeMode='test'|'live';
export type BillingEnv=Record<string,string|undefined>;
export type BillingConfig={
 secretKey:string;mode:StripeMode;webhookSecret:string|null;
 prices:Record<CheckoutPlan,string|null>;yearPrices:Record<CheckoutPlan,string|null>;
 watchPrices:Record<WatchPriceKey,Record<BillingInterval,string|null>>;watchCheckoutEnabled:boolean;checkoutEnabled:boolean;betaCheckoutOpen:boolean;automaticTax:boolean;portalConfiguration:string|null;
};
const PRICE_ID=/^price_[A-Za-z0-9]+$/;
export function stripeMode(key:string|undefined):StripeMode|null{
 if(!key)return null;
 if(/^(sk|rk)_test_[A-Za-z0-9]+$/.test(key))return 'test';
 if(/^(sk|rk)_live_[A-Za-z0-9]+$/.test(key))return 'live';
 return null;
}
// null = billing unavailable on this deployment (the reason is never sent to a client).
export function billingConfig(env:BillingEnv=process.env):BillingConfig|null{
 const secretKey=env.STRIPE_SECRET_KEY;const mode=stripeMode(secretKey);
 if(!secretKey||!mode)return null;
 const production=env.VERCEL_ENV==='production';
 if(mode==='test'&&production)return null;
 if(mode==='live'&&(!production||env.BILLING_ALLOW_LIVE!=='true'))return null;
 const price=(v:string|undefined)=>v&&PRICE_ID.test(v)?v:null;
 const webhookSecret=env.STRIPE_WEBHOOK_SECRET&&/^whsec_[A-Za-z0-9]+$/.test(env.STRIPE_WEBHOOK_SECRET)?env.STRIPE_WEBHOOK_SECRET:null;
 return {
  secretKey,mode,webhookSecret,
  prices:{BETA:price(env.STRIPE_PRICE_BETA),PRO:price(env.STRIPE_PRICE_PRO),TEAM:price(env.STRIPE_PRICE_TEAM)},
  // Annual prices (owner decision, 13 Dec. 2026): same offers, billed yearly — "2 mois offerts".
  yearPrices:{BETA:price(env.STRIPE_PRICE_BETA_YEAR),PRO:price(env.STRIPE_PRICE_PRO_YEAR),TEAM:price(env.STRIPE_PRICE_TEAM_YEAR)},
  watchPrices:{
   WATCH_REGION:{month:price(env.STRIPE_PRICE_WATCH_REGION),year:price(env.STRIPE_PRICE_WATCH_REGION_YEAR)},
   WATCH_EXTRA:{month:price(env.STRIPE_PRICE_WATCH_EXTRA),year:price(env.STRIPE_PRICE_WATCH_EXTRA_YEAR)},
   WATCH_FRANCE:{month:price(env.STRIPE_PRICE_WATCH_FRANCE),year:price(env.STRIPE_PRICE_WATCH_FRANCE_YEAR)},
  },
  watchCheckoutEnabled:env.WATCH_CHECKOUT_ENABLED==='true',
  checkoutEnabled:env.BILLING_ENABLED==='true',
  betaCheckoutOpen:env.BILLING_BETA_CHECKOUT_OPEN!=='false',
  // Stays unset while the editor is under the VAT franchise scheme (legal.ts VAT_REGIME): no VAT may be charged.
  automaticTax:env.STRIPE_AUTOMATIC_TAX==='true',
  portalConfiguration:env.STRIPE_PORTAL_CONFIGURATION&&/^bpc_[A-Za-z0-9]+$/.test(env.STRIPE_PORTAL_CONFIGURATION)?env.STRIPE_PORTAL_CONFIGURATION:null,
 };
}
// Stripe price id → internal database plan. Only the configured prices map to anything; every other price
// (a typo, a price created by hand in the dashboard, a LIVE id in TEST) grants nothing.
export function planForPrice(config:Pick<BillingConfig,'prices'>&Partial<Pick<BillingConfig,'yearPrices'>>,priceId:string|null|undefined):PaidDbPlan|null{
 return planAndIntervalForPrice(config,priceId)?.plan??null;
}
// The plan AND the billing interval a configured price stands for (monthly or annual price id).
export function planAndIntervalForPrice(config:Pick<BillingConfig,'prices'>&Partial<Pick<BillingConfig,'yearPrices'>>,priceId:string|null|undefined):{plan:PaidDbPlan;checkout:CheckoutPlan;interval:BillingInterval}|null{
 if(!priceId)return null;
 for(const plan of ['BETA','PRO','TEAM'] as const){
  if(config.prices[plan]===priceId)return {plan:CHECKOUT_TO_DB[plan],checkout:plan,interval:'month'};
  if(config.yearPrices?.[plan]===priceId)return {plan:CHECKOUT_TO_DB[plan],checkout:plan,interval:'year'};
 }
 return null;
}
// The watch price a configured price id stands for, and its interval. Any other price is not a watch line.
export function watchPriceFor(config:Pick<BillingConfig,'watchPrices'>,priceId:string|null|undefined):{key:WatchPriceKey;interval:BillingInterval}|null{
 if(!priceId)return null;
 for(const key of ['WATCH_REGION','WATCH_EXTRA','WATCH_FRANCE'] as const)for(const interval of ['month','year'] as const)
  if(config.watchPrices[key][interval]===priceId)return {key,interval};
 return null;
}
// What the account page may know: which offers can be bought here. Booleans only.
export function checkoutAvailability(config:BillingConfig|null){
 const ready=!!config&&config.checkoutEnabled;
 const watchReady=ready&&config!.watchCheckoutEnabled;
 // Metropolitan France is on quote (owner decision, 2 Jan. 2027): no price of its own is needed to sell the regions.
 const watchPrices=(i:BillingInterval)=>watchReady&&!!config!.watchPrices.WATCH_REGION[i]&&!!config!.watchPrices.WATCH_EXTRA[i];
 return {BETA:ready&&!!config!.prices.BETA&&config!.betaCheckoutOpen,PRO:ready&&!!config!.prices.PRO,TEAM:ready&&!!config!.prices.TEAM,portal:!!config,
  // Annual offers (owner decision, 13 Dec. 2026) and the self-service watch (090): booleans only, like the rest.
  year:{BETA:ready&&!!config!.yearPrices.BETA&&config!.betaCheckoutOpen,PRO:ready&&!!config!.yearPrices.PRO,TEAM:ready&&!!config!.yearPrices.TEAM},
  watch:{month:watchPrices('month'),year:watchPrices('year')}};
}

// Owner decision (21 Dec. 2026): WATCH_TEST_OPEN_REGIONS (region codes or names, comma-separated) adds regions to the
// sale list (server only: it reads the Stripe key's mode, never its value) for a Stripe TEST run on a Preview only. Ignored in Production (VERCEL_ENV) and whenever the Stripe key is a
// real one (sk_live_ / rk_live_) or missing: a real payment can never reach a region outside SALE_OPEN_REGIONS.
export function watchTestOpenRegions(env:Record<string,string|undefined>):string[]{
 const raw=env.WATCH_TEST_OPEN_REGIONS;
 if(!raw)return [];
 if(env.VERCEL_ENV==='production')return [];
 if(stripeMode(env.STRIPE_SECRET_KEY)!=='test')return [];
 const wanted=raw.split(',').map(x=>x.trim()).filter(Boolean);
 return WATCH_REGIONS.filter(r=>wanted.includes(r.code)||wanted.includes(r.name)).map(r=>r.code);
}
