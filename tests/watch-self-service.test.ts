// Veille en libre-service (migration 095; owner decisions, 12-14 Dec. 2026) — server logic with a fake Stripe API:
// the catalogue, what the browser may send, which lines the server charges, what the webhook does with a watch
// subscription (never a Solo/Pro plan), the partner commission on a watch invoice, monthly → annual, the Monday list.
// The database side (membership, activation, RLS, exclusions 068) is proven in tests/watch-self-service-db.mjs.
import test from 'node:test';
import assert from 'node:assert/strict';
import {readFile} from 'node:fs/promises';
import {billingConfig,checkoutAvailability,watchTestOpenRegions} from '../src/server/billing/config.ts';
import {startWatchCheckout,watchSubscriptionShape,switchWatchToAnnual,isWatchSubscription,type WatchStore,type WatchRecord} from '../src/server/billing/watch.ts';
import {handleStripeWebhook} from '../src/server/billing/webhook.ts';
import {signPayload} from '../src/server/billing/signature.ts';
import {StripeRequestError,type StripeApi,type StripePrice,type StripeSubscription} from '../src/server/billing/stripe-client.ts';
import type {BillingStore} from '../src/server/billing/store.ts';
import {WATCH_PRICES,watchLines,watchAmount,watchWeeklyLimit,WATCH_FRANCE_SUGGESTED_FROM,WATCH_REGIONS,FRANCE_REGIONS,FRANCE_DEPARTMENTS,regionDepartments,franceQuote,franceCompared,ANNUAL_BADGE,planUnitAmount,teamTiers,coveredRegions,franceCovered,scopeCovered} from '../src/domain/billing-catalog.ts';
import {openCoverage,regionOpen,scopeOpen,ratesFrom,NO_COVERAGE,type Rates,sellableCoverage,saleOpenCodes} from '../src/domain/watch-coverage.ts';
import {loadWatchCoverage,runCoverageCheck,COVERAGE_MAX_AGE_MINUTES,coverageStaleness,runCoverageFreshnessCheck,COVERAGE_STALE_HOURS} from '../src/watch/coverage.ts';
import {eventSummary} from '../src/cockpit/model.ts';
import {watchQuery,toItem,deliveryCsv,deliveryPdf,mondayOf} from '../src/watch/model.ts';
import {runWatchPrepare,runWatchRemind,watchDeliveryDirect} from '../src/watch/run.ts';

const read=(p:string)=>readFile(new URL(p,import.meta.url),'utf8');
const KEY=['sk','test','unitfake000'].join('_');
const WHSEC=['whsec','unitfake000'].join('_');
const WATCH_ENV={STRIPE_PRICE_WATCH_REGION:'price_wrm',STRIPE_PRICE_WATCH_REGION_YEAR:'price_wry',STRIPE_PRICE_WATCH_EXTRA:'price_wem',
 STRIPE_PRICE_WATCH_EXTRA_YEAR:'price_wey',STRIPE_PRICE_WATCH_FRANCE:'price_wfm',STRIPE_PRICE_WATCH_FRANCE_YEAR:'price_wfy'};
const ENV={STRIPE_SECRET_KEY:KEY,STRIPE_WEBHOOK_SECRET:WHSEC,STRIPE_PRICE_BETA:'price_beta49',STRIPE_PRICE_PRO:'price_pro99',BILLING_ENABLED:'true',
 VERCEL_ENV:'preview',WATCH_CHECKOUT_ENABLED:'true',...WATCH_ENV};
const config=billingConfig(ENV)!;
const USER='00000000-0000-4000-8000-000000000001';
const ORG='00000000-0000-4000-8000-0000000000aa';
const WATCH_ID='00000000-0000-4000-8000-0000000000bb';
const price=(id:string,unit:number,interval:'month'|'year'='month',over:Partial<StripePrice>={}):StripePrice=>({id,active:true,currency:'eur',unit_amount:unit,livemode:false,recurring:{interval,interval_count:1},type:'recurring',...over});
const PRICES:Record<string,StripePrice>={
 price_wrm:price('price_wrm',17900),price_wem:price('price_wem',6000),price_wfm:price('price_wfm',59900),
 price_wry:price('price_wry',179000,'year'),price_wey:price('price_wey',60000,'year'),price_wfy:price('price_wfy',599000,'year'),
};
function fakeStripe(prices=PRICES,subs:Record<string,StripeSubscription>={},invoices:Record<string,any>={}){
 const calls:any[]=[];
 const api:any={
  retrievePrice:async(id:string)=>{calls.push(['price',id]);const p=prices[id];if(!p)throw Error('STRIPE_REQUEST_FAILED');return p},
  createCustomer:async(params:any,key:string)=>{calls.push(['customer',params,key]);return {id:'cus_new'}},
  createCheckoutSession:async(params:any,key:string)=>{calls.push(['session',params,key]);return {id:'cs_test_1',url:'https://checkout.stripe.com/c/pay/cs_test_1'}},
  createPortalSession:async()=>({url:'https://billing.stripe.com/p/session/test_1'}),
  retrieveSubscription:async(id:string)=>{calls.push(['subscription',id]);const s=subs[id];if(!s)throw Error('STRIPE_REQUEST_FAILED');return s},
  updateSubscription:async(id:string,params:any,key:string)=>{calls.push(['update',id,params,key]);return {id}},
  retrieveInvoice:async(id:string)=>{calls.push(['invoice',id]);return invoices[id]},
  retrieveCharge:async()=>{throw Error('unused')},invoiceForPaymentIntent:async()=>null,updateCustomerMetadata:async()=>({}),
  updateCustomer:async(id:string,params:any)=>{calls.push(['company',id,params]);return {id}},
 };
 return {api:api as StripeApi&Record<string,any>,calls};
}
function fakeBillingStore(customer:string|null='cus_x'){
 const applied:any[]=[];
 const store:BillingStore={
  getAccount:async u=>customer?{user_id:u,stripe_customer_id:customer,stripe_subscription_id:null,stripe_price_id:null,plan:null,subscription_status:null,current_period_start:null,current_period_end:null,cancel_at_period_end:false}:null,
  linkCustomer:async(_u,c)=>c,
  applyState:async s=>{applied.push(s);return {outcome:'granted',user_id:USER}},
 };
 return {store,applied};
}
function fakeWatchStore(o:{exists?:boolean;forbidden?:boolean;live?:WatchRecord|null}={}){
 const intents:any[]=[];
 const watch:WatchStore={
  createIntent:async i=>{intents.push(i);if(o.forbidden)throw Error('Organization access required');if(o.exists)throw Error('watch_exists');return {id:WATCH_ID}},
  liveWatch:async()=>o.live??null,
 };
 return {watch,intents};
}
// The company to invoice (owner decision, 28 Dec. 2026): a number with a valid key, an invented name.
const COMPANY={siren:'123456782',name:'Exemple Services'};
const body=(over:Record<string,unknown>={})=>({organization_id:ORG,scope:'REGIONS',regions:['11'],trade_key:'securite-incendie',interval:'month',company:COMPANY,...over});
// Every department read by default (the tests of the lines); the coverage tests narrow it.
const ALL_READ=WATCH_REGIONS.flatMap(r=>regionDepartments(r.code));
// Every listed department fully re-read, unless a test gives its own measure (migration 096).
const fullRates=(deps:readonly string[]):Rates=>Object.fromEntries(deps.map(d=>[d,{events:10,read:10}]));
async function checkout(b:unknown,o:{env?:Record<string,string>;stripe?:ReturnType<typeof fakeStripe>;watch?:ReturnType<typeof fakeWatchStore>;covered?:readonly string[];rates?:Rates;coverageFails?:boolean;sale?:{saleOpen?:readonly string[];testOpen?:readonly string[]}}={}){
 const stripe=o.stripe??fakeStripe();const watch=o.watch??fakeWatchStore();const billing=fakeBillingStore();
 const r=await startWatchCheckout({userId:USER,email:'client@example.test',body:b,origin:'https://preview.example.test'},
  {config:o.env?billingConfig(o.env):config,stripe:stripe.api,store:billing.store,watch:watch.watch,
   coverage:async()=>{if(o.coverageFails)throw Error('DATABASE_REQUEST_FAILED');const listed=o.covered??ALL_READ;const c=openCoverage(listed,o.rates??fullRates(listed));return o.sale?sellableCoverage(c,o.sale):c}});
 return {r,stripe,watch,billing};
}

