// Owner requests (28 Dec. 2026) — what happens after a watch is paid: the e-mails (texts, one sending, never two), « Votre veille » with
// companies to call before the first Monday, the way to /veille from the menu, the subscription page and a new sign-up.
// What is owed and claimed is proven on a real database in tests/watch-mails-db.mjs.
import test from 'node:test';
import assert from 'node:assert/strict';
import {readFileSync} from 'node:fs';
import {watchMail,WATCH_MAIL_KINDS,type WatchMailFacts} from '../src/watch/mails.ts';
import {sendWatchMails,OUTBOX_BATCH,type OwedMail} from '../src/watch/outbox.ts';
import {smtpTransportFrom,type OutgoingMail,type SendResult} from '../src/mail/transport.ts';
import {starterCompanies,starterSince,todayTarget,STARTER_LIMIT,TODAY_DEPARTMENTS} from '../src/watch/starter.ts';
import {appAddress,placeFrom,comesFromWatch,WATCH_SIGN_UP,type AppPlace} from '../src/ui/v2/shell/address.ts';
import {confirmationRedirect} from '../src/domain/auth-ux.ts';
import {trialBanner,WATCH_BODY,type TrialStatus} from '../src/trial/model.ts';
import {handleWatch} from '../src/watch/api.ts';
import {eventSummary} from '../src/cockpit/model.ts';
const read=(p:string)=>readFileSync(new URL(p,import.meta.url),'utf8');
const SITE='https://prospectos.fr',CONTACT='contact@prospectos.fr';
const facts=(kind:WatchMailFacts['kind'],o:Partial<WatchMailFacts>={}):WatchMailFacts=>({kind,scope:'REGIONS',regions:['11'],trade_key:'securite-incendie',interval:'month',status:'ACTIVE',
 first_delivery_on:'2027-01-04',current_period_end:'2027-01-28T09:35:26Z',cancel_at_period_end:false,subscription_id:'sub_1AbC',...o});
// Amounts are written with non-breaking spaces.
const sp=(t:string)=>t.replace(/[\u00a0\u202f]/g,' ');
const plain=(h:string)=>h.replace(/<style[\s\S]*?<\/style>|<head>[\s\S]*?<\/head>|<[^>]+>/g,' ').replace(/&amp;/g,'&').replace(/\s+/g,' ');

