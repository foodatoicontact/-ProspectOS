// Programme partenaires (052) — the server and browser logic with fakes: the ?ref= capture (sessionStorage only, never a
// cookie), the code sent with the sign-up, the Stripe webhook (invoice.paid and charge.refunded re-read from Stripe, the
// flag off changes nothing), the partner id in the Stripe metadata at checkout, the routes behind the flag, and the pages.
// The decisions themselves (attribution, window, idempotency, ledger, statements, visibility) are proven against the real
// database in tests/partner-program-db.mjs.
import test from 'node:test';
import assert from 'node:assert/strict';
import {readFileSync,existsSync} from 'node:fs';
import {normalizePartnerCode,refFromSearch,partnerSignupData,rememberRef,storedRef,REF_STORAGE_KEY,siretValid,invoiceAmounts,commissionOf,referralLink}
 from '../src/partners/model.ts';
import {partnersEnabled} from '../src/partners/flag.ts';
import {handleStripeWebhook,HANDLED_EVENTS} from '../src/server/billing/webhook.ts';
import {handlePartnerEvent,type PartnerStore} from '../src/server/billing/partners.ts';
import {startCheckout} from '../src/server/billing/checkout.ts';
import {billingConfig} from '../src/server/billing/config.ts';
import {signPayload} from '../src/server/billing/signature.ts';
import type {StripeApi,StripePrice,StripeSubscription,PartnerStripeApi,StripeInvoiceFull,StripeCharge} from '../src/server/billing/stripe-client.ts';
import type {BillingStore} from '../src/server/billing/store.ts';
import {handlePartners} from '../src/partners/api.ts';

const read=(p:string)=>readFileSync(new URL(p,import.meta.url),'utf8');
const KEY=['sk','test','unitfake000'].join('_');
const WHSEC=['whsec','unitfake000'].join('_');
const config=billingConfig({STRIPE_SECRET_KEY:KEY,STRIPE_WEBHOOK_SECRET:WHSEC,STRIPE_PRICE_BETA:'price_beta49',STRIPE_PRICE_PRO:'price_pro99',BILLING_ENABLED:'true',VERCEL_ENV:'preview'})!;
const USER='00000000-0000-4000-8000-000000000001',PARTNER='00000000-0000-4000-8000-0000000000aa';