// ---------------------------------------------------------------- catalogue
test('catalogue — the validated prices, monthly and annual (2 mois offerts)',()=>{
 // Owner decision (2 Jan. 2027): « France métropolitaine » from 599 € a month and 5 990 € a year, on quote.
 assert.deepEqual(WATCH_PRICES,{WATCH_REGION:{month:17900,year:179000},WATCH_EXTRA:{month:6000,year:60000},WATCH_FRANCE:{month:59900,year:599000}});
 assert.equal(planUnitAmount('BETA','year'),49000);assert.equal(planUnitAmount('PRO','year'),99000);
 assert.deepEqual(teamTiers('year'),{baseAmount:179000,extraSeatAmount:60000});
 assert.equal(ANNUAL_BADGE,'2 mois offerts');
 for(const k of Object.keys(WATCH_PRICES) as (keyof typeof WATCH_PRICES)[])assert.equal(WATCH_PRICES[k].year,WATCH_PRICES[k].month*10,`${k}: 12 mois pour le prix de 10`);
 assert.equal(WATCH_REGIONS.length,18);
});
test('catalogue — lines built from the regions: 1 region, 3 regions (1 + 2 extra), whole of France',()=>{
 assert.deepEqual(watchLines({scope:'REGIONS',regions:['11']}),[{key:'WATCH_REGION',quantity:1}]);
 assert.deepEqual(watchLines({scope:'REGIONS',regions:['11','28','52']}),[{key:'WATCH_REGION',quantity:1},{key:'WATCH_EXTRA',quantity:2}]);
 assert.deepEqual(watchLines({scope:'FRANCE'}),[{key:'WATCH_FRANCE',quantity:1}]);
 assert.equal(watchAmount({scope:'REGIONS',regions:['11','28','52']},'month'),29900);
 assert.equal(watchAmount({scope:'REGIONS',regions:['11','28','52']},'year'),299000);
});
test('catalogue — metropolitan France is suggested from 8 regions, monthly and annual, never « moins cher » at the same price',()=>{
 assert.equal(WATCH_FRANCE_SUGGESTED_FROM,8);
 const regions=(n:number)=>WATCH_REGIONS.slice(0,n).map(r=>r.code);
 for(const i of ['month','year'] as const){
  const at=(n:number)=>watchAmount({scope:'REGIONS',regions:regions(n)},i),france=watchAmount({scope:'FRANCE'},i);
  assert.ok(at(7)<france,`${i}: 7 regions stay cheaper`);assert.equal(at(8),france,`${i}: 8 regions, the same price`);assert.ok(at(9)>france,`${i}: from 9 regions France is cheaper`);
  assert.deepEqual([0,1,5,7,8,9,13].map(n=>franceCompared(n,i)),[null,null,null,null,'le même prix','moins cher','moins cher']);
 }
});
test('catalogue — weekly volume: 50 per region, 150 for the whole of France',()=>{
 assert.equal(watchWeeklyLimit({scope:'REGIONS',regions:['11']}),50);
 assert.equal(watchWeeklyLimit({scope:'REGIONS',regions:['11','28']}),100);
 assert.equal(watchWeeklyLimit({scope:'FRANCE'}),400);assert.equal(watchWeeklyLimit({scope:'FRANCE'}),watchWeeklyLimit({scope:'REGIONS',regions:WATCH_REGIONS.slice(0,8).map(r=>r.code)}),'as many as 8 regions');
});

// ---------------------------------------------------------------- checkout
test('checkout — closed without WATCH_CHECKOUT_ENABLED (Production until the owner confirms Vercel Pro)',async()=>{
 const {WATCH_CHECKOUT_ENABLED:_,...off}=ENV;
 const {r,stripe,watch}=await checkout(body(),{env:off});
 assert.equal(r.status,503);assert.equal(r.body.code,'WATCH_CHECKOUT_UNAVAILABLE');
 assert.equal(stripe.calls.length,0);assert.equal(watch.intents.length,0);
 assert.deepEqual(checkoutAvailability(billingConfig(off)).watch,{month:false,year:false});
 assert.deepEqual(checkoutAvailability(config).watch,{month:true,year:true});
});
test('checkout — the browser never names a price, an amount or a quantity (strict body)',async()=>{
 for(const extra of [{price:'price_wfm'},{amount:100},{quantity:1},{lines:[]},{regions_count:1}]){
  const {r,stripe}=await checkout(body(extra));
  assert.equal(r.status,400,JSON.stringify(extra));assert.equal(stripe.calls.length,0);
 }
 for(const bad of [body({regions:[]}),body({regions:['99']}),body({regions:['11','11']}),body({trade_key:'gestion-patrimoine'}),body({trade_key:'inconnu'}),body({interval:'week'})]){
  const {r}=await checkout(bad);assert.equal(r.status,400,JSON.stringify(bad));
 }
});
test('checkout — server-built lines: 1 region, 3 regions (REGION ×1 + EXTRA ×2), whole of France, monthly and annual',async()=>{
 const one=await checkout(body());
 assert.equal(one.r.status,200);
 const s1=one.stripe.calls.find(c=>c[0]==='session');
 assert.deepEqual(s1[1].line_items,[{price:'price_wrm',quantity:1}]);
 assert.equal(s1[1].mode,'subscription');
 assert.equal(JSON.stringify(s1[1]).includes('adjustable_quantity'),false,'the number of regions is never adjustable on Stripe');
 assert.equal(s1[1].metadata.prospectos_kind,'watch');assert.equal(s1[1].subscription_data.metadata.prospectos_watch_id,WATCH_ID);
 assert.equal(s1[2],`prospectos-watch-${WATCH_ID}`);
 assert.equal(s1[1].success_url,'https://preview.example.test/veille?souscription=ok');
 const three=await checkout(body({regions:['52','11','28'],interval:'year'}));
 assert.deepEqual(three.stripe.calls.find(c=>c[0]==='session')[1].line_items,[{price:'price_wry',quantity:1},{price:'price_wey',quantity:2}]);
 assert.deepEqual(three.watch.intents[0].regions,['11','28','52'],'regions stored sorted');
 // Owner decision (2 Jan. 2027): metropolitan France is on quote. Never paid online, even with every region read, open and priced.
 for(const interval of ['month','year']){const fr=await checkout(body({scope:'FRANCE',regions:[],interval}));
  assert.equal(fr.r.status,400);assert.equal(fr.r.body.code,'WATCH_FRANCE_ON_QUOTE');assert.match(String(fr.r.body.error),/^Toute la France métropolitaine, à partir de 599\s€ par mois : parlons-en/);
  assert.equal(fr.stripe.calls.length,0,'no price read, no customer, no payment page');assert.equal(fr.watch.intents.length,0,'nothing stored')}
});
test('checkout — every price is re-read: a wrong amount, currency or interval sells nothing',async()=>{
 for(const bad of [price('price_wrm',17800),price('price_wrm',17900,'month',{currency:'usd'}),price('price_wrm',17900,'year'),price('price_wrm',17900,'month',{livemode:true}),price('price_wrm',17900,'month',{active:false})]){
  const {r,stripe,watch}=await checkout(body(),{stripe:fakeStripe({...PRICES,price_wrm:bad})});
  assert.equal(r.status,503);assert.equal(stripe.calls.some(c=>c[0]==='session'),false);assert.equal(watch.intents.length,0,'nothing stored before the prices are checked');
 }
});
test('checkout — an organization that already has a watch gets 409; a non-member gets 403',async()=>{
 const ex=await checkout(body(),{watch:fakeWatchStore({exists:true})});
 assert.equal(ex.r.status,409);assert.equal(ex.r.body.code,'WATCH_EXISTS');assert.equal(ex.stripe.calls.some(c=>c[0]==='session'),false);
 const nm=await checkout(body(),{watch:fakeWatchStore({forbidden:true})});
 assert.equal(nm.r.status,403);
});

