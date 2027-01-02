// « Votre entreprise » (owner decision, 28 Dec. 2026): asked once in the application before the watch is paid; the name found in the
// register is confirmed by the customer; the register silent or the company too recent, the name is typed and the payment goes on;
// the name and the SIREN are on the invoice; always in euros.
import test from 'node:test';
import assert from 'node:assert/strict';
import {readFileSync} from 'node:fs';
import {CompanyBody,companyName,sirenShown,sirenTyped,sirenValid} from '../src/domain/company.ts';
import {readCompany} from '../src/watch/company.ts';
import {handleWatch,type WatchApiDeps} from '../src/watch/api.ts';
import {startWatchCheckout,type WatchCheckoutDeps} from '../src/server/billing/watch.ts';
import {startCheckout} from '../src/server/billing/checkout.ts';
import {billingConfig} from '../src/server/billing/config.ts';
import {createStripeClient,formEncode} from '../src/server/billing/stripe-client.ts';
import {openCoverage} from '../src/domain/watch-coverage.ts';
import {FRANCE_DEPARTMENTS} from '../src/domain/billing-catalog.ts';
import {CUSTOMER_SIREN_FIELD,INVOICE_FOOTER} from '../src/domain/invoice.ts';
import {EDITOR} from '../src/domain/legal.ts';
const read=(p:string)=>readFileSync(new URL(p,import.meta.url),'utf8');
const SIREN='123456782';

test('number — spaces, SIRET and VAT number are understood; a wrong digit is seen',()=>{
 for(const t of ['123456782','123 456 782','123.456.782','123 456 782 00011','FR11 123456782'])assert.equal(sirenTyped(t),SIREN,t);
 assert.equal(sirenValid('123456783'),false);assert.equal(sirenValid('12345678'),false);assert.equal(sirenValid('000000000'),false);assert.equal(sirenShown(SIREN),'123 456 782');
});
test('name — one clean line, two characters at least',()=>{
 assert.equal(companyName('  Exemple\n\tServices\u202e '),'Exemple Services');
 for(const name of ['A',' ','--','x'.repeat(121)])assert.equal(CompanyBody.safeParse({siren:SIREN,name}).success,false,JSON.stringify(name.slice(0,5)));
 assert.equal(CompanyBody.safeParse({siren:'123456783',name:'Exemple Services'}).success,false);
 assert.equal(CompanyBody.safeParse({siren:SIREN,name:'Exemple Services',price:1}).success,false);
});

const answer=(rows:unknown[],status=200)=>(async()=>new Response(JSON.stringify({results:rows}),{status})) as unknown as typeof fetch;
const deps=(o:{fetch:typeof fetch;gate?:()=>Promise<number>;allowed?:boolean;limitMs?:number})=>({fetch:o.fetch,gate:o.gate??(async()=>0),allowed:async()=>o.allowed??true,limitMs:o.limitMs??300});
const ROW={siren:SIREN,nom_raison_sociale:'EXEMPLE SERVICES',nom_complet:'EXEMPLE SERVICES (EXS)',statut_diffusion:'O',siege:{libelle_commune:'TOULOUSE',code_postal:'31000',departement:'31'}};
test('register — found, too recent, hidden, down, slow, busy',async()=>{
 assert.deepEqual(await readCompany(SIREN,deps({fetch:answer([ROW])})),{status:'FOUND',siren:SIREN,name:'EXEMPLE SERVICES',city:'TOULOUSE'});
 assert.deepEqual(await readCompany(SIREN,deps({fetch:answer([])})),{status:'UNKNOWN'});
 assert.deepEqual(await readCompany(SIREN,deps({fetch:answer([{...ROW,siren:'111111118'}])})),{status:'UNKNOWN'},'a neighbour is never taken for it');
 for(const n of ['[ND]','INFORMATION NON-DIFFUSIBLE',null])assert.deepEqual(await readCompany(SIREN,deps({fetch:answer([{...ROW,nom_raison_sociale:null,nom_complet:n,statut_diffusion:'P'}])})),{status:'UNKNOWN'},String(n));
 assert.deepEqual(await readCompany(SIREN,deps({fetch:answer([],503)})),{status:'SILENT'});
 assert.deepEqual(await readCompany(SIREN,deps({fetch:(()=>new Promise(()=>{})) as unknown as typeof fetch,limitMs:40})),{status:'SILENT'});
 let asked=0;const never=(async()=>{asked++;throw Error('no')}) as unknown as typeof fetch;
 assert.deepEqual(await readCompany(SIREN,deps({fetch:never,gate:async()=>900,limitMs:60})),{status:'SILENT'},'the shared limit is full');
 assert.deepEqual(await readCompany(SIREN,deps({fetch:never,allowed:false})),{status:'SILENT'},'too many numbers tried by this account');
 assert.equal(asked,0,'the register is not read without a turn');
});
test('route — a wrong number is told, a failure asks for the name',async()=>{
 const json=(v:unknown,s=200)=>new Response(JSON.stringify(v),{status:s});
 const ask=async(body:unknown,company:WatchApiDeps['company'],method='POST')=>{const r=await handleWatch(new Request('https://x.test/api/v1/watch/company?siren=123456782',{method,...(method==='POST'?{body:JSON.stringify(body)}:{})}),['watch','company'],{} as never,json,{company} as unknown as WatchApiDeps);return r&&{status:r.status,body:await r.json()}};
 const never=async()=>{throw Error('never')};
 for(const b of [{siren:'123456783'},{siren:'000000000'},{},{siren:123456782},null])assert.equal((await ask(b,never))!.status,400,JSON.stringify(b));
 assert.deepEqual(await ask({siren:'123 456 782'},async s=>({status:'FOUND',siren:s,name:'EXEMPLE SERVICES',city:null})),{status:200,body:{status:'FOUND',siren:SIREN,name:'EXEMPLE SERVICES',city:null}});
 assert.deepEqual((await ask({siren:SIREN},async()=>{throw Error('down')}))!.body,{status:'SILENT'});
 assert.notEqual((await ask(null,never,'GET'))?.status,200,'never in the address');
});