// ── attribution in the browser ─────────────────────────────────────────────────────────────────────────────────────────
test('ref link: ?ref=CODE on any page is normalized and kept in sessionStorage only; a malformed code is dropped',()=>{
 assert.equal(normalizePartnerCode(' agence-a '),'AGENCEA');
 assert.equal(normalizePartnerCode('ab'),null);assert.equal(normalizePartnerCode('x'.repeat(21)),null);assert.equal(normalizePartnerCode('AG<script>'),null);
 assert.equal(refFromSearch('?utm=x&ref=conseilb'),'CONSEILB');assert.equal(refFromSearch('?ref='),null);assert.equal(refFromSearch(''),null);
 const mem=new Map<string,string>();const store={getItem:(k:string)=>mem.get(k)??null,setItem:(k:string,v:string)=>{mem.set(k,v)}};
 assert.equal(rememberRef(store,'?ref=agencea'),'AGENCEA');assert.equal(mem.get(REF_STORAGE_KEY),'AGENCEA');
 assert.equal(rememberRef(store,'?page=2'),null);assert.equal(mem.get(REF_STORAGE_KEY),'AGENCEA','a page without ref keeps the code of the tab');
 assert.equal(storedRef(store),'AGENCEA');
 const broken={getItem:()=>{throw Error('blocked')},setItem:()=>{throw Error('blocked')}};
 assert.equal(rememberRef(broken,'?ref=agencea'),'AGENCEA','blocked storage never breaks the page');assert.equal(storedRef(broken),'');assert.equal(storedRef(null),'');
 for(const f of ['../src/partners/model.ts','../src/partners/RefCapture.tsx','../src/partners/SignupCode.tsx'])assert.doesNotMatch(read(f),/document\.cookie|localStorage|Set-Cookie/i,`${f}: no cookie, no localStorage`);
 assert.match(read('../src/partners/RefCapture.tsx'),/window\.sessionStorage/);
});
test('sign-up: the code (from the link or typed, optional, editable) goes with the account; an empty or malformed one sends nothing',()=>{
 assert.deepEqual(partnerSignupData('agencea'),{partner_code:'AGENCEA'});assert.deepEqual(partnerSignupData(''),{});assert.deepEqual(partnerSignupData('?!'),{});
 const page=read('../app/page.tsx');
 assert.match(page,/data:\{terms_accepted_at:new Date\(\)\.toISOString\(\),terms_version:TERMS_VERSION,privacy_version:PRIVACY_VERSION,\.\.\.\(PARTNERS\?partnerSignupData\(partnerCode\):\{\}\),\.\.\.signupChoiceData\(window\.location\.search\)\}/);
 assert.match(page,/\{PARTNERS&&authView==='signup'&&<SignupCode value=\{partnerCode\} onChange=\{setPartnerCode\} locale=\{locale\}\/>\}/,'the field only with the flag, only at sign-up');
 const field=read('../src/partners/SignupCode.tsx');
 assert.match(field,/Code partenaire/);assert.doesNotMatch(field,/<input[^>]*\srequired/,'optional');
 // Owner decision (14 Dec. 2026): the client-facing sentence matches the privacy policy — VAT franchise, so never « HT »,
 // « hors taxes » or « excluding VAT » on the client side; the amounts are the amounts paid.
 assert.match(field,/Votre partenaire verra le nom de votre organisation, votre offre et les montants payés\./);
 assert.match(field,/Your partner will see the name of your organisation, your plan and the amounts paid\./);
 assert.doesNotMatch(field,/\bHT\b|hors taxes|excl(?:uding|\.)? VAT|tax(?:es)? excluded/i,'no « HT » on the client side');
 assert.match(read('../app/layout.tsx'),/<PartnerRefCapture\/>/);assert.doesNotMatch(read('../app/layout.tsx'),/process\.env/,'the layout stays flag-free');
 assert.match(read('../src/partners/RefCapture.tsx'),/if\(!PARTNERS\)return/);
});
test('flag: off unless NEXT_PUBLIC_PARTNERS_ENABLED is true or 1',()=>{
 for(const v of [undefined,'','0','false','yes'])assert.equal(partnersEnabled(v),false,String(v));
 for(const v of ['1','true',' TRUE '])assert.equal(partnersEnabled(v),true,v);
});
test('SIRET and amounts: the same Luhn rule as the database; HT paid in the invoice’s own proportion',()=>{
 assert.equal(siretValid('999 000 001 00019'),true);assert.equal(siretValid('99900000100010'),false);assert.equal(siretValid('35600000000001'),true,'La Poste');
 assert.deepEqual(invoiceAmounts({amount_paid:9900,total:9900,total_excluding_tax:9900}),{paid:9900,ht:9900});
 assert.deepEqual(invoiceAmounts({amount_paid:11880,total:11880,total_excluding_tax:9900}),{paid:11880,ht:9900},'VAT excluded');
 assert.deepEqual(invoiceAmounts({amount_paid:5940,total:11880,total_excluding_tax:9900}),{paid:5940,ht:4950},'part paid from the customer balance');
 assert.equal(invoiceAmounts({amount_paid:9900,total:0,total_excluding_tax:0}),null);assert.equal(invoiceAmounts({amount_paid:-1,total:1,total_excluding_tax:1}),null);
 assert.equal(commissionOf(9900,30),2970);assert.equal(referralLink('https://prospectos.fr/','AGENCEA'),'https://prospectos.fr/?ref=AGENCEA');
});

// ── Stripe webhook ─────────────────────────────────────────────────────────────────────────────────────────────────────
const sub:StripeSubscription={id:'sub_1',customer:'cus_1',status:'active',cancel_at_period_end:false,livemode:false,
 items:{data:[{price:{id:'price_pro99',unit_amount:9900,currency:'eur',recurring:{interval:'month',interval_count:1}},current_period_start:1790000000,current_period_end:1792600000}]},latest_invoice:{id:'in_1',status:'paid'}};