// ---------------------------------------------------------------- coverage (owner decision, 14 Dec. 2026)
const IDF=['75','77','78','91','92','93','94','95'];
test('coverage — a region is offered only when all its departments are read; France only when every department is',()=>{
 assert.deepEqual(coveredRegions(IDF),['11']);
 assert.deepEqual(coveredRegions(IDF.slice(0,7)),[],'one Île-de-France department missing: the region is not offered');
 assert.deepEqual(coveredRegions([...IDF,'14','27','50','61']),['11'],'Normandie needs its 5 departments');
 assert.equal(franceCovered(IDF),false);assert.equal(franceCovered(FRANCE_DEPARTMENTS()),true);assert.equal(franceCovered(FRANCE_DEPARTMENTS().filter(d=>d!=='2A')),false,'Corsica is part of it');
 assert.equal(FRANCE_REGIONS.length,13);assert.equal(FRANCE_DEPARTMENTS().length,96);assert.ok(!FRANCE_DEPARTMENTS().some(d=>d.startsWith('97')),'never the overseas departments');
 assert.equal(scopeCovered({scope:'REGIONS',regions:['11','28']},IDF),false,'one region not read is enough to refuse');
});
test('coverage — the server refuses a zone that is not read, even when the request is forged',async()=>{
 const ok=await checkout(body({regions:['11']}),{covered:IDF});
 assert.equal(ok.r.status,200);
 for(const b of [body({regions:['28']}),body({regions:['11','28']})]){
  const {r,stripe,watch}=await checkout(b,{covered:IDF});
  assert.equal(r.status,400,JSON.stringify(b));assert.equal(r.body.code,'WATCH_ZONE_NOT_COVERED');
  assert.equal(stripe.calls.length,0,'no price read, no session');assert.equal(watch.intents.length,0,'nothing stored');
 }
 const none=await checkout(body(),{covered:[]});
 assert.equal(none.r.status,400,'no department read: nothing is sold online');
});
test('coverage — « Votre veille » offers the regions open today only; metropolitan France is one link to the quote form',async()=>{
 const ui=await read('../src/ui/v2/watch/WatchApp.tsx');
 // Owner request (28 Dec. 2026, new style): the regions not open yet are named on one line, « Bientôt », with the quote link, never a box to tick.
 // Owner request (2 Jan. 2027): « Bientôt » names only the regions whose reading has begun; everything else, overseas and Corsica
 // included, is one sentence: « Autre zone : demandez un devis ».
 assert.match(ui,/Bientôt : \{soon\.map\(r=>r\.name\)\.join\(', '\)\}\./);assert.match(ui,/<a className="pos-textlink" href="\/demande-veille">Autre zone : demandez un devis<\/a>/);
 const {soonRegions}=await import('../src/domain/watch-coverage.ts');
 assert.deepEqual(soonRegions([...IDF,'59','2A','2B'],['11']),['32'],'begun and not open; never Corsica');
 assert.deepEqual(soonRegions([],[]),[],'nothing read: nothing promised');
 assert.deepEqual(soonRegions(['974','2a'],[]),['04'],'an overseas region is named only once it is read');
 assert.match(ui,/WATCH_REGIONS\.filter\(r=>covered\.has\(r\.code\)\)\.map\(r=><label/,'only an open region can be ticked');
 // Owner decision (2 Jan. 2027): metropolitan France is on quote: no box to tick, one link, the same words everywhere.
 assert.ok(ui.includes('href={WATCH_FRANCE_QUOTE_HREF}>{franceQuote(interval)}</a>')&&!/setFrance|france_available|France entière/.test(ui));
 assert.match(ui,/\{france&&<p>Avec \{regions\.length\} régions, toute la \{WATCH_FRANCE_NAME\} peut vous coûter \{france\}\.<\/p>\}/);
 assert.equal(franceQuote().replace(/\s/g,' '),'Toute la France métropolitaine, à partir de 599 € par mois : parlons-en');
 assert.equal(franceQuote('year').replace(/\s/g,' '),'Toute la France métropolitaine, à partir de 5 990 € par an : parlons-en');
 for(const f of ['../src/components/PricingOffers.tsx','../app/veille-entreprises/page.tsx'])assert.match(await read(f),/<a href=\{WATCH_FRANCE_QUOTE_HREF\}>\{franceQuote\((i)?\)\}<\/a>/,f);
 // The quote form then says so by itself; any other value of the address is ignored.
 assert.match(await read('../src/components/WatchRequestForm.tsx'),/if\(q\.get\('zone'\)==='france-metropolitaine'\)setMessage\('Toute la France métropolitaine\.'\)/);
 assert.match(ui,/filter\(r=>covered\.has\(r\)\)/,'a prefilled region outside the coverage is dropped');
 const api=await read('../src/watch/api.ts');
 assert.match(api,/covered_regions:c\.regions,soon_regions:soonRegions\(deps\.reading\(\),c\.regions\)\}/);
 assert.match(api,/deps\.coverage\(\)\.catch\(\(\)=>NO_COVERAGE\)/,'a failed measure shows nothing open');
 const route=await read('../app/api/v1/[...path]/route.ts');
 assert.match(route,/const watchCoverage=\(\)=>loadWatchCoverage\(createAdminClient,enrichDepartments\(process\.env\)\)/,'the same departments as the collection, the measured rates');
 assert.match(route,/coverage:watchCoverage,company:watchCompany\}\)\}/,'the checkout checks the same coverage as the screen');
 assert.match(route,/coverage:watchCoverage,/);
});