const P=['REGION','REGION_YEAR','EXTRA','EXTRA_YEAR','FRANCE','FRANCE_YEAR'];
const config=billingConfig({STRIPE_SECRET_KEY:['sk','test','unitfake000'].join('_'),STRIPE_WEBHOOK_SECRET:['whsec','unitfake000'].join('_'),STRIPE_PRICE_BETA:'price_b',STRIPE_PRICE_PRO:'price_p',BILLING_ENABLED:'true',VERCEL_ENV:'preview',WATCH_CHECKOUT_ENABLED:'true',
 ...Object.fromEntries(P.map(k=>[`STRIPE_PRICE_WATCH_${k}`,`price_${k.replace('_','').toLowerCase()}`]))});
async function pay(company:unknown,o:{official?:WatchCheckoutDeps['company'];customer?:string|null;updateFails?:boolean}={}){
 const calls:[string,...unknown[]][]=[];const all=FRANCE_DEPARTMENTS();
 const stripe={retrievePrice:async(id:string)=>({id,active:true,currency:'eur',unit_amount:17900,livemode:false,type:'recurring',recurring:{interval:'month',interval_count:1}}),
  createCustomer:async()=>{calls.push(['customer']);return {id:'cus_new'}},updateCustomer:async(id:string,p:unknown)=>{calls.push(['company',id,p]);if(o.updateFails)throw Error('STRIPE_REQUEST_FAILED')},
  createCheckoutSession:async(p:unknown)=>{calls.push(['session',p]);return {id:'cs_1',url:'https://checkout.stripe.com/c/pay/cs_1'}}};
 const r=await startWatchCheckout({userId:'00000000-0000-4000-8000-000000000001',email:'client@example.test',origin:'https://x.test',
  body:{organization_id:'00000000-0000-4000-8000-0000000000aa',scope:'REGIONS',regions:['11'],trade_key:'securite-incendie',interval:'month',...(company===undefined?{}:{company})}},
  {config,stripe:stripe as never,store:{getAccount:async()=>o.customer?{stripe_customer_id:o.customer}:null,linkCustomer:async(_u:string,c:string)=>c} as never,
   watch:{createIntent:async()=>{calls.push(['intent']);return {id:'00000000-0000-4000-8000-0000000000bb'}},liveWatch:async()=>null},company:o.official,
   coverage:async()=>openCoverage(all,Object.fromEntries(all.map(d=>[d,{events:10,read:10}])))});
 return {r,calls,of:(k:string)=>calls.find(c=>c[0]===k) as any};
}
const GOOD={siren:SIREN,name:'EXEMPLE SERVICES'};
test('payment — the name and the SIREN are on the customer before the page opens; Stripe never replaces the name',async()=>{
 for(const customer of [null,'cus_known']){
  const {r,calls,of}=await pay(GOOD,{customer,official:async s=>({status:'FOUND',siren:s,name:'EXEMPLE SERVICES',city:null})});
  assert.equal(r.status,200);
  assert.deepEqual(of('company').slice(1),[customer??'cus_new',{name:'EXEMPLE SERVICES',preferred_locales:['fr'],invoice_settings:{custom_fields:[{name:'SIREN du client',value:'123 456 782'}],footer:INVOICE_FOOTER},metadata:{prospectos_siren:SIREN}}]);
  assert.ok(calls.findIndex(c=>c[0]==='company')<calls.findIndex(c=>c[0]==='session'));
  const s=of('session')[1];assert.deepEqual(s.customer_update,{address:'auto'});assert.equal(s.tax_id_collection,undefined);assert.equal(s.billing_address_collection,'required');
  assert.deepEqual(s.adaptive_pricing,{enabled:false});
 }
});
test('payment — never held back by the register: silent, unknown, failing or absent, the typed name is kept',async()=>{
 const official:(WatchCheckoutDeps['company'])[]=[async()=>({status:'SILENT'}),async()=>({status:'UNKNOWN'}),async()=>{throw Error('down')},undefined];
 for(const o of official){const {r,of}=await pay({siren:SIREN,name:' Nom écrit  à la main '},{official:o});assert.equal(r.status,200);assert.equal(of('company')[2].name,'Nom écrit à la main')}
});
test('payment — another name in the register: shown and confirmed first, nothing stored, nothing at Stripe',async()=>{
 const {r,calls}=await pay({siren:SIREN,name:'Autre Nom'},{official:async s=>({status:'FOUND',siren:s,name:'EXEMPLE SERVICES',city:null})});
 assert.equal(r.status,409);assert.equal(r.body.code,'COMPANY_TO_CONFIRM');assert.deepEqual(calls,[]);
 assert.deepEqual(r.body.company,{status:'FOUND',siren:SIREN,name:'EXEMPLE SERVICES',city:null},'the name to confirm comes with the refusal');
});
test('payment — without a company, or if Stripe refuses it, no payment page',async()=>{
 for(const c of [undefined,{siren:'123456783',name:'Exemple'},{siren:SIREN,name:'-'}]){const {r,calls}=await pay(c);assert.equal(r.status,400);assert.equal(r.body.code,'COMPANY_REQUIRED');assert.deepEqual(calls,[])}
 const failing=pay(GOOD,{updateFails:true});await assert.rejects(failing);
});
test('Stripe — the request sent for the customer, field by field',async()=>{
 const sent:{url:string;body:string}[]=[];
 const c=createStripeClient('k',(async(url:string,init:RequestInit)=>{sent.push({url,body:decodeURIComponent(String(init.body))});return new Response('{}')}) as unknown as typeof fetch);
 await c.updateCustomer!('cus_1',{name:'Exemple',invoice_settings:{custom_fields:[{name:'SIREN',value:'123 456 782'}]}});
 assert.equal(sent[0]!.url,'https://api.stripe.com/v1/customers/cus_1');
 assert.equal(sent[0]!.body,'name=Exemple&invoice_settings[custom_fields][0][name]=SIREN&invoice_settings[custom_fields][0][value]=123 456 782');
 await assert.rejects(async()=>c.updateCustomer!('../prices',{}));
 assert.equal(decodeURIComponent(formEncode({adaptive_pricing:{enabled:false}})),'adaptive_pricing[enabled]=false');
});
test('Solo, Pro, Équipe — a watch customer is not asked for a company again: the name stays beside its SIREN',async()=>{
 for(const known of [true,false]){let sent:any;
  const stripe={retrievePrice:async(id:string)=>({id,active:true,currency:'eur',unit_amount:9900,livemode:false,type:'recurring',billing_scheme:'per_unit',recurring:{interval:'month',interval_count:1}}),createCheckoutSession:async(p:unknown,key:string)=>{sent={p,key};return {id:'cs',url:'https://checkout.stripe.com/c/pay/cs'}}};
  const r=await startCheckout({userId:'u',email:null,body:{plan:'PRO'},origin:'https://x.test',now:0},{config,stripe:stripe as never,store:{getAccount:async()=>({stripe_customer_id:'cus_1'})} as never,companyKnown:async()=>known});
  assert.equal(r.status,200);assert.deepEqual(sent.p.customer_update,known?{address:'auto'}:{name:'auto',address:'auto'});assert.deepEqual(sent.p.tax_id_collection,known?undefined:{enabled:true});
  assert.equal(sent.key.includes('-known'),known);
 }
 assert.match(read('../app/api/v1/[...path]/route.ts'),/companyKnown:async payer=>\{const \{data\}=await db\.from\('watch_subscriptions'\)\.select\('id'\)\.eq\('owner_user_id',payer\)\.in\('status',\['ACTIVE','PAST_DUE'\]\)/);
});
test('euros — every payment page turns the currency conversion off',()=>{
 for(const f of ['../src/server/billing/checkout.ts','../src/server/billing/watch.ts']){const s=read(f);assert.equal(s.split('createCheckoutSession({').length,s.split('adaptive_pricing:{enabled:false}').length,f)}
});
test('page — the number once, the name confirmed or typed, the register read through the shared limit',()=>{
 const ui=read('../src/ui/v2/watch/WatchApp.tsx'),field=ui.slice(ui.indexOf('function CompanyField'),ui.indexOf('function WatchSubscribe'));
 for(const t of ['Votre entreprise','Numéro SIREN','C’est bien mon entreprise','Nom de votre entreprise','Le registre ne répond pas pour le moment.','Le registre ne donne pas de nom à ce numéro. Vérifiez-le. S’il est juste, écrivez le nom ici.','Écrivez les 9 chiffres de votre numéro.','Écrivez le nom de votre entreprise.'])assert.ok(field.includes(t),t);
 assert.match(read('../app/api/v1/[...path]/route.ts'),/readCompany\(siren,\{fetch,gate:registerGate\(createAdminClient\(\)\),allowed:/);
});
test('CGV — the weekly volume of the watch, as validated by the owner (28 Dec. 2026; « France métropolitaine », 400 a week: 2 Jan. 2027), from the catalogue',()=>{
 const s=read('../app/cgv/page.tsx');
 assert.ok(s.includes('La veille livre au plus {WATCH_WEEKLY_LIMIT} entreprises par semaine et par région ({WATCH_FRANCE_WEEKLY_LIMIT} pour la {WATCH_FRANCE_NAME}). Le nombre dépend des annonces publiées : aucun volume minimum n’est promis.'));
});

// Owner request (2 Jan. 2027): at the bottom of the invoice, the seller's name, address, SIREN and the VAT sentence; at the top, the
// buyer's SIREN under its own name. One place in the code: the day the VAT sentence changes, one line changes.
test('invoice — the seller’s text comes from the legal pages and from nowhere else',()=>{
 assert.equal(INVOICE_FOOTER,'Kevin Cardia\n1 rue Edmond Haraucourt, 31100 Toulouse, France\nSIREN 106 540 453\nTVA non applicable, article 293 B du CGI');
 assert.equal(INVOICE_FOOTER,[EDITOR.name,EDITOR.address,`SIREN ${EDITOR.siren}`,EDITOR.vatStatus].join('\n'));assert.equal(CUSTOMER_SIREN_FIELD,'SIREN du client');
 for(const f of ['watch.ts','checkout.ts','stripe-client.ts','webhook.ts'])assert.doesNotMatch(read(`../src/server/billing/${f}`).replace(/^\s*\/\/.*$/gm,''),/293 B|Haraucourt|106 540 453/,`${f}: the text is never copied`);
});
test('invoice — every customer carries it: a new one, one of before, and before the move to annual billing',async()=>{
 const sent:{url:string;body:string}[]=[];
 const c=createStripeClient('k',(async(url:string,init:RequestInit)=>{sent.push({url,body:decodeURIComponent(String(init.body).replace(/\+/g,' '))});return new Response('{"id":"cus_1"}')}) as unknown as typeof fetch);
 await c.createCustomer({email:'client@example.test',userId:'u1'},'k1');assert.ok(sent[0]!.body.includes(`invoice_settings[footer]=${INVOICE_FOOTER}`));
 const updates:unknown[]=[];
 const stripe={retrievePrice:async(id:string)=>({id,active:true,currency:'eur',unit_amount:9900,livemode:false,type:'recurring',billing_scheme:'per_unit',recurring:{interval:'month',interval_count:1}}),
  updateCustomer:async(...a:unknown[])=>{updates.push(a)},createCheckoutSession:async()=>({id:'cs',url:'https://checkout.stripe.com/c/pay/cs'})};
 const r=await startCheckout({userId:'u',email:null,body:{plan:'PRO'},origin:'https://x.test',now:0},{config,stripe:stripe as never,store:{getAccount:async()=>({stripe_customer_id:'cus_1'})} as never});
 assert.equal(r.status,200);assert.deepEqual(updates,[['cus_1',{invoice_settings:{footer:INVOICE_FOOTER}}]],'the SIREN written by a watch is left alone');
 const watch=read('../src/server/billing/watch.ts'),annual=watch.slice(watch.indexOf('export async function switchWatchToAnnual'));
 assert.ok(annual.indexOf('invoice_settings:{footer:INVOICE_FOOTER}')>0&&annual.indexOf('invoice_settings:{footer:INVOICE_FOOTER}')<annual.indexOf('updateSubscription(sub.id'),'written before the invoice of the year');
});