function fakes(inv:Partial<StripeInvoiceFull>={},ch:Partial<StripeCharge>={}){
 const calls:any[]=[];const recorded:any[]=[];
 const api:StripeApi={retrievePrice:async()=>{throw Error('no')},createCustomer:async()=>({id:'cus_1'}),createCheckoutSession:async()=>({id:'cs',url:null}),
  createPortalSession:async()=>({url:''}),retrieveSubscription:async id=>{calls.push(['subscription',id]);return sub}};
 const partnerApi:PartnerStripeApi={
  retrieveInvoice:async id=>{calls.push(['invoice',id]);return {id,status:'paid',customer:'cus_1',currency:'eur',livemode:false,amount_paid:11880,total:11880,total_excluding_tax:9900,status_transitions:{paid_at:1793000000},...inv}},
  retrieveCharge:async id=>{calls.push(['charge',id]);return {id,livemode:false,currency:'eur',amount:11880,amount_refunded:11880,customer:'cus_1',payment_intent:'pi_1',...ch}},
  invoiceForPaymentIntent:async pi=>{calls.push(['invoice_payment',pi]);return 'in_1'},
  updateCustomerMetadata:async()=>({}),
 };
 const store:BillingStore={getAccount:async()=>null,linkCustomer:async(_u,c)=>c,applyState:async()=>({outcome:'granted',user_id:USER})};
 const seen=new Set<string>();
 const pstore:PartnerStore={
  recordInvoice:async a=>{recorded.push(['invoice',a]);if(seen.has(a.invoiceId))return {outcome:'duplicate'};seen.add(a.invoiceId);return {outcome:'recorded'}},
  recordRefund:async a=>{recorded.push(['refund',a]);return {outcome:'recorded'}},
 };
 return {api,partnerApi,store,pstore,calls,recorded};
}
const signed=(event:Record<string,unknown>)=>{const t=Math.floor(Date.now()/1000);const raw=JSON.stringify(event);return {raw,header:`t=${t},v1=${signPayload(raw,WHSEC,t)}`}};
const evt=(type:string,object:Record<string,unknown>,id='evt_1')=>({id,type,livemode:false,data:{object}});

test('invoice.paid: the subscription is applied as before, then the invoice is RE-READ from Stripe and recorded once (HT amount)',async()=>{
 const f=fakes();const deps={config,stripe:f.api,store:f.store,partners:{stripe:f.partnerApi,store:f.pstore}};
 // The body claims another amount and customer: never read.
 const e=signed(evt('invoice.paid',{id:'in_1',subscription:'sub_1',amount_paid:1,customer:'cus_evil'}));
 const r=await handleStripeWebhook(e.raw,e.header,deps);
 assert.equal(r.status,200);assert.deepEqual(r.body,{received:true,outcome:'granted',partner:'recorded'});
 assert.deepEqual(f.recorded[0],['invoice',{eventId:'evt_1',invoiceId:'in_1',customerId:'cus_1',paidAt:new Date(1793000000*1000).toISOString(),paidCents:11880,paidHtCents:9900,currency:'eur'}]);
 assert.deepEqual(f.calls.map(c=>c[0]),['subscription','invoice']);
 const again=await handleStripeWebhook(e.raw,e.header,deps);
 assert.equal(again.body.partner,'duplicate','a replayed webhook never makes a second line (the database decides; proven in the DB test)');
});
test('charge.refunded: re-read, the invoice found through its payment, recorded as a negative line by the database',async()=>{
 const f=fakes();const deps={config,stripe:f.api,store:f.store,partners:{stripe:f.partnerApi,store:f.pstore}};
 const e=signed(evt('charge.refunded',{id:'ch_1',amount_refunded:999999},'evt_r1'));
 const r=await handleStripeWebhook(e.raw,e.header,deps);
 assert.deepEqual(r.body,{received:true,partner:'recorded'});
 assert.deepEqual(f.recorded[0],['refund',{eventId:'evt_r1',chargeId:'ch_1',invoiceId:'in_1',refundedTotalCents:11880}]);
 assert.ok(!f.calls.some(c=>c[0]==='subscription'),'a refund never re-reads or changes the subscription');
 const legacy=fakes({},{invoice:'in_9'});
 await handlePartnerEvent(evt('charge.refunded',{id:'ch_2'}),false,{stripe:legacy.partnerApi,store:legacy.pstore});
 assert.equal(legacy.recorded[0][1].invoiceId,'in_9');assert.ok(!legacy.calls.some(c=>c[0]==='invoice_payment'));
});
test('flag OFF (no partner deps): the webhook is exactly as before — charge.refunded ignored, invoice.paid without a partner line',async()=>{
 const f=fakes();const deps={config,stripe:f.api,store:f.store};
 const e=signed(evt('charge.refunded',{id:'ch_1'}));
 assert.deepEqual((await handleStripeWebhook(e.raw,e.header,deps)).body,{received:true,ignored:true});
 const p=signed(evt('invoice.paid',{id:'in_1',subscription:'sub_1'}));
 assert.deepEqual((await handleStripeWebhook(p.raw,p.header,deps)).body,{received:true,outcome:'granted'});
 assert.deepEqual(f.calls.map(c=>c[0]),['subscription'],'no invoice or charge read');assert.equal(f.recorded.length,0);
 assert.deepEqual([...HANDLED_EVENTS].sort(),['checkout.session.completed','customer.subscription.created','customer.subscription.deleted','customer.subscription.updated','invoice.paid','invoice.payment_failed']);
});
test('webhook guards: a TEST invoice never counts on LIVE; an unpaid invoice or inconsistent amounts make no line',async()=>{
 for(const [inv,outcome] of [[{livemode:true},'livemode_mismatch'],[{status:'open'},'not_paid'],[{total:0},'invalid_amounts'],[{status_transitions:{}},'not_paid']] as const){
  const f=fakes(inv as Partial<StripeInvoiceFull>);
  assert.equal((await handlePartnerEvent(evt('invoice.paid',{id:'in_1'}),false,{stripe:f.partnerApi,store:f.pstore})).outcome,outcome);
  assert.equal(f.recorded.length,0);
 }
 const f=fakes();assert.equal((await handlePartnerEvent(evt('invoice.paid',{id:'../x'}),false,{stripe:f.partnerApi,store:f.pstore})).outcome,'ignored');
});