// ---------------------------------------------------------------- measured coverage (owner decision, 14 Dec. 2026, migration 096)
const NORMANDIE=['14','27','50','61','76'];
const rate=(read:number,events=100)=>({events,read});
test('measured coverage — a listed region opens only at ≥ 80 % re-read over 14 days and no department under 70 %',()=>{
 const listed=[...IDF,...NORMANDIE];
 const base:Rates={...fullRates(IDF),'14':rate(85),'27':rate(82),'50':rate(80),'61':rate(75),'76':rate(90)};
 assert.deepEqual(openCoverage(listed,base).regions,['11','28'],'Normandie at 82 %, lowest 75 %: open');
 assert.deepEqual(openCoverage(listed,{...base,'61':rate(69)}).regions,['11'],'one department under 70 %: closed');
 assert.deepEqual(openCoverage(listed,{...base,'14':rate(72),'27':rate(72),'50':rate(72),'61':rate(72),'76':rate(80)}).regions,['11'],'region under 80 %: closed');
 assert.equal(regionOpen('28',{...base,'61':rate(0,0)}),true,'a department with no event that fortnight does not block');
 assert.equal(regionOpen('28',{}),false,'nothing measured: not open');
 assert.deepEqual(openCoverage(IDF,base).regions,['11'],'measured but not listed: Normandie stays closed');
 assert.deepEqual(openCoverage([...IDF,'14','27','50','61'],base).regions,['11'],'one department not listed: closed whatever the rate');
 assert.equal(openCoverage(FRANCE_DEPARTMENTS(),fullRates(FRANCE_DEPARTMENTS())).france,true);
 assert.equal(openCoverage(FRANCE_DEPARTMENTS(),{...fullRates(FRANCE_DEPARTMENTS()),'2A':rate(10)}).france,false,'France needs every region open');
 assert.equal(scopeOpen({scope:'REGIONS',regions:['11','28']},{regions:['11'],france:false}),false);
});
test('measured coverage — the database answer is read defensively',()=>{
 assert.deepEqual(ratesFrom({rates:{'75':{events:10,read:12},'XX':{events:1,read:1},'92':{events:-3,read:'a'},'2A':{events:4,read:3}}}),
  {'75':{events:10,read:10},'92':{events:0,read:0},'2A':{events:4,read:3}},'read capped at events; bad codes and values dropped');
 assert.deepEqual(ratesFrom(null),{});assert.deepEqual(ratesFrom({rates:[1]}),{});
});
test('measured coverage — the server refuses a listed region below the threshold, and refuses everything when the measure fails',async()=>{
 const listed=[...IDF,...NORMANDIE];const low:Rates={...fullRates(listed),'61':rate(50)};
 const ok=await checkout(body({regions:['11']}),{covered:listed,rates:low});assert.equal(ok.r.status,200);
 const {r,stripe,watch}=await checkout(body({regions:['28']}),{covered:listed,rates:low});
 assert.equal(r.status,400);assert.equal(r.body.code,'WATCH_ZONE_NOT_COVERED');
 assert.equal(stripe.calls.length,0);assert.equal(watch.intents.length,0);
 const failed=await checkout(body({regions:['11']}),{coverageFails:true});
 assert.equal(failed.r.status,400,'a failed measure never sells a zone');assert.equal(failed.stripe.calls.length,0);
});
test('measured coverage — computed by the database at most once an hour; any failure opens nothing',async()=>{
 const calls:unknown[][]=[];
 const admin=()=>({rpc:async(name:string,args:Record<string,unknown>)=>{calls.push([name,args]);return {data:{rates:fullRates(IDF)},error:null}}});
 assert.deepEqual(await loadWatchCoverage(admin,IDF),{regions:['11'],france:false});
 assert.deepEqual(calls,[['watch_department_rates',{p_max_age_minutes:60}]]);assert.equal(COVERAGE_MAX_AGE_MINUTES,60);
 assert.deepEqual(await loadWatchCoverage(()=>{throw Error('no service key')},IDF),NO_COVERAGE);
 assert.deepEqual(await loadWatchCoverage(()=>({rpc:async()=>({data:null,error:{message:'x'}})}),IDF),NO_COVERAGE);
 const sql=await read('../db/migrations/096_watch_coverage.sql');
 assert.match(sql,/v_row\.computed_at > now\(\) - make_interval\(mins => p_max_age_minutes\)/,'the cached measure is reused while fresh');
 assert.match(sql,/published_on between current_date - 14 and current_date - 1/,'14 days, today excluded');
 assert.match(sql,/grant execute on function public\.watch_department_rates\(integer\) to service_role;/);
 assert.doesNotMatch(sql,/watch_subscriptions/,'the measure never touches a subscription');
});
test('measured coverage — the daily check warns the administrator when a region closes, and never touches a subscription',async()=>{
 const listed=[...IDF,...NORMANDIE];const calls:unknown[][]=[];const mails:{subject:string;text:string}[]=[];
 const run=(rates:Rates,before:string[])=>runCoverageCheck({listed,notifyAdmin:async m=>{mails.push(m);return true},
  rpc:async(name,args)=>{calls.push([name,args]);return name==='watch_department_rates'?{rates}:before}});
 const closed=await run({...fullRates(listed),'61':rate(60)},['11','28']);
 assert.deepEqual(closed.closed,['28']);assert.equal(closed.alerted,true);
 assert.match(mails[0].subject,/1 région\(s\) fermée\(s\)/);
 assert.match(mails[0].text,/Normandie/);assert.match(mails[0].text,/les abonnements en cours ne changent pas/);
 assert.deepEqual(calls[0],['watch_department_rates',{p_max_age_minutes:0}],'the daily check takes a fresh measure');
 assert.deepEqual(calls[1],['watch_record_open_regions',{p_regions:['11']}]);
 assert.ok(calls.every(c=>/^watch_(department_rates|record_open_regions)$/.test(String(c[0]))),'no other call: subscriptions untouched');
 const opened=await run(fullRates(listed),['11']);assert.deepEqual(opened.opened,['28']);assert.match(mails[1].subject,/ouverte/);
 const same=await run(fullRates(listed),['11','28']);assert.equal(same.alerted,false);assert.equal(mails.length,2,'no mail when nothing changed');
 const cron=await read('../app/api/cron/watch/[step]/route.ts');
 assert.match(cron,/runCoverageCheck\(\{rpc,listed:enrichDepartments\(process\.env\),notifyAdmin\}\)/);
 const vercel=JSON.parse(await read('../vercel.json'));
 assert.deepEqual(vercel.crons.filter((c:{path:string})=>c.path==='/api/cron/watch/coverage'),[{path:'/api/cron/watch/coverage',schedule:'37 6 * * *'}],'daily, after enrich/3 (6:07 UTC)');
});

// ---------------------------------------------------------------- webhook
const sub=(over:Partial<StripeSubscription>&{lines?:[string,number][]}={}):StripeSubscription=>{
 const {lines=[['price_wrm',1]],...rest}=over;
 return {id:'sub_w1',customer:'cus_x',status:'active',livemode:false,cancel_at_period_end:false,
  metadata:{prospectos_kind:'watch',prospectos_watch_id:WATCH_ID},
  items:{data:lines.map(([p,q],i)=>({id:`si_${i}`,quantity:q,current_period_end:1799999999,price:PRICES[p]??price(p,1)}))},...rest} as unknown as StripeSubscription;
};
function signed(event:Record<string,unknown>){
 const raw=JSON.stringify({livemode:false,...event});const t=Math.floor(Date.now()/1000);
 return {raw,sig:`t=${t},v1=${signPayload(raw,WHSEC,t)}`};
}
function watchAdmin(outcome='applied',issueFails=false){
 const applied:any[]=[];const issues:any[]=[];
 return {applied,issues,deps:{store:{apply:async(i:any)=>{applied.push(i);return {outcome,status:'ACTIVE'}},
  paymentIssue:async(i:any)=>{if(issueFails)throw Error('DATABASE_REQUEST_FAILED');issues.push(i)}}}};
}
test('webhook — a watch subscription activates the watch, never a Solo/Pro/Équipe plan',async()=>{
 const stripe=fakeStripe(PRICES,{sub_w1:sub({lines:[['price_wrm',1],['price_wem',2]]})});
 const billing=fakeBillingStore();const w=watchAdmin();
 const {raw,sig}=signed({id:'evt_w1',type:'customer.subscription.created',data:{object:{id:'sub_w1'}}});
 const r=await handleStripeWebhook(raw,sig,{config,stripe:stripe.api,store:billing.store,watch:w.deps});
 assert.equal(r.status,200);assert.equal(r.body.watch,'applied');
 assert.equal(billing.applied.length,0,'apply_stripe_subscription_state is never called for a watch');
 assert.equal(w.applied.length,1);
 assert.deepEqual({france:w.applied[0].france,regionCount:w.applied[0].regionCount,interval:w.applied[0].interval,watchId:w.applied[0].watchId},
  {france:false,regionCount:3,interval:'month',watchId:WATCH_ID});
 assert.equal(isWatchSubscription({metadata:{prospectos_kind:'watch'}}),true);
 assert.equal(isWatchSubscription({metadata:{}}),false);
});
test('webhook — lines that are not exactly the catalogue are refused (invalid_lines), nothing applied',()=>{
 const ok=(lines:[string,number][])=>watchSubscriptionShape(sub({lines}),config);
 assert.deepEqual(ok([['price_wfy',1]]),{interval:'year',france:true,regionCount:0});
 assert.deepEqual(ok([['price_wry',1],['price_wey',17]]),{interval:'year',france:false,regionCount:18});
 for(const bad of [[['price_wrm',2]],[['price_wfm',2]],[['price_wrm',1],['price_wey',1]],[['price_wrm',1],['price_wfm',1]],
  [['price_wem',1]],[['price_wrm',1],['price_wem',18]],[['price_beta49',1]],[]] as [string,number][][])
  assert.equal(ok(bad),null,JSON.stringify(bad));
 const tampered=sub();(tampered.items.data[0] as any).price={...PRICES.price_wrm,unit_amount:100};
 assert.equal(watchSubscriptionShape(tampered,config),null,'an amount that is not the catalogue’s is refused');
});
test('webhook — partner commission: a watch invoice paid by an attributed client goes through the 088 calculation',async()=>{
 const invoice={id:'in_w1',status:'paid',customer:'cus_x',currency:'eur',livemode:false,amount_paid:29900,total:29900,total_excluding_tax:29900,status_transitions:{paid_at:1765700000}};
 const stripe=fakeStripe(PRICES,{sub_w1:sub({lines:[['price_wrm',1],['price_wem',2]]})},{in_w1:invoice});
 const recorded:any[]=[];
 const partners={stripe:stripe.api as any,store:{recordInvoice:async(a:any)=>{recorded.push(a);return {outcome:'recorded'}},recordRefund:async()=>({outcome:'unused'})}};
 const {raw,sig}=signed({id:'evt_inv1',type:'invoice.paid',data:{object:{id:'in_w1',subscription:'sub_w1'}}});
 const r=await handleStripeWebhook(raw,sig,{config,stripe:stripe.api,store:fakeBillingStore().store,watch:watchAdmin().deps,partners});
 assert.equal(r.status,200);assert.equal(r.body.partner,'recorded');assert.equal(r.body.watch,'applied');
 assert.deepEqual(recorded,[{eventId:'evt_inv1',invoiceId:'in_w1',customerId:'cus_x',paidAt:new Date(1765700000*1000).toISOString(),paidCents:29900,paidHtCents:29900,currency:'eur'}],
  'the same customer as the user: the database finds the partner, the 12-month window and the 30 % (052/088)');
});