test('customer — « Votre veille est active »: trade, zone, amount, first list, the watch, the invoices and the cancellation, an address to answer',()=>{
 const m=watchMail(facts('CUSTOMER_ACTIVE'),SITE,CONTACT);
 assert.equal(m.subject,'Votre veille est active');
 for(const body of [sp(m.text),sp(plain(m.html))])for(const s of ['C’est fait, votre veille est active.','Sécurité incendie','Île-de-France','179 € par mois','lundi 4 janvier 2027','Voir ma veille','« Gérer mon abonnement »','Vos factures','résiliation',CONTACT])
  assert.ok(body.includes(s),`${s} — ${body.slice(0,120)}`);
 assert.ok(m.text.includes(`${SITE}/veille`));assert.ok(m.html.includes(`href="${SITE}/veille"`));
 const year=sp(watchMail(facts('CUSTOMER_ACTIVE',{interval:'year',regions:['11','28']}),SITE,CONTACT).text);
 assert.match(year,/Île-de-France, Normandie/);assert.match(year,/2\s?390 € par an/);
 assert.match(sp(watchMail(facts('CUSTOMER_ACTIVE',{scope:'FRANCE',regions:[]}),SITE,CONTACT).text),/France entière[\s\S]*399 € par mois/);
});
test('administrator — a new watch, a refused payment, a cancellation: zone, trade and amount in the subject, Stripe’s own page, no customer name',()=>{
 const m=(k:WatchMailFacts['kind'],o:Partial<WatchMailFacts>={})=>watchMail(facts(k,o),SITE,CONTACT);
 assert.equal(sp(m('ADMIN_NEW').subject),'Nouvel abonnement : Sécurité incendie, Île-de-France, 179 € par mois');
 assert.equal(sp(m('ADMIN_PAYMENT_FAILED',{status:'PAST_DUE'}).subject),'Paiement refusé : Sécurité incendie, Île-de-France, 179 € par mois');
 assert.equal(sp(m('ADMIN_CANCELED',{cancel_at_period_end:true}).subject),'Résiliation : Sécurité incendie, Île-de-France, 179 € par mois');
 assert.ok(m('ADMIN_NEW').html.includes('href="https://dashboard.stripe.com/subscriptions/sub_1AbC"'));
 assert.ok(m('ADMIN_NEW',{subscription_id:'x"><script>'}).html.includes('href="https://dashboard.stripe.com/subscriptions"'));
 // What is true when the e-mail leaves, not when it was owed.
 assert.match(m('ADMIN_PAYMENT_FAILED',{status:'PAST_DUE'}).text,/Aucune liste ne part tant que le paiement n’est pas passé/);
 assert.match(m('ADMIN_PAYMENT_FAILED').text,/passé depuis : rien à faire/);
 assert.match(m('ADMIN_CANCELED',{cancel_at_period_end:true}).text,/continuent jusqu’au 28 janvier 2027/);
 assert.match(m('ADMIN_CANCELED',{status:'CANCELED'}).text,/Plus aucune liste ne part/);
 assert.match(m('ADMIN_CANCELED').text,/puis il l’a gardée : rien à faire/);
});
test('every e-mail — house wording: no long dash, no « HT », no promise the product does not keep; nothing loaded from outside; values escaped',()=>{
 for(const k of WATCH_MAIL_KINDS){const m=watchMail(facts(k),SITE,CONTACT);
  assert.doesNotMatch(m.subject+m.text+plain(m.html),/—|–|\bHT\b|hors taxes|fusion|absor|déménag|établissement/i,k);
  assert.doesNotMatch(m.html,/<img|<script|<link|url\(|@import|box-shadow|gradient/i,k);
  assert.doesNotMatch(m.subject,/[\r\n]/);
  for(const [,url] of m.html.matchAll(/(?:href|src)="([^"]+)"/g))assert.match(url!,/^https:\/\/(prospectos\.fr|dashboard\.stripe\.com)\//);
 }
 const odd=watchMail(facts('ADMIN_NEW',{trade_key:'<b>x</b>\r\nBcc: a@b'}),SITE,CONTACT);
 assert.ok(!odd.html.includes('<b>x</b>'));assert.doesNotMatch(odd.subject,/[\r\n]/);
});

function outbox(owed:Partial<OwedMail>[],answer:(m:OutgoingMail)=>SendResult|Promise<SendResult>,o:{address?:string|null|Error}={}){
 const finished:any[]=[],sent:OutgoingMail[]=[];let claims=0;
 return {finished,sent,claims:()=>claims,run:()=>sendWatchMails({rpc:async(n,a)=>{if(n==='claim_watch_mails'){claims++;assert.equal(a.p_limit,OUTBOX_BATCH);return owed}
   assert.equal(n,'finish_watch_mail');finished.push([a.p_id,a.p_result,a.p_code,a.p_retry_seconds]);return {outcome:'recorded'}},
  addressOf:async()=>{if(o.address instanceof Error)throw o.address;return o.address===undefined?'client@exemple.fr':o.address},
  send:async m=>{sent.push(m);return answer(m)},adminTo:CONTACT,contact:CONTACT,siteUrl:SITE,mailDomain:'prospectos.fr'})};
}
const row=(id:number,kind:WatchMailFacts['kind']):Partial<OwedMail>=>({...facts(kind),id,owner_user_id:'u1'});
test('sending — the customer’s to the account’s address, the alerts to the administrator; each result written down once',async()=>{
 const x=outbox([row(1,'CUSTOMER_ACTIVE'),row(2,'ADMIN_NEW')],()=>({kind:'SENT',providerMessageId:'1'}));
 assert.deepEqual(await x.run(),{sent:2,later:0,lost:0});
 assert.deepEqual(x.sent.map(m=>[m.to,m.replyTo,m.transactional,m.messageId]),[['client@exemple.fr',CONTACT,true,'<watch-mail-1@prospectos.fr>'],[CONTACT,CONTACT,true,'<watch-mail-2@prospectos.fr>']]);
 assert.deepEqual(x.finished.map(f=>f.slice(0,3)),[[1,'SENT',null],[2,'SENT',null]]);
});
test('sending — refused before leaving: later, same identifier; perhaps gone: never again; one failure never stops the next e-mail',async()=>{
 const answers:SendResult[]=[{kind:'RETRY',code:'SMTP_451',retryAfterSeconds:300},{kind:'AUTH',code:'SMTP_AUTH'},{kind:'UNCERTAIN',code:'SMTP_TIMEOUT'},{kind:'BOUNCED',code:'SMTP_RECIPIENT_REJECTED'}];
 const x=outbox([1,2,3,4].map(i=>row(i,'CUSTOMER_ACTIVE')),()=>answers.shift()!);
 assert.deepEqual(await x.run(),{sent:0,later:2,lost:2});
 assert.deepEqual(x.finished,[[1,'RETRY','SMTP_451',300],[2,'RETRY','SMTP_AUTH',3600],[3,'UNCERTAIN','SMTP_TIMEOUT',900],[4,'FAILED','SMTP_RECIPIENT_REJECTED',900]]);
 const broken=outbox([row(1,'CUSTOMER_ACTIVE'),row(2,'ADMIN_NEW')],m=>{if(m.to===CONTACT)return {kind:'SENT',providerMessageId:null};throw Error('client@exemple.fr refused')});
 await broken.run();assert.deepEqual(broken.finished.map(f=>f.slice(0,3)),[[1,'UNCERTAIN','SEND_FAILED'],[2,'SENT',null]],'an unclear end is never tried again, and no address is written down');
});
test('sending — an address not read is tried again; an account without address is not; nothing waiting, nothing sent',async()=>{
 const later=outbox([row(1,'CUSTOMER_ACTIVE')],()=>assert.fail('not sent'),{address:Error('x')});await later.run();assert.deepEqual(later.finished,[[1,'RETRY','NOT_READY',900]]);
 const none=outbox([row(1,'CUSTOMER_ACTIVE')],()=>assert.fail('not sent'),{address:null});await none.run();assert.deepEqual(none.finished.map(f=>f.slice(0,3)),[[1,'FAILED','NO_ADDRESS']]);
 const empty=outbox([],()=>assert.fail('not sent'));assert.deepEqual(await empty.run(),{sent:0,later:0,lost:0});assert.deepEqual(empty.finished,[]);
});
test('transport — the page beside the text, an address to answer, and no « se désabonner » on a message about a paid contract',async()=>{
 const seen:any[]=[];const t=smtpTransportFrom({host:'h',port:465,secure:true,user:'u',pass:'p',fromEmail:CONTACT,fromName:'ProspectOS'} as never,{createTransport:()=>({sendMail:async(m:unknown)=>{seen.push(m);return {accepted:['x'],rejected:[],messageId:'1'}},close(){}})} as never);
 await t.send({to:'a@b.fr',subject:'s',text:'t',html:'<p>t</p>',replyTo:CONTACT,transactional:true,messageId:'<1@p>'});await t.send({to:'a@b.fr',subject:'s',text:'t',messageId:'<2@p>'});
 assert.deepEqual([seen[0].html,seen[0].replyTo,seen[0].headers],['<p>t</p>',CONTACT,{}]);
 assert.equal('html' in seen[1],false);assert.equal('replyTo' in seen[1],false);assert.deepEqual(seen[1].headers,{'List-Unsubscribe':`<mailto:${CONTACT}?subject=STOP>`},'every other message is unchanged');
});
test('wiring — the e-mails leave after Stripe has its answer, only for a watch event; every daily job gives them another chance; nothing is claimed without a mail setting',()=>{
 const hook=read('../app/api/v1/billing/stripe/webhook/route.ts');
 assert.match(hook,/if\(result\.status===200&&result\.body\.watch\)after\(async\(\)=>\{await sendOwedWatchMails\(\)\}\);/);
 for(const p of ['../app/api/cron/cockpit/route.ts','../app/api/cron/watch/[step]/route.ts','../app/api/v1/[...path]/route.ts'])assert.match(read(p),/after\(async\(\)=>\{await sendOwedWatchMails\(\)\}\)/,p);
 const send=read('../src/watch/send.ts');assert.ok(send.indexOf('const cfg=smtpConfig(env);if(!cfg)return null;')<send.indexOf('sendWatchMails({'));
 for(const [c,s] of [['WATCH_MAIL_CUSTOMER','« Votre veille est active »'],['WATCH_MAIL_ADMIN','une alerte ne vous est peut-être pas parvenue']] as const)assert.ok(eventSummary({kind:'COLLECT_FAILED',detail:{job:'x',code:c}} as never).includes(s),c);
});

const NOW=new Date('2026-12-28T10:00:00Z');
const item=(o={})=>({name:'EXEMPLE UN',named:true,kind:'TRANSFERT_SIEGE',event_on:'2026-12-21',source_url:'https://www.bodacc.fr/x',naf:'56.10A',department:'75',commune:'PARIS',why:'Elle a transféré son siège : une entreprise revoit souvent ses équipements.',note:null,...o});
test('starter — the first companies with their event, its age, the notice and the way to a number; nothing without a name or a notice',()=>{
 const [c]=starterCompanies([item()],NOW);
 assert.match(c!.event,/il y a 7 jours/);assert.equal(c!.notice,'https://www.bodacc.fr/x');assert.match(c!.detail!,/Paris/);assert.match(c!.phone!,/^https:\/\/www\.google\.com\/maps/);
 assert.equal(c!.why,'Une entreprise revoit souvent ses équipements.','the event is already said above');
 assert.deepEqual(starterCompanies([item({named:false}),item({kind:'ETABLISSEMENT'}),item({source_url:'javascript:alert(1)'})],NOW),[]);
 assert.equal(starterCompanies(Array.from({length:12},()=>item()),NOW).length,STARTER_LIMIT);
 assert.equal(starterSince(NOW),'2026-12-14');
});
test('starter — « Aujourd’hui » takes the trade and the zone just paid for; whole regions, as many as the screen accepts',()=>{
 const one=todayTarget({scope:'REGIONS',regions:['11'],trade_key:'securite-incendie'})!;
 assert.equal(one.all,true);assert.equal(one.profile.departments.length,8);assert.equal(one.profile.trade_key,'securite-incendie');assert.ok(one.profile.targets.length&&one.profile.events.length);
 assert.ok(!one.profile.events.includes('ETABLISSEMENT')&&!one.profile.events.includes('FUSION'),'only events a source exists for');
 const many=todayTarget({scope:'REGIONS',regions:['11','76','84'],trade_key:'securite-incendie'})!;
 assert.equal(many.all,false);assert.ok(many.profile.departments.length<=TODAY_DEPARTMENTS);
 assert.equal(todayTarget({scope:'FRANCE',regions:[],trade_key:'securite-incendie'}),null);assert.equal(todayTarget({scope:'REGIONS',regions:['11'],trade_key:'inconnu'}),null);
});
test('starter — the API: the caller’s own active watch only, and only before the first list',async()=>{
 const call=async(watches:unknown[],sent:unknown[])=>{const asked:any[]=[];
  const from=(t:string)=>{const q:any={select:()=>t==='memberships'?Promise.resolve({data:[{organization_id:'o1'}],error:null}):q,eq:()=>q,limit:async()=>({data:t==='watch_subscriptions'?watches:sent,error:null})};return q};
  const r=await handleWatch(new Request('https://x/api/v1/watch/starter'),['watch','starter'],{from} as never,(v,status=200)=>Response.json(v,{status}),
   {user:{id:'u',email:null},candidates:async(a:unknown)=>{asked.push(a);return [{siren:'1',event_id:1,kind:'CREATION',event_on:'2026-12-27',source_url:'https://www.bodacc.fr/y',name:'EXEMPLE DEUX',naf:null,department:'75',commune:null,activity:null,address_flag:null}]}} as never);
  assert.equal(r!.status,200);return {asked,companies:(await r!.json()).companies}};
 const w={id:'w1',scope:'REGIONS',regions:['11'],trade_key:'securite-incendie'};
 const ok=await call([w],[]);assert.equal(ok.companies.length,1);assert.equal(ok.asked[0].p_watch_id,'w1');assert.equal(ok.asked[0].p_departments.length,8);
 assert.equal('siren' in ok.companies[0],false);
 for(const [a,b] of [[[],[]],[[w],[{id:'d'}]]] as const){const x=await call([...a],[...b]);assert.deepEqual([x.companies,x.asked.length],[[],0])}
});

test('addresses — each entry of the menu opens its own screen; a sign-in link’s fragment opens nothing',()=>{
 const id='11111111-1111-4111-8111-111111111111';
 const places:AppPlace[]=[{nav:'today'},{nav:'prospects'},{nav:'search'},{nav:'activity'},{nav:'sources'},{nav:'settings'},{account:'compte'},{account:'equipe'},{account:'confidentialite'},{account:'offres'},{screen:'dedicated'},{screen:'dedicated-admin'},{screen:'beta-analytics'},{project:id},{newProject:true}];
 const all=places.map(appAddress);assert.equal(new Set(all).size,all.length);
 for(const p of places)assert.deepEqual(placeFrom(new URL(appAddress(p),SITE).hash),p);
 for(const h of ['','#access_token=x&type=signup','#error=access_denied','#projet-1','#inscription','#__proto__','#constructor'])assert.equal(placeFrom(h),null,h);
});
test('back to /veille — after a sign-up from « Souscrire la veille », and only then; the address never carries a destination',()=>{
 const search=new URL(WATCH_SIGN_UP,SITE).search;
 assert.equal(comesFromWatch(search),true);assert.equal(confirmationRedirect(SITE,search),`${SITE}/veille`);
 for(const s of ['','?suite=https://evil.example','?suite=veille&suite=x','?suite=/veille','?next=veille']){assert.equal(comesFromWatch(s),false,s);assert.equal(confirmationRedirect(SITE,s),`${SITE}/`,s)}
 const page=read('../app/page.tsx');assert.match(page.slice(page.indexOf(' if(v2){')),/<v2\.OpenFromAddress api=\{api\} ready=/);
 assert.match(read('../src/ui/v2/shell/OpenFromAddress.tsx'),/if\(comesFromWatch\(window\.location\.search\)\)window\.location\.replace\('\/veille'\)/);
});

test('« Votre veille » — after the payment: done, the date of the first list, companies to call now; the volume warning only before the payment',()=>{
 const ui=read('../src/ui/v2/watch/WatchApp.tsx'),status=ui.slice(ui.indexOf('function WatchStatus'),ui.indexOf('function WatchSubscribe')),buy=ui.slice(ui.indexOf('function WatchSubscribe'));
 for(const s of ['C’est fait, votre veille est active.','Votre première liste arrive le','En attendant, voici les entreprises à appeler dès aujourd’hui','Ouvrir « Aujourd’hui »','Au plus {companies('])assert.ok(status.includes(s),s);
 assert.doesNotMatch(status,/volume minimum/i);assert.match(buy,/Aucun volume minimum n’est promis/);
 const said=ui.replace(/^\s*\/\/.*$/gm,'').replace(/\{\/\*[\s\S]*?\*\/\}/g,'');assert.doesNotMatch(said,/—|établissement|déménag|\bHT\b/);
});
test('the way to « Votre veille » — account menu, subscription page, account settings; both pages share the application’s menu',()=>{
 assert.match(read('../src/ui/v2/shell/UserMenu.tsx'),/\{live&&<li><a className="pos-menu__item" href="\/veille"/);
 assert.match(read('../src/ui/v2/billing/SubscribeApp.tsx'),/href="\/veille">\{watch\?'Ouvrir « Votre veille »':'Voir la veille'\}/);
 assert.match(read('../src/components/BillingSection.tsx'),/<a href="\/veille">/);
 for(const p of ['../src/ui/v2/watch/WatchApp.tsx','../src/ui/v2/billing/SubscribeApp.tsx'])assert.match(read(p),/<AccountPage title=/,p);
 assert.match(read('../src/ui/v2/account/AccountPage.tsx'),/<AppShell /);
});
test('trial — a customer of the watch is never offered it again; where it is sold online, the button leads to it',()=>{
 const now=Date.parse('2026-12-28T09:00:00Z');
 const s={trial:true,trial_ends_at:new Date(now+5*86400_000).toISOString(),filled:12,departments:['75'],zone_notices:100,zone_read:95} as unknown as TrialStatus;
 const none=trialBanner(s,['75'],now)!,online=trialBanner(s,['75'],now,{online:true,subscribed:false})!,mine=trialBanner(s,['75'],now,{online:true,subscribed:true})!;
 assert.match(none.cta_href,/^\/demande-veille/);assert.equal(online.cta_href,'/veille');assert.equal(online.cta,none.cta);
 assert.deepEqual([mine.cta_href,mine.body,mine.price,mine.cta],['/veille',WATCH_BODY,false,'Voir ma veille']);assert.doesNotMatch(mine.body,/€|devis/);
});
test('Stripe — French invoices and payment page',()=>{
 assert.match(read('../src/server/billing/stripe-client.ts'),/createCustomer:[^\n]*preferred_locales:\['fr'\]/);assert.match(read('../src/server/billing/watch.ts'),/mode:'subscription',locale:'fr'/);
});