// ── checkout metadata ──────────────────────────────────────────────────────────────────────────────────────────────────
const price=(id:string,unit:number):StripePrice=>({id,active:true,currency:'eur',unit_amount:unit,livemode:false,recurring:{interval:'month',interval_count:1},type:'recurring'});
function checkoutFakes(existing:boolean){
 const calls:any[]=[];
 const api:StripeApi={retrievePrice:async id=>price(id,id==='price_pro99'?9900:4900),createCustomer:async(params,key)=>{calls.push(['customer',params,key]);return {id:'cus_new'}},
  createCheckoutSession:async(params,key)=>{calls.push(['session',params,key]);return {id:'cs',url:'https://checkout.stripe.com/c/pay/cs'}},
  createPortalSession:async()=>({url:''}),retrieveSubscription:async()=>sub,updateCustomerMetadata:async(id,m)=>{calls.push(['update',id,m]);return {}}};
 const store:BillingStore={getAccount:async()=>existing?{user_id:USER,stripe_customer_id:'cus_old',stripe_subscription_id:null,stripe_price_id:null,plan:null,subscription_status:null,current_period_start:null,current_period_end:null,cancel_at_period_end:false}:null,
  linkCustomer:async(_u,c)=>c,applyState:async()=>({outcome:'x',user_id:null})};
 return {api,store,calls};
}
test('checkout: the referring partner id is copied into the Stripe customer and subscription metadata; without it, nothing changes',async()=>{
 const a=checkoutFakes(false);
 await startCheckout({userId:USER,email:'c@x.test',body:{plan:'PRO'},origin:'https://p.test'},{config,stripe:a.api,store:a.store,partnerOf:async()=>PARTNER});
 assert.equal(a.calls.find(c=>c[0]==='customer')[1].partnerId,PARTNER);
 const s=a.calls.find(c=>c[0]==='session')[1];
 assert.deepEqual(s.metadata,{prospectos_user_id:USER,prospectos_plan:'PRO',prospectos_partner_id:PARTNER});assert.deepEqual(s.subscription_data.metadata,s.metadata);
 const b=checkoutFakes(true);
 await startCheckout({userId:USER,email:'c@x.test',body:{plan:'PRO'},origin:'https://p.test'},{config,stripe:b.api,store:b.store,partnerOf:async()=>PARTNER});
 assert.deepEqual(b.calls.find(c=>c[0]==='update'),['update','cus_old',{prospectos_partner_id:PARTNER}]);
 const c=checkoutFakes(false);
 await startCheckout({userId:USER,email:'c@x.test',body:{plan:'PRO'},origin:'https://p.test'},{config,stripe:c.api,store:c.store});
 assert.deepEqual(c.calls.find(x=>x[0]==='session')[1].metadata,{prospectos_user_id:USER,prospectos_plan:'PRO'},'flag off: the metadata is exactly as before');
 assert.deepEqual(c.calls.find(x=>x[0]==='customer')[1],{email:'c@x.test',userId:USER});
});