// ---------------------------------------------------------------- monthly → annual
test('annual — monthly → annual moves every line to its annual price, same quantity, prorated and billed now',async()=>{
 const live:WatchRecord={id:WATCH_ID,organization_id:ORG,owner_user_id:USER,scope:'REGIONS',regions:['11','28'],trade_key:'nettoyage',billing_interval:'month',status:'ACTIVE',stripe_subscription_id:'sub_w1'};
 const stripe=fakeStripe(PRICES,{sub_w1:sub({lines:[['price_wrm',1],['price_wem',1]]})});
 const r=await switchWatchToAnnual({userId:USER,body:{organization_id:ORG},now:1766300000000},{config,stripe:stripe.api,store:fakeBillingStore().store,watch:fakeWatchStore({live}).watch});
 assert.equal(r.status,200);
 const u=stripe.calls.find(c=>c[0]==='update');
 assert.deepEqual(u[2].items,[{id:'si_0',price:'price_wry',quantity:1},{id:'si_1',price:'price_wey',quantity:1}]);
 assert.equal(u[2].proration_behavior,'always_invoice');assert.equal(u[2].payment_behavior,'error_if_incomplete','a refused card changes nothing');
 assert.equal(u[3],`prospectos-watch-annual-sub_w1-${1766300000000/60000|0}`);
 const already=await switchWatchToAnnual({userId:USER,body:{organization_id:ORG}},{config,stripe:fakeStripe().api,store:fakeBillingStore().store,watch:fakeWatchStore({live:{...live,billing_interval:'year'}}).watch});
 assert.equal(already.status,409,'annual → monthly is never offered here');
 const none=await switchWatchToAnnual({userId:USER,body:{organization_id:ORG}},{config,stripe:fakeStripe().api,store:fakeBillingStore().store,watch:fakeWatchStore().watch});
 assert.equal(none.status,404);
});