// ── routes, pages, job ─────────────────────────────────────────────────────────────────────────────────────────────────
const json=(v:unknown,s=200)=>new Response(JSON.stringify(v),{status:s});
test('routes: 404 with the flag off; the database answers the rest (the partner reads only partner_space)',async()=>{
 const rpc:any[]=[];const db={rpc:async(fn:string,args:unknown)=>{rpc.push([fn,args]);return {data:{ok:true},error:null}}} as any;
 const off=await handlePartners(new Request('http://x/api/v1/partners/me'),['partners','me'],db,json,{enabled:false,origin:'https://p.test'});
 assert.equal(off!.status,404);assert.equal(rpc.length,0);
 assert.equal(await handlePartners(new Request('http://x'),['projects'],db,json,{enabled:true,origin:'https://p.test'}),null);
 await handlePartners(new Request('http://x/api/v1/partners/me'),['partners','me'],db,json,{enabled:true,origin:'https://p.test'});
 assert.deepEqual(rpc.at(-1),['partner_space',{}]);
 const bad=await handlePartners(new Request('http://x',{method:'POST',body:JSON.stringify({name:'A',company:'B',siret:'1',email:'x',code:'a',rate_percent:30})}),['partners','admin','partners'],db,json,{enabled:true,origin:'https://p.test'});
 assert.equal(bad!.status,422);
 await handlePartners(new Request('http://x',{method:'POST',body:JSON.stringify({name:'Alice Martin',company:'Agence Exemple',siret:'99900000100019',email:'a@b.test',code:'agence-a',rate_percent:30})}),['partners','admin','partners'],db,json,{enabled:true,origin:'https://p.test'});
 assert.deepEqual(rpc.at(-1),['create_partner',{p_name:'Alice Martin',p_company:'Agence Exemple',p_siret:'99900000100019',p_email:'a@b.test',p_code:'AGENCEA',p_rate_percent:30}]);
 const paid=await handlePartners(new Request('http://x',{method:'POST',body:JSON.stringify({paid_on:'2026-12-05',reference:'VIR-2026-12'})}),['partners','admin','statements','00000000-0000-4000-8000-000000000001','paid'],db,json,{enabled:true,origin:'https://p.test'});
 assert.equal(paid!.status,200);assert.equal(rpc.at(-1)[0],'mark_partner_statement_paid');
 const deny={rpc:async()=>({data:null,error:{message:'Admin access required',code:'42501'}})} as any;
 assert.equal((await handlePartners(new Request('http://x/api/v1/partners/admin'),['partners','admin'],deny,json,{enabled:true,origin:'https://p.test'}))!.status,403);
});
test('pages and job: behind the flag; the public page through the legal envelope with its form; the job on the 1st only',()=>{
 for(const f of ['../app/partenaires/espace/page.tsx','../app/partenaires/admin/page.tsx'])assert.match(read(f),/if\(!PARTNERS\)notFound\(\)/,f);
 assert.match(read('../app/partenaires/page.tsx'),/if\(!PARTNERS\|\|!PARTNER_TERMS_VERSION_DATE\)notFound\(\)/,'the public page needs the flag AND a version date');
 assert.match(read('../app/partenaires/page.tsx'),/<LegalPage /);assert.match(read('../app/partenaires/page.tsx'),/<PartnerApplicationForm/);
 for(const f of ['../app/partenaires/espace/page.tsx','../app/partenaires/admin/page.tsx'])assert.match(read(f),/robots:\{index:false,follow:false\}/,f);
 const cron=read('../app/api/cron/partner-statements/route.ts');
 assert.match(cron,/partnersEnabledIn\(process\.env\)/);assert.match(cron,/generate_partner_statements/);assert.match(cron,/authorization/i);
 assert.match(read('../vercel.json'),/"\/api\/cron\/partner-statements"/);
 const form=read('../app/api/public/partenaires/route.ts');
 assert.match(form,/submit_partner_application/);assert.match(form,/hitForAddress/);assert.match(form,/partnersEnabledIn\(process\.env\)/);
 assert.ok(existsSync(new URL('../docs/PARTNERS.md',import.meta.url)));
});
// Owner decision (13 Dec. 2026): with the flag on (partner space and cockpit open), no « Devenir partenaire » application
// is accepted while the conditions are unpublished — the same rule as the 404 of /partenaires, checked first in the route.
test('applications: refused while the conditions are unpublished, whatever the flag',async()=>{
 const {partnerApplicationsOpen,PARTNER_TERMS_VERSION_DATE}=await import('../src/partners/terms.ts');
 assert.equal(PARTNER_TERMS_VERSION_DATE,'','the conditions are not published yet');
 assert.equal(partnerApplicationsOpen(true),false,'flag on, no version date: refused');
 assert.equal(partnerApplicationsOpen(true,'  '),false);
 assert.equal(partnerApplicationsOpen(false,'1er janvier 2027'),false,'flag off: refused');
 assert.equal(partnerApplicationsOpen(true,'1er janvier 2027'),true,'published and flag on: accepted');
 const route=read('../app/api/public/partenaires/route.ts');
 const post=route.slice(route.indexOf('export async function POST('));
 const guard=post.indexOf("if(!partnerApplicationsOpen(partnersEnabledIn(process.env)))return json(404,{error:'NOT_FOUND'})");
 assert.ok(guard>0,'the route checks the publication');
 for(const later of ['request.headers','throttle(','createAdminClient()','hitForAddress(','request.text()','submit_partner_application'])
  assert.ok(guard<post.indexOf(later),`refused before ${later}`);
 assert.doesNotMatch(post,/if\(!partnersEnabledIn\(process\.env\)\)return/,'never the flag alone');
});
// Owner decision (13 Dec. 2026, contrat v3 art. B4, conditions art. 9): the partner sees the organization's name, its
// sign-up date, status, offer and HT amounts — never an e-mail, a phone or a person's name (the view cannot render one).
test('space: the organization, sign-up, status, offer and HT amounts — never an e-mail, a phone or a person',()=>{
 const views=read('../src/ui/v2/partners/PartnerViews.tsx');
 assert.match(views,/c\.organization/);assert.match(views,/l\.organization/);
 assert.doesNotMatch(views,/\.email\b|phone|telephone|téléphone\b(?! ni)|first_name|last_name|owner_name|client_name/i);
 const m088=read('../db/migrations/088_partner_space.sql');
 const view=m088.slice(m088.indexOf('function prospectos_private.partner_client_view'),m088.indexOf('function prospectos_private.partner_statement_view'));
 const keys=[...view.matchAll(/'(\w+)',/g)].map(m=>m[1]).filter(k=>['organization','signed_up_on','status','offer','ht_cents','commission_until'].includes(k)||/email|phone|name/.test(k));
 assert.deepEqual([...new Set(keys)].sort(),['commission_until','ht_cents','offer','organization','signed_up_on','status'],'the closed list of what a partner sees of a client');
 assert.doesNotMatch(view,/auth\.users|email|phone/i,'never read from the client’s account');
});