// ---------------------------------------------------------------- money safety (review of 21 Dec. 2026)
const LIVE:WatchRecord={id:WATCH_ID,organization_id:ORG,owner_user_id:USER,scope:'REGIONS',regions:['11'],trade_key:'nettoyage',billing_interval:'month',status:'ACTIVE',stripe_subscription_id:'sub_w1'};
test('annual — only the person who pays may switch: a colleague or an administrator is refused before any Stripe call',async()=>{
 const stripe=fakeStripe(PRICES,{sub_w1:sub()});
 const r=await switchWatchToAnnual({userId:'00000000-0000-4000-8000-000000000002',body:{organization_id:ORG}},{config,stripe:stripe.api,store:fakeBillingStore().store,watch:fakeWatchStore({live:LIVE}).watch});
 assert.equal(r.status,403);assert.equal(r.body.code,'WATCH_PAYER_ONLY');assert.equal(stripe.calls.length,0);
});
test('annual — a refused card: 402, « rien n’a changé »; a later attempt is a new one, another failure is not hidden',async()=>{
 const run=async(error:Error,now:number)=>{const stripe=fakeStripe(PRICES,{sub_w1:sub()});const keys:string[]=[];
  stripe.api.updateSubscription=async(_i:string,_p:unknown,key:string)=>{keys.push(key);throw error};
  return {keys,r:switchWatchToAnnual({userId:USER,body:{organization_id:ORG},now},{config,stripe:stripe.api,store:fakeBillingStore().store,watch:fakeWatchStore({live:LIVE}).watch})}};
 const a=await run(new StripeRequestError(402,'card_error'),60_000_000),b=await run(new StripeRequestError(402,'card_error'),60_120_000);
 const r=await a.r;await b.r;
 assert.equal(r.status,402);assert.equal(r.body.code,'ANNUAL_PAYMENT_FAILED');assert.match(String(r.body.error),/rien n’a changé/);assert.equal(r.body.switched,undefined);
 assert.notEqual(a.keys[0],b.keys[0],'Stripe would replay the refusal for the same key');
 await assert.rejects((await run(new StripeRequestError(500,'api_error'),1)).r,/STRIPE_REQUEST_FAILED/);
});
test('checkout — the Stripe page can be paid for one hour only',async()=>{
 const {stripe}=await checkout(body());const s=stripe.calls.find(c=>c[0]==='session')[1];const left=s.expires_at-Date.now()/1000;
 assert.ok(left>3500&&left<=3601,String(left));
});
test('webhook — a subscription billed that activates nothing alerts the administrator; never a normal, repeated or ended one',async()=>{
 const run=async(s:StripeSubscription,outcome='applied',issueFails=false)=>{const w=watchAdmin(outcome,issueFails);
  const {raw,sig}=signed({id:'evt_m1',type:'customer.subscription.updated',data:{object:{id:'sub_w1'}}});
  return {w,r:handleStripeWebhook(raw,sig,{config,stripe:fakeStripe(PRICES,{sub_w1:s}).api,store:fakeBillingStore().store,watch:w.deps})}};
 for(const o of ['unknown_watch','watch_exists','other_subscription','scope_mismatch']){
  const x=await run(sub(),o);assert.equal((await x.r).status,200);
  assert.deepEqual(x.w.issues,[{subscriptionId:'sub_w1',watchId:WATCH_ID,outcome:o}],o);
 }
 const lines=await run(sub({lines:[['price_beta49',1]]}));await lines.r;
 assert.deepEqual(lines.w.issues,[{subscriptionId:'sub_w1',watchId:WATCH_ID,outcome:'invalid_lines'}]);assert.equal(lines.w.applied.length,0);
 for(const o of ['applied','duplicate','already_canceled']){const x=await run(sub(),o);await x.r;assert.equal(x.w.issues.length,0,o)}
 for(const status of ['canceled','incomplete','incomplete_expired']){const x=await run(sub({status}),'unknown_watch');await x.r;assert.equal(x.w.issues.length,0,`${status}: nobody is being billed`)}
 await assert.rejects((await run(sub(),'watch_exists',true)).r,/DATABASE_REQUEST_FAILED/,'an alert that cannot be written → 5xx, Stripe retries');
 const line=eventSummary({id:1,kind:'PAYMENT_FAILED',occurred_at:'',organization_id:null,organization:null,source_table:'cron',source_id:'sub_w1',detail:{code:'WATCH_NOT_ACTIVATED'},source:null});
 assert.match(line,/payée mais NON activée/);assert.match(line,/sub_w1/);
});
test('webhook — the end or a failed payment is applied even when the lines are no longer the catalogue’s',async()=>{
 for(const status of ['canceled','past_due','unpaid']){
  const w=watchAdmin();const {raw,sig}=signed({id:'evt_e1',type:'customer.subscription.deleted',data:{object:{id:'sub_w1'}}});
  const r=await handleStripeWebhook(raw,sig,{config,stripe:fakeStripe(PRICES,{sub_w1:sub({status,lines:[['price_old',1]]})}).api,store:fakeBillingStore().store,watch:w.deps});
  assert.equal(r.body.watch,'applied',status);assert.equal(w.applied[0].status,status);assert.equal(w.applied[0].interval,null,'the stored interval is kept');
 }
});
test('screens — a watch-only customer can manage the subscription; only the payer sees it; no second payment while activating',async()=>{
 const app=await read('../src/ui/v2/watch/WatchApp.tsx');
 assert.match(app,/api\('billing\/portal','POST',\{\}\)/);assert.match(app,/w\.payer\?<>/);assert.match(app,/w\.payer&&w\.billing_interval==='month'/);
 assert.match(app,/data&&!waiting&&\(/,'the payment form is not shown while the paid watch is being activated');
 const account=await read('../src/components/BillingSection.tsx');
 assert.match(account,/!view&&status\?\.has_customer===true&&offers&&<section/);
 assert.match(account,/portalAccess\(offers\.portal===true\)/);
 const api=await read('../src/watch/api.ts');
 assert.match(api,/payer:owner_user_id===deps\.user\.id/);assert.match(api,/\(\{owner_user_id,\.\.\.w\}\)/,'the payer’s id is not sent');
});

// ---------------------------------------------------------------- the Monday list
test('run — one watch that fails never blocks the others; the administrator is told',async()=>{
 const calls:any[]=[];const mails:any[]=[];
 const rpc=async(name:string,args:any)=>{calls.push([name,args]);
  if(name==='watches_to_deliver')return ['w1','w2','w3'].map(id=>({id,owner_user_id:USER,scope:'REGIONS',regions:id==='w1'?['11','27','28','75']:['11'],trade_key:'nettoyage'}));
  if(name==='watch_candidates'){if(args.p_watch_id==='w2')throw Error('DATABASE_REQUEST_FAILED');return []}
  if(name==='prepare_watch_delivery')return {outcome:'prepared',id:`d-${args.p_watch_id}`,count:0};
  return null};
 const r=await runWatchPrepare({rpc,week:'2026-12-14',direct:false,notifyAdmin:async m=>{mails.push(m);return true},siteUrl:'https://prospectos.fr'});
 assert.equal(r.prepared,2);assert.equal(r.failed,1);
 assert.equal(calls.find(c=>c[0]==='watch_candidates')[1].p_limit,200,'4 regions: 50 each');
 assert.deepEqual(calls.find(c=>c[0]==='record_collect_failure')[1],{p_job:'watch-prepare',p_code:'WATCH_PREPARE_FAILED'});
 assert.match(mails[0].subject,/1 liste non préparée/);assert.match(mails[1].subject,/2 listes à valider/);
 assert.match(eventSummary({kind:'COLLECT_FAILED',detail:{job:'watch-prepare',code:'WATCH_PREPARE_FAILED'}} as never),/n’a pas pu être préparée/);
});
test('model — « Trouver le numéro » in the CSV and the PDF: a Google Maps search on the company and its town, no number',()=>{
 const item={siren:'123456789',event_id:1,kind:'CREATION',event_on:'2026-12-01',source_url:'https://www.bodacc.fr/x',name:'Café (Le) Été',naf:'56.10A',department:'77',commune:'Meaux',why:'x',note:null};
 const url='https://www.google.com/maps/search/?api=1&query=Caf%C3%A9%20(Le)%20%C3%89t%C3%A9%20Meaux';
 const [head,row]=deliveryCsv([item]).split('\r\n');
 assert.equal(head.split(';')[9],'Trouver le numéro');assert.equal(row.split(';')[9],url);assert.equal(row.split(';')[10],'https://www.bodacc.fr/x');
 const pdf=new TextDecoder('latin1').decode(deliveryPdf({title:'V',subtitle:'s',items:[item,{...item,name:''}]}));
 assert.equal(pdf.match(/\/Subtype \/Link/g)?.length,1,'no link without a company name');
 assert.ok(pdf.includes(`/URI (${url.replace('(','\\(').replace(')','\\)')})`),'parentheses escaped');
 const xref=Number(pdf.match(/startxref\n(\d+)/)![1]);assert.equal(pdf.slice(xref,xref+4),'xref','offsets still exact');
});
test('model — query: the regions’ departments, the trade’s events, its activity codes and the weekly limit',()=>{
 const q=watchQuery({scope:'REGIONS',regions:['11'],trade_key:'securite-incendie'})!;
 assert.ok(q.departments.includes('77')&&q.departments.includes('75')&&!q.departments.includes('13'));
 assert.ok(q.kinds.includes('TRANSFERT_SIEGE')&&q.kinds.includes('CREATION')&&!q.kinds.includes('FUSION'));
 assert.equal(q.limit,50);
 assert.equal(watchQuery({scope:'FRANCE',regions:[],trade_key:'nettoyage'})!.limit,400);
 assert.deepEqual(watchQuery({scope:'FRANCE',regions:[],trade_key:'nettoyage'})!.departments,FRANCE_DEPARTMENTS(),'Corsica included, overseas excluded');
 assert.equal(watchQuery({scope:'REGIONS',regions:['11'],trade_key:'inconnu'}),null);
});
test('model — a move to a domiciliation or a group address replaces the reason; a domiciliation creation gets a note',()=>{
 const c={siren:'123456789',event_id:1,kind:'TRANSFERT_SIEGE',event_on:'2026-12-01',source_url:'https://www.bodacc.fr/x',name:'X',naf:'56.10A',department:'77',commune:'Meaux',activity:null,address_flag:null};
 const plain=toItem(c,'securite-incendie');
 assert.match(plain.why,/souvent/);assert.doesNotMatch(plain.why,/a déménagé/);assert.equal(plain.note,null);
 const dom=toItem({...c,address_flag:'DOMICILIATION'},'securite-incendie');
 assert.notEqual(dom.why,plain.why);assert.equal(dom.note,null);
 const grp=toItem({...c,address_flag:'GROUP'},'securite-incendie');assert.notEqual(grp.why,plain.why);
 const cre=toItem({...c,kind:'CREATION',address_flag:'DOMICILIATION'},'securite-incendie');
 assert.ok(cre.why.length>0);assert.ok(cre.note);
});
test('model — CSV neutralises formulas; the PDF is a PDF; the week starts on Monday (Paris)',()=>{
 const item={siren:'123456789',event_id:1,kind:'CREATION',event_on:'2026-12-01',source_url:'https://www.bodacc.fr/x',name:'=HYPERLINK("x")',naf:'56.10A',department:'77',commune:'Meaux',why:'+1',note:null};
 const csv=deliveryCsv([item]);
 assert.ok(csv.startsWith('﻿'));assert.ok(csv.includes(`"'=HYPERLINK(""x"")"`));assert.ok(csv.includes(";'+1;"));
 const pdf=deliveryPdf({title:'Veille',subtitle:'Île-de-France',items:[item]});
 assert.equal(new TextDecoder().decode(pdf.slice(0,5)),'%PDF-');
 assert.equal(mondayOf(new Date('2026-12-14T05:00:00Z')),'2026-12-14');
 assert.equal(mondayOf(new Date('2026-12-20T23:30:00Z')),'2026-12-21','Sunday 23:30 UTC is already Monday 00:30 in Paris');
});
test('run — the Monday list stays « à valider »: only the administrator is alerted, no customer e-mail',async()=>{
 assert.equal(watchDeliveryDirect({}),false);assert.equal(watchDeliveryDirect({VEILLE_DELIVERY_DIRECT:'false'}),false);
 const calls:any[]=[];const admin:any[]=[];let customers=0;
 const rpc=async(name:string,args:Record<string,unknown>)=>{calls.push([name,args]);
  if(name==='watches_to_deliver')return [{id:WATCH_ID,owner_user_id:USER,scope:'REGIONS',regions:['11'],trade_key:'nettoyage'}];
  if(name==='watch_candidates')return [{siren:'123456789',event_id:1,kind:'CREATION',event_on:'2026-12-10',source_url:'https://www.bodacc.fr/x',name:'X',naf:'81.21Z',department:'77',commune:null,activity:null,address_flag:null}];
  if(name==='prepare_watch_delivery')return {outcome:'prepared',id:'d1',count:1};
  return null};
 const r=await runWatchPrepare({rpc,week:'2026-12-14',direct:false,notifyAdmin:async m=>{admin.push(m);return true},siteUrl:'https://prospectos.fr',notifyCustomers:async()=>{customers++}});
 assert.equal(r.prepared,1);assert.equal(r.alerted,true);assert.equal(customers,0);assert.equal(admin.length,1);
 assert.equal(calls.find(c=>c[0]==='prepare_watch_delivery')[1].p_direct,false);
 assert.equal(calls.find(c=>c[0]==='watch_candidates')[1].p_limit,50);
 const remind=await runWatchRemind({rpc:async()=>[{id:'d1',count:1}],week:'2026-12-14',notifyAdmin:async()=>true,siteUrl:'https://prospectos.fr'});
 assert.deepEqual(remind,{week:'2026-12-14',to_validate:1,reminded:true});
});
test('cron — reminders never before 12:00 Paris; prepare follows VEILLE_DELIVERY_DIRECT only',async()=>{
 const src=await read('../app/api/cron/watch/[step]/route.ts');
 assert.match(src,/cronAuthorized/);assert.match(src,/watchDeliveryDirect\(/);
 assert.doesNotMatch(src,/notifyWatchCustomer|sendMail/,'the cron never e-mails a customer itself');
});

// ---------------------------------------------------------------- coverage freshness (owner decision, 14 Dec. 2026)
test('coverage freshness — a check missing or older than 26 hours warns the administrator by e-mail and in the cockpit',async()=>{
 const now=new Date('2026-12-15T08:00:00Z');const at=(h:number)=>({open_checked_at:new Date(now.getTime()-h*3600_000).toISOString()});
 assert.equal(COVERAGE_STALE_HOURS,26);
 assert.equal(coverageStaleness(at(25),now),'FRESH');assert.equal(coverageStaleness(at(27),now),'STALE');
 assert.equal(coverageStaleness({open_checked_at:null},now),'NEVER');assert.equal(coverageStaleness(null,now),'NEVER');
 const run=async(status:unknown,fail=false)=>{const calls:unknown[][]=[];const mails:{subject:string}[]=[];
  const r=await runCoverageFreshnessCheck({now,notifyAdmin:async m=>{mails.push(m);return true},
   rpc:async(name,args)=>{calls.push([name,args]);if(name==='watch_coverage_status'){if(fail)throw Error('DATABASE_REQUEST_FAILED');return status}return {recorded:true}}});
  return {r,calls,mails}};
 const fresh=await run(at(2));assert.deepEqual(fresh.r,{state:'FRESH',alerted:false});assert.equal(fresh.mails.length,0);assert.equal(fresh.calls.length,1);
 for(const [status,fail,state] of [[at(30),false,'STALE'],[{open_checked_at:null},false,'NEVER'],[null,true,'UNREADABLE']] as const){
  const x=await run(status,fail);
  assert.equal(x.r.state,state);assert.equal(x.r.alerted,true);
  assert.match(x.mails[0].subject,/vente en ligne peut-être bloquée/);
  assert.deepEqual(x.calls.find(c=>c[0]==='record_collect_failure'),['record_collect_failure',{p_job:'watch-coverage',p_code:'COVERAGE_STALE'}],'shown in the cockpit feed');
  assert.ok(x.calls.every(c=>/^(watch_coverage_status|record_collect_failure)$/.test(String(c[0]))),'nothing else: no customer, no subscription');
 }
 const feed=(code:string)=>eventSummary({kind:'COLLECT_FAILED',detail:{job:'watch-coverage',code}} as never);
 assert.match(feed('COVERAGE_STALE'),/plus de 26 heures/);assert.match(feed('COVERAGE_FAILED'),/aucune région n’est proposée/);
 const cockpit=await read('../app/api/cron/cockpit/route.ts');
 assert.match(cockpit,/runCoverageFreshnessCheck\(\{rpc,now:new Date\(\),notifyAdmin\}\)/);
 assert.match(cockpit,/to:dedicatedNotifyEmail\(process\.env,EDITOR\.legalEmail\)/,'the administrator only');
});
test('coverage check — a failed daily check warns the administrator (e-mail and cockpit); the 7:37 task only warns',async()=>{
 const cron=await read('../app/api/cron/watch/[step]/route.ts');
 const branch=cron.slice(cron.indexOf("if(step==='coverage')"),cron.indexOf("if(step==='remind'||step==='noon')"));
 assert.match(branch,/rpc\('record_collect_failure',\{p_job:'watch-coverage',p_code:'COVERAGE_FAILED'\}\)/);
 assert.match(branch,/await notifyAdmin\(MAIL_COVERAGE_FAILED\)/);
 assert.doesNotMatch(branch,/notifyCustomers|customerDeliveryEmail|send\(to|getUserById|watch_subscriptions|prepare_watch_delivery|admin_validate/,'never a customer, a delivery or a subscription');
 const src=await read('../src/watch/coverage.ts');
 assert.doesNotMatch(src.split('\n').filter(l=>!l.trim().startsWith('//')).join('\n'),/watch_subscriptions|watch_deliveries|customer|stripe/i,'the coverage module touches no subscription, delivery, customer or payment');
});

// ---------------------------------------------------------------- sale list AND measured threshold (owner decision, 21 Dec. 2026)
// The server sells a region online only when it is in the explicit sale list (SALE_OPEN_REGIONS, changed by a PR with the
// owner's accord) AND its measured coverage reaches the threshold. A listed region that falls under the threshold is refused
// until it comes back. WATCH_TEST_OPEN_REGIONS may add regions to the list on a Preview with a Stripe test key only.
// Owner decision (22 Dec. 2026, #222 on main): Normandie, Nouvelle-Aquitaine and Bourgogne-Franche-Comté joined Île-de-France
// in the sale list. 26-28 Dec. 2026 (#242, #244, #269 on main): Auvergne-Rhône-Alpes, Occitanie, Grand Est, Provence-Alpes-Côte d'Azur,
// Centre-Val de Loire, Bretagne and Pays de la Loire. 2 Jan. 2027 (#288 on main): Hauts-de-France.
test('sale list — the twelve regions opened by the owner; the route applies the list to the measured coverage',async()=>{
 assert.deepEqual(saleOpenCodes().sort(),['11','24','27','28','32','44','52','53','75','76','84','93']);
 const route=await read('../app/api/v1/[...path]/route.ts');
 assert.match(route,/\.then\(c=>sellableCoverage\(c,\{testOpen:watchTestOpenRegions\(process\.env\)\}\)\)/,'checkout and « Votre veille » use the same rule');
});
test('sale list — a region needs both conditions: listed AND at the measured threshold',async()=>{
 const listed=[...IDF,...NORMANDIE];const sale={saleOpen:['Île-de-France']};
 const ok=await checkout(body({regions:['11']}),{covered:listed,sale});assert.equal(ok.r.status,200,'listed and open');
 const notListed=await checkout(body({regions:['28']}),{covered:listed,sale});
 assert.equal(notListed.r.status,400);assert.equal(notListed.r.body.code,'WATCH_ZONE_NOT_COVERED','measured open but not in the list: refused');
 assert.equal(notListed.stripe.calls.length,0);assert.equal(notListed.watch.intents.length,0);
 const low={...fullRates(listed),'75':rate(50)};
 const under=await checkout(body({regions:['11']}),{covered:listed,rates:low,sale});
 assert.equal(under.r.status,400,'listed but under the threshold: refused');assert.equal(under.stripe.calls.length,0);
 const back=await checkout(body({regions:['11']}),{covered:listed,rates:fullRates(listed),sale});
 assert.equal(back.r.status,200,'accepted again once the measure is back above the threshold');
 const fr=await checkout(body({scope:'FRANCE',regions:[]}),{sale});
 assert.equal(fr.r.status,400,'metropolitan France is on quote');
 assert.equal(sellableCoverage(openCoverage(ALL_READ,fullRates(ALL_READ)),{saleOpen:WATCH_REGIONS.map(r=>r.name)}).france,true);
});
test('WATCH_TEST_OPEN_REGIONS — Preview with a Stripe test key only, never Production, never a live key',()=>{
 const test_=['sk','test','abc123'].join('_'),rtest=['rk','test','abc123'].join('_');
 const live=['sk','live','abc123'].join('_'),rlive=['rk','live','abc123'].join('_');
 assert.deepEqual(watchTestOpenRegions({WATCH_TEST_OPEN_REGIONS:'28,Occitanie',VERCEL_ENV:'preview',STRIPE_SECRET_KEY:test_}).sort(),['28','76']);
 assert.deepEqual(watchTestOpenRegions({WATCH_TEST_OPEN_REGIONS:'28',VERCEL_ENV:'preview',STRIPE_SECRET_KEY:rtest}),['28']);
 for(const k of [live,rlive,'',undefined])
  assert.deepEqual(watchTestOpenRegions({WATCH_TEST_OPEN_REGIONS:'28',VERCEL_ENV:'preview',STRIPE_SECRET_KEY:k}),[],`refused with ${k?k.slice(0,8):'no key'}`);
 assert.deepEqual(watchTestOpenRegions({WATCH_TEST_OPEN_REGIONS:'28',VERCEL_ENV:'production',STRIPE_SECRET_KEY:test_}),[],'never in Production');
 assert.deepEqual(watchTestOpenRegions({WATCH_TEST_OPEN_REGIONS:'99,xx',VERCEL_ENV:'preview',STRIPE_SECRET_KEY:test_}),[],'unknown codes ignored');
 assert.deepEqual(watchTestOpenRegions({VERCEL_ENV:'preview',STRIPE_SECRET_KEY:test_}),[]);
});
test('WATCH_TEST_OPEN_REGIONS — a test region still needs the measured threshold',async()=>{
 const listed=[...IDF,...NORMANDIE];const sale={saleOpen:['Île-de-France'],testOpen:['28']};
 assert.equal((await checkout(body({regions:['11','28']}),{covered:listed,sale})).r.status,200);
 const low=await checkout(body({regions:['28']}),{covered:listed,rates:{...fullRates(listed),'61':rate(50)},sale});
 assert.equal(low.r.status,400,'under the threshold: refused even on the Preview');
});
// The regions of the mainland open one after the other (Occitanie on 26 Dec. 2026): Martinique, not read, plays the waiting region.
const WAITING=['972'];
test('sale list — the daily mail separates regions now sold online from those waiting for the list',async()=>{
 const listed=[...IDF,...WAITING];const mails:{subject:string;text:string}[]=[];
 const r=await runCoverageCheck({listed,notifyAdmin:async m=>{mails.push(m);return true},
  rpc:async name=>name==='watch_department_rates'?{rates:fullRates(listed)}:[]});
 assert.deepEqual(r.opened,['11','02']);
 assert.match(mails[0].subject,/1 région\(s\) ouverte\(s\) à la souscription en ligne/);
 assert.match(mails[0].text,/désormais proposée\(s\) en libre-service :\n- Île-de-France/);
 assert.match(mails[0].text,/pas encore dans la liste des régions ouvertes à la vente[^\n]*\n- Martinique/);
 const only=await runCoverageCheck({listed,notifyAdmin:async m=>{mails.push(m);return true},
  rpc:async name=>name==='watch_department_rates'?{rates:fullRates(listed)}:['11']});
 assert.deepEqual(only.opened,['02']);assert.match(mails[1].subject,/au seuil de couverture, à ajouter à la liste/);
 assert.doesNotMatch(mails[1].text,/désormais proposée/,'a region outside the list is never announced as sold');
});

test('owner decision, 23 Dec. 2026: the refusals say what happens — a list that may not leave, an account whose watch still renews',async()=>{
 const {handleWatch}=await import('../src/watch/api.ts'),{localizeApiErrorMessage}=await import('../src/i18n/errors.ts');
 let mails=0;const id='11111111-1111-4111-8111-111111111111';
 const call=async(message:string)=>{const r=await handleWatch(new Request(`https://x/api/v1/watch/admin/deliveries/${id}/validate`,{method:'POST'}),['watch','admin','deliveries',id,'validate'],
  {rpc:async()=>({data:null,error:{message}})} as never,(v,status=200)=>Response.json(v,{status}),{notifyCustomer:async()=>{mails++}} as never);return [r!.status,(await r!.json()).error]};
 assert.deepEqual(await call('watch_not_in_force'),[409,'Cette veille est impayée ou terminée : la liste n’est pas envoyée.']);
 assert.deepEqual(await call('delivery_not_to_validate'),[409,'Cette liste a déjà été envoyée.']);
 assert.equal(mails,0,'no e-mail to the customer');
 const text='Votre veille se renouvelle encore. Résiliez-la depuis « Gérer mon abonnement », puis supprimez votre compte.';
 assert.equal(localizeApiErrorMessage(text,'ACTIVE_WATCH_BLOCKED','fr'),text);
 assert.match(localizeApiErrorMessage(text,'ACTIVE_WATCH_BLOCKED','en'),/^Your weekly watch still renews\./);
 const route=await read('../app/api/v1/[...path]/route.ts');
 assert.ok(route.includes(`error:'${text}',code:'ACTIVE_WATCH_BLOCKED'`));
});

// Found while preparing the Stripe scenarios (23 Dec. 2026): an account has no organization until its first project. Someone
// who signs up from /veille and comes straight back read « Aucune organisation. » and could not pay.
test('new account — no organization yet: the zones and prices are shown, reading creates nothing, « Payer » creates the first one once',async()=>{
 const {handleWatch}=await import('../src/watch/api.ts');
 const writes:string[]=[];const from=(table:string)=>({select:async()=>{assert.equal(table,'memberships');return {data:[],error:null}},insert:()=>{writes.push(table)}});
 const deps={user:{id:'u',email:null},availability:()=>({month:true,year:true}),coverage:async()=>({regions:['11'],france:false}),reading:()=>['75','59']};
 const get=async(d:unknown)=>{const r=await handleWatch(new Request('https://x/api/v1/watch'),['watch'],{from,rpc:async(n:string)=>{writes.push(n);return {data:null,error:null}}} as never,(v,status=200)=>Response.json(v,{status}),d as never);return [r!.status,await r!.json()]};
 assert.deepEqual(await get(deps),[200,{organization_id:null,watch:null,deliveries:[],prefill:null,offers:{month:true,year:true},covered_regions:['11'],soon_regions:['32']}]);
 const closed=await get({...deps,coverage:async()=>{throw Error('x')}});
 assert.deepEqual((closed as any)[1].covered_regions,[],'a failed measure still opens nothing');
 assert.deepEqual(writes,[],'reading the page writes nothing');
 const ui=await read('../src/ui/v2/watch/WatchApp.tsx');
 assert.match(ui,/organization_id:data\.organization_id\?\?await firstOrganization\(\)/,'created with the click on « Payer », never before');
 assert.match(ui,/const id=known\[0\]\?\.id\?\?await api\('organizations','POST'/,'an organization that exists is used, never doubled');
 // The server still decides: a checkout without an organization is refused.
 const {r}=await checkout({...body(),organization_id:null});assert.equal(r.status,400);assert.equal(r.body.code,'INVALID_WATCH_REQUEST');
});