// ── conditions (owner's text v2, validated article by article on 13 Dec. 2026 — contrat d'apport d'affaires v3) ───────────
// Owner decision (13 Dec. 2026): the conditions v2 replace the text of 25 nov. 2026 (attribution by written presentation,
// commission on subscriptions and dedicated watch, no payout threshold, payment within 30 days of the partner's invoice,
// what the partner sees, article 11). The text exactly as validated. Only « [date de mise en ligne] » is a constant.
const OWNER_TEXT=`CONDITIONS DU PROGRAMME PARTENAIRES PROSPECTOS
Version du [date de mise en ligne]

1. Objet
Le programme partenaires permet à des professionnels de recommander ProspectOS et de percevoir une commission sur les abonnements payés par les clients qu'ils apportent.

2. Partenaires éligibles
Le programme est ouvert aux professionnels immatriculés (numéro SIRET obligatoire). Chaque candidature est examinée par ProspectOS, qui peut l'accepter ou la refuser sans avoir à se justifier. Le partenaire reçoit un code et un lien personnels.

3. Client apporté
Est considéré comme apporté un client qui crée un nouveau compte ProspectOS en utilisant le lien ou le code du partenaire, ou qui a été présenté par écrit à ProspectOS par le partenaire avant son inscription. Le code doit être renseigné au moment de l'inscription et ne peut pas être ajouté après coup. Un compte existant, ou un compte créé par le partenaire pour lui-même, n'ouvre droit à aucune commission.

4. Commission
Le partenaire perçoit 30 % du montant hors taxes effectivement encaissé par ProspectOS au titre des abonnements et des prestations de veille du client apporté, options comprises, après déduction des remises, pendant les 12 mois qui suivent son premier paiement. Les périodes d'essai gratuites ne donnent lieu à aucune commission. En cas de remboursement, la commission correspondante est déduite du solde du partenaire.

5. Relevé et versement
Un relevé mensuel est disponible dans l'espace partenaire. Le partenaire émet une facture du montant du relevé. Toute commission due est versée par virement, quel qu'en soit le montant, dans les 30 jours suivant la réception de cette facture.

6. Engagements du partenaire
Le partenaire recommande ProspectOS de façon loyale et exacte. Sont interdits : l'envoi de messages non sollicités en masse, l'automatisation de la prospection sur LinkedIn, l'achat de publicités sur le nom ProspectOS, toute promesse de résultat ou de fonctionnalité que l'outil ne propose pas, et toute pratique contraire au RGPD. Le partenaire agit en toute indépendance : il n'est ni salarié ni mandataire de ProspectOS et ne peut prendre aucun engagement en son nom.

7. Manquement
En cas de manquement à ces conditions ou de fraude, ProspectOS peut suspendre le partenaire et annuler les commissions liées aux clients concernés.

8. Durée, résiliation et modification
Chaque partie peut mettre fin à sa participation à tout moment, avec un préavis de 30 jours. Les commissions sur les paiements encaissés avant la date de fin restent dues. Les commissions sur les clients apportés avant la date de fin restent dues jusqu'au terme de leur période de 12 mois. ProspectOS peut modifier ces conditions en prévenant les partenaires 30 jours à l'avance ; les nouvelles conditions ne s'appliquent qu'aux clients apportés après leur entrée en vigueur.

9. Données personnelles
Pour chaque client qu'il a apporté, le partenaire voit le nom de l'organisation, sa date d'inscription, son statut, son offre et les montants hors taxes encaissés. Il ne reçoit aucune coordonnée (e-mail, téléphone) ni nom de personne, ni aucune information sur les autres clients ou sur les données de prospection de ProspectOS. Les données du partenaire (nom, entreprise, SIRET, e-mail) sont utilisées uniquement pour gérer le programme et les versements. Voir la politique de confidentialité.

10. Droit applicable
Ces conditions sont soumises au droit français. Tout litige relève des tribunaux de Toulouse.

11. Dispositions générales
Lorsqu'un contrat d'apport d'affaires a été signé entre ProspectOS et le partenaire, ce contrat prévaut sur les présentes conditions.`;
test('conditions: the owner\'s text word for word, only the version date is a constant (empty: the public page stays hidden)',async()=>{
 const t=await import('../src/partners/terms.ts');
 const rendered=[t.PARTNER_CONDITIONS_TITLE,t.partnerConditionsVersion('[date de mise en ligne]'),...t.PARTNER_CONDITIONS.map(c=>`\n${c.title}\n${c.text}`)].join('\n');
 assert.equal(rendered,OWNER_TEXT);
 assert.equal(t.PARTNER_TERMS_VERSION_DATE,'','no date until the owner switches the programme back on');
});
// Owner decision (13 Dec. 2026, migration 088): no payout threshold; payment within 30 days of the partner's invoice.
test('figures: the 30 %, 12 months and 30 days shown come from the constants the commissions are computed with — and match migrations 052/088',async()=>{
 const m=await import('../src/partners/model.ts');const t=await import('../src/partners/terms.ts');
 const sql=read('../db/migrations/052_partner_program.sql');const m088=read('../db/migrations/088_partner_space.sql');
 // The database computes with these values: the partner's default rate, the 12-month window, no threshold, invoice + 30 days.
 assert.match(sql,new RegExp(`rate_percent numeric\\(5,2\\) not null default ${m.DEFAULT_RATE_PERCENT} `));
 assert.match(m088,new RegExp(`p_paid_at>=first_at\\+interval '${m.COMMISSION_MONTHS} months'`));
 assert.match(m088,new RegExp(`at>=first_at\\+interval '${m.COMMISSION_MONTHS} months'`),'the dedicated watch: the same window');
 assert.match(m088,new RegExp(`bal,${m.PAYOUT_THRESHOLD_CENTS},bal>${m.PAYOUT_THRESHOLD_CENTS}`));
 assert.match(m088,new RegExp(`'threshold_cents',${m.PAYOUT_THRESHOLD_CENTS},`));
 assert.match(m088,new RegExp(`'due_on',i\\.received_on\\+${m.PAYMENT_DAYS}`));
 assert.equal(m.DEFAULT_RATE_PERCENT,30);assert.equal(m.COMMISSION_MONTHS,12);assert.equal(m.PAYOUT_THRESHOLD_CENTS,0);assert.equal(m.PAYMENT_DAYS,30);
 // The page writes them from the constants: changing a constant changes the page; no figure is typed in the text.
 const src=read('../src/partners/terms.ts');
 assert.doesNotMatch(src.replace(/^\/\/.*$/gm,''),/\b30 %|\b12 (premiers )?mois|\b50 €/,'no hand-typed figure in terms.ts');
 const page=[...t.PARTNER_SUMMARY,...t.PARTNER_CONDITIONS.map(c=>c.text)].join('\n');
 assert.ok(page.includes(`${m.DEFAULT_RATE_PERCENT} %`)&&page.includes(`${m.COMMISSION_MONTHS} mois`)&&page.includes(`${m.PAYMENT_DAYS} jours suivant la réception`));
 assert.equal(m.commissionOf(9900,m.DEFAULT_RATE_PERCENT),2970,'30 % of 99,00 € HT, as the database computes it (tests/partner-program-db.mjs)');
 for(const f of ['../src/ui/v2/partners/PartnerViews.tsx','../src/ui/v2/partners/PartnerAdminView.tsx','../src/partners/api.ts','../app/partenaires/page.tsx'])
  assert.doesNotMatch(read(f),/\b12 premiers mois|\b50 €|\b30 %/,`${f}: figures from the constants`);
});
// Owner decision (13 Dec. 2026): no payout minimum — no text may announce a threshold, a carry-over or « à partir de … € ».
test('no minimum: the public page, the space, the cockpit, the API messages and the CSV never mention a threshold',async()=>{
 const t=await import('../src/partners/terms.ts');
 const texts=[...t.PARTNER_SUMMARY,...t.PARTNER_CONDITIONS.map(c=>c.text),read('../src/ui/v2/partners/PartnerViews.tsx'),read('../src/ui/v2/partners/PartnerAdminView.tsx'),
  read('../src/ui/v2/partners/model.ts'),read('../src/partners/api.ts'),read('../src/ui/v2/partners/adminActions.ts'),read('../app/partenaires/page.tsx'),read('../docs/PARTNERS.md')];
 for(const x of texts)assert.doesNotMatch(x,/\bminimum\b|\bseuil|report[ée]s?\b|à partir de [0-9 ]+(,[0-9]+)? ?€/i);
});
test('CSV: a 1 € statement reads « en attente de facture », then « à payer avant le … »; organization names only',async()=>{
 const u=await import('../src/ui/v2/partners/model.ts');
 const base={partner:{company:'Agence Exemple',code:'AGENCEEX'},lines:[{organization:'Boulangerie; Fictive',occurred_at:'2026-11-03T09:00:00Z',kind:'COMMISSION' as const,source:'STRIPE' as const,base_ht_cents:334,rate_percent:30,amount_cents:100}]};
 const st={id:'x',month:'2026-11-01',referred_count:1,paying_clients:1,payments_count:1,month_commissions_cents:100,balance_cents:100,due_cents:100,superseded:false,paid:null};
 const a=u.statementCsv({...base,statement:{...st,state:'AWAITING_INVOICE',invoice_received_on:null,due_on:null}});
 assert.ok(a.startsWith('\ufeffRelevé partenaire;Agence Exemple\r\n'));
 assert.match(a,/État;En attente de facture/);assert.match(a,/Solde \(€\);1,00/);
 assert.match(a,/2026-11-03;"Boulangerie; Fictive";Paiement;Abonnement;3,34;30;1,00/);
 const b=u.statementCsv({...base,statement:{...st,state:'TO_PAY',invoice_received_on:'2026-12-03',due_on:'2027-01-02'}});
 assert.match(b,/État;À payer avant le 2 janv\. 2027/);
 assert.equal(u.statementCsvName('AGENCEEX','2026-11-01'),'releve-agenceex-2026-11.csv');
});
test('privacy policy: section 13 states what the programme keeps, and the 6-month deletion is the one migration 053 applies',()=>{
 const page=read('../app/confidentialite/page.tsx');
 assert.match(page,/<h2>13\. Programme partenaires<\/h2>/);
 assert.match(page,/nom, entreprise, SIRET, adresse e-mail, message de candidature et, pour les partenaires retenus, coordonnées de versement/);
 assert.match(page,/exécution du contrat \(les conditions du programme partenaires\) et respect des obligations comptables/);
 assert.match(page,/supprimée automatiquement au plus tard 6 mois après son envoi/);
 assert.match(page,/uniquement pour calculer la commission du partenaire/);
 // Owner decision (13 Dec. 2026, partner space 088): the partner sees the organization's name, sign-up date, status, offer
 // and HT amounts — never a person's name (unless used as the organization's name), e-mail, phone or prospecting data.
 assert.doesNotMatch(page,/ne reçoit que des montants/);
 assert.match(page,/il voit, pour le calcul de sa commission : le nom de votre organisation, votre date d’inscription, votre statut \(essai, abonné, résilié\), votre offre et les montants que vous avez payés/);
 assert.match(page,/Il ne voit jamais le nom d’une personne, sauf si vous l’avez utilisé comme nom d’organisation, ni votre e-mail, votre téléphone ou vos données de prospection/);
 assert.match(page,/Ce n’est pas un cookie/);
 const m=read('../db/migrations/053_partner_applications_retention.sql');
 assert.match(m,/a\.created_at<now\(\)-interval '6 months'/);
 assert.match(m,/'partner_applications',public\.purge_partner_applications\(\)/);
});
