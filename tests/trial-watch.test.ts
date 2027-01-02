// The trial of the watch (owner decisions, 20 Dec. 2026; migration 093, tests/trial-fill-db.mjs for the database):
// the Today banner, the honest fill messages, the price only where the region is open to sale, the day-6 e-mail (one only,
// signed unsubscribe with its own purpose), the push texts and the in-app offers with the watch first. No long dash.
import test from 'node:test';
import assert from 'node:assert/strict';
import {readFileSync} from 'node:fs';
import {trialBanner,fillState,priceShown,FILL_TEXT,CTA_ASK,CTA_SELF,watchCta,type TrialStatus} from '../src/trial/model.ts';
import {day6Mail,reminderToken,verifyReminderUnsubscribe,reminderUnsubscribeUrl,runTrialDay6,trialReminderAvailable} from '../src/trial/reminder.ts';
import {unsubscribeToken} from '../src/digest/morning.ts';
import {NOTIFY} from '../src/pwa/copy.ts';
const read=(p:string)=>readFileSync(new URL(p,import.meta.url),'utf8');
const IDF=['75','77','78','91','92','93','94','95'],OUT=['2A','974']; // the « not open yet » examples: Corse, closed for lack of volume (owner decision, 2 Jan. 2027), and overseas
const NOW=Date.parse('2026-12-20T09:00:00Z');
const st=(o:Partial<TrialStatus>):TrialStatus=>({trial:true,trial_ends_at:new Date(NOW+5*86400_000).toISOString(),filled:20,departments:['77'],zone_notices:100,zone_read:95,...o});
const DASH=/—/;

test('banner — the validated text during the trial, the price only in a region open to sale',()=>{
 const b=trialBanner(st({}),[...IDF,...OUT],NOW)!;
 assert.equal(b.title,'Votre essai de la veille · encore 5 jours');
 assert.equal(b.body,'Voici les entreprises de votre zone à appeler en ce moment. Avec la veille, vous en recevez de nouvelles chaque lundi, avec la raison d’appeler. 179 € par mois par région, sans engagement.');
 // Owner decision (21 Dec. 2026): « Activer la veille <région> » where the region is open to sale, otherwise
 // « Demander la veille de ma région »; both lead to the current watch request until #177 is live.
 assert.equal(b.cta,'Activer la veille Île-de-France');assert.equal(b.secondary,CTA_SELF);assert.equal(b.cta_href,'/demande-veille?departement=77');
 const out=trialBanner(st({departments:['974']}),[...IDF,...OUT],NOW)!;
 assert.equal(out.price,false);assert.doesNotMatch(out.body,/€/,'no price outside the regions open to sale');
 assert.equal(out.cta,CTA_ASK);assert.equal(CTA_ASK,'Demander la veille de ma région');assert.equal(out.cta_href,'/demande-veille?departement=974');
 // Owner decision (24 Dec. 2026): Occitanie and Auvergne-Rhône-Alpes are open: price and named button, both regions.
 for(const [d,region] of [['31','Occitanie'],['69','Auvergne-Rhône-Alpes'],['67','Grand Est'],['13','Provence-Alpes-Côte d’Azur'],['45','Centre-Val de Loire'],['35','Bretagne'],['44','Pays de la Loire'],['59','Hauts-de-France']]){const b2=trialBanner(st({departments:[d]}),[d],NOW)!;
  assert.equal(b2.price,true);assert.equal(b2.cta,`Activer la veille ${region}`);assert.match(b2.body,/179 € par mois par région, sans engagement\.$/)}
 assert.equal(priceShown(['31','69'],['31','69']),true,'a zone across two open regions');
 assert.equal(watchCta(['77','974'],[...IDF,...OUT]),CTA_ASK,'a zone across an open and a closed region: no « Activer »');
 assert.equal(watchCta([],IDF),CTA_ASK);
 assert.equal(priceShown(['77','974'],[...IDF,...OUT]),false,'a zone across an open and a closed region: no price');
 assert.equal(priceShown([],IDF),false);
});
test('banner — last two days, and nothing outside a trial',()=>{
 const two=trialBanner(st({trial_ends_at:new Date(NOW+2*86400_000).toISOString()}),IDF,NOW)!;
 assert.equal(two.title,'Votre essai se termine dans 2 jours');assert.ok(two.ending);
 assert.equal(two.body,'Pour continuer à recevoir chaque lundi les entreprises à appeler dans votre zone : la veille, 179 € par mois par région.');
 assert.equal(trialBanner(st({trial_ends_at:new Date(NOW+1*86400_000).toISOString()}),IDF,NOW)!.title,'Votre essai se termine demain');
 assert.equal(trialBanner(st({trial:false}),IDF,NOW),null);assert.equal(trialBanner(st({trial_ends_at:null}),IDF,NOW),null);
});
test('banner — Corse, sold on quote only: no price, and never « ouvre bientôt » (owner decision, 2 Jan. 2027)',()=>{
 const end=trialBanner(st({departments:['2A'],trial_ends_at:new Date(NOW+86400_000).toISOString()}),[...IDF,'2A','2B'],NOW)!;
 assert.equal(end.body,'Pour continuer à recevoir chaque lundi les entreprises à appeler dans votre zone : la veille, sur devis dans votre région.');
 assert.equal(end.price,false);assert.equal(end.cta,CTA_ASK);assert.equal(end.cta_href,'/demande-veille?departement=2A');
 const during=trialBanner(st({departments:['2A','2B']}),[...IDF,'2A','2B'],NOW)!;assert.equal(during.price,false);assert.doesNotMatch(during.body,/€|bientôt/);
});
test('fill — an honest message, never an empty screen without an explanation',()=>{
 assert.equal(fillState(st({departments:['974']}),IDF),'zone_not_read');
 assert.equal(fillState(st({filled:3,zone_notices:100,zone_read:40}),IDF),'reading');
 assert.equal(fillState(st({filled:0}),IDF),'none');
 assert.equal(fillState(st({filled:4}),IDF),'few');
 assert.equal(fillState(st({filled:15}),IDF),'filled');
 assert.equal(trialBanner(st({filled:15}),IDF,NOW)!.fill_text,null);
 for(const t of Object.values(FILL_TEXT)){assert.ok(t.length>20);assert.doesNotMatch(t,DASH)}
});
test('no long dash, no « HT » in any trial text',()=>{
 for(const f of ['../src/trial/model.ts','../src/trial/reminder.ts','../src/ui/v2/today/TrialBanner.tsx']){
  const s=read(f);const strings=s.match(/'[^'\n]*'|`[^`\n]*`/g)??[];
  for(const x of strings){assert.doesNotMatch(x,DASH,`${f}: ${x}`);assert.doesNotMatch(x,/\bHT\b|hors taxes/i,`${f}: ${x}`)}}
});
test('day-6 e-mail — the watch first, Solo/Pro as the option, price only where open, signed unsubscribe',()=>{
 const c={organization_id:'o',user_id:'11111111-1111-4111-8111-111111111111',email:'a@b.fr',expires_at:'',departments:['77']};
 const m=day6Mail(c,IDF,'https://prospectos.fr','U');
 assert.equal(m.subject,'Votre essai se termine dans 2 jours');
 assert.ok(m.text.includes('la veille, 179 € par mois par région, sans engagement.'));
 assert.ok(m.text.indexOf('la veille')<m.text.indexOf('Solo ou Pro'),'the watch first');
 assert.ok(m.text.includes('Activer la veille Île-de-France : https://prospectos.fr/demande-veille?departement=77'));
 assert.ok(day6Mail({...c,departments:['974']},IDF,'https://prospectos.fr','U').text.includes('Demander la veille de ma région : '));assert.ok(m.text.includes('https://prospectos.fr/app#aujourdhui'));
 assert.ok(m.text.includes('U'),'the unsubscribe link');assert.doesNotMatch(m.text,DASH);
 assert.doesNotMatch(day6Mail({...c,departments:['974']},IDF,'https://prospectos.fr','U').text,/179/,'no price outside an open region');
 const s='x'.repeat(40),tok=reminderToken(s,c.user_id);
 assert.equal(verifyReminderUnsubscribe(s,c.user_id,tok),c.user_id);
 assert.equal(verifyReminderUnsubscribe(s,c.user_id,unsubscribeToken(s,c.user_id)),null,'a morning-recap token never unsubscribes from this e-mail');
 assert.equal(verifyReminderUnsubscribe(s,'22222222-2222-4222-8222-222222222222',tok),null);
 assert.match(reminderUnsubscribeUrl('https://p.fr',s,c.user_id),/^https:\/\/p\.fr\/api\/public\/essai\/desabonnement\?u=/);
});
test('day-6 run — one e-mail per claim, finished as sent or released; nothing without the flag',async()=>{
 const calls:[string,unknown][]=[];const sent:string[]=[];
 const claims=[{organization_id:'o1',user_id:'11111111-1111-4111-8111-111111111111',email:'a@b.fr',expires_at:'',departments:['77']},
  {organization_id:'o2',user_id:'22222222-2222-4222-8222-222222222222',email:'c@d.fr',expires_at:'',departments:['974']}];
 const r=await runTrialDay6({rpc:async(n,a)=>{calls.push([n,a]);return n==='claim_trial_day6'?claims:null},secret:'x'.repeat(40),site:'https://prospectos.fr',read:IDF,messageDomain:'prospectos.fr',now:()=>new Date(NOW),
  transport:async()=>({name:'mock',send:async m=>{sent.push(m.to);return m.to==='c@d.fr'?{kind:'FAILED',code:'X'}:{kind:'SENT',providerMessageId:null}},close:async()=>{}})});
 assert.deepEqual(r,{claimed:2,sent:1,failed:1});assert.deepEqual(sent,['a@b.fr','c@d.fr']);
 assert.deepEqual(calls.slice(1),[['finish_trial_day6',{p_org:'o1',p_sent:true}],['finish_trial_day6',{p_org:'o2',p_sent:false}]]);
 assert.equal(trialReminderAvailable({}),false);assert.equal(trialReminderAvailable({TRIAL_REMINDER_ENABLED:'true',MORNING_DIGEST_SECRET:'x'.repeat(40)}),false,'no SMTP: no send');
});
test('push texts — the trial end and day 6 lead to the watch; the service worker carries the same copy',()=>{
 assert.equal(NOTIFY.fr.TRIAL_ENDED.body,'Continuez avec la veille : chaque lundi, les entreprises à appeler dans votre zone.');
 assert.equal(NOTIFY.fr.TRIAL_DAY6.title,'Votre essai se termine dans 2 jours');
 const sw=read('../public/sw.js');for(const l of ['fr','en'] as const)for(const [k,v] of Object.entries(NOTIFY[l]))assert.ok(sw.includes(`${k}:{title:'${v.title}',body:'${v.body}'}`),`${l} ${k}`);
 assert.match(read('../db/migrations/093_trial_fill.sql'),/TRIAL_DAY6/);
});
test('in-app offers — the watch card first, inside the app only, never a payment from it',()=>{
 const p=read('../src/components/PricingPlans.tsx');
 // Owner request (28 Dec. 2026): the card has its own file; a customer of the watch finds the way to it instead of its price.
 const card=read('../src/components/WatchCard.tsx');
 const watch=p.indexOf("{context==='account'&&<WatchCard locale={locale}/>}"),plans=p.indexOf('{OFFERS.filter');
 assert.ok(watch>0&&watch<plans,'the watch before Solo/Pro, inside the app only');
 assert.match(card,/data-testid="plan-watch"/);
 assert.match(card,/href=\{mine\|\|watch==='online'\?'\/veille':'\/demande-veille'\}>\{mine\?w\.open:watch==='online'\?w\.online:w\.cta\}/);
 assert.match(card,/\{mine\?<p>\{w\.active\}<\/p>:<>\{watch&&<p className="plan-price">/,'no price for a customer');
 assert.ok(card.includes("'179 € par mois par région'"));assert.doesNotMatch(card,/checkout|POST/);
});
test('Today — the trial banner is read from the server and the offers open from it',()=>{
 const t=read('../src/ui/v2/today/TodayV2.tsx');
 // Owner decision (20 Dec. 2026, trial PR 094): the banner also reloads Today once the trial's companies are verified.
 // Owner decision (22 Dec. 2026): it also tells the screen a trial is running, so that « Recalculer » is not offered then.
 // Owner request (27 Dec. 2026, one style for ProspectOS): and that it already says why the list is empty, so the screen adds nothing.
 assert.match(t,/<TrialBanner projectId=\{projectId\} api=\{api\} onOffers=\{onOffers\} onTrial=\{\(on,said\)=>\{setTrial\(on\);setExplains\(!!said\)\}\} onVerified=\{\(\)=>\{setVerifiedTick\(n=>n\+1\);void load\('data_changed'\)\}\}\/>/);
 assert.match(read('../src/ui/v2/today/TrialBanner.tsx'),/api\(`projects\/\$\{projectId\}\/trial-banner`\)/);
 assert.match(read('../app/page.tsx'),/onOffers=\{\(\)=>setModal\('pricing'\)\}\/>/);
 assert.match(read('../vercel.json'),/"\/api\/cron\/trial-reminders"/);
 const cron=read('../app/api/cron/auto-verify/route.ts');
 assert.ok(cron.indexOf("rpc('trial_topup_projects')")<cron.indexOf('autoVerifyPending(admin'),'the top-up runs before tonight\'s verification');
 assert.match(cron,/if\(trialAutofillEnabled\(process\.env\)\)try\{const\{data\}=await admin\.rpc\('trial_topup_projects'\)/,'the nightly top-up only with the switch');
});
test('switch — TRIAL_AUTOFILL_ENABLED: absent or anything but true/1 means no automatic fill',async()=>{
 const {trialAutofillEnabled}=await import('../src/trial/model.ts');
 assert.equal(trialAutofillEnabled({}),false);assert.equal(trialAutofillEnabled({TRIAL_AUTOFILL_ENABLED:'false'}),false);assert.equal(trialAutofillEnabled({TRIAL_AUTOFILL_ENABLED:'yes'}),false);
 assert.equal(trialAutofillEnabled({TRIAL_AUTOFILL_ENABLED:'true'}),true);assert.equal(trialAutofillEnabled({TRIAL_AUTOFILL_ENABLED:' 1 '}),true);
});
test('banner — with no company on the screen, it never says « Voici les entreprises… »',()=>{
 for(const s of [st({departments:['974'],filled:0}),st({filled:0,zone_notices:0,zone_read:0})]){
  const b=trialBanner(s,IDF,NOW)!;assert.doesNotMatch(b.body,/Voici les entreprises/);assert.equal(b.body,'Avec la veille, vous recevez chaque lundi les entreprises de votre zone à appeler, et pourquoi maintenant.'+(b.price?' 179 € par mois par région, sans engagement.':''));assert.ok(b.fill_text)}
 assert.match(trialBanner(st({filled:15}),IDF,NOW)!.body,/^Voici les entreprises de votre zone/);
 assert.match(read('../src/ui/v2/today/TrialBanner.tsx'),/pos-banner--trial/);assert.match(read('../src/ui/v2/today/today.css'),/\.pos-banner--trial\{flex-direction:column/);
});

test('one line above the companies (owner decision, 22 Dec. 2026) — the offer folded, open by itself on the last two days, the verification always said',async()=>{
 const {trialLine}=await import('../src/trial/model.ts');
 assert.deepEqual([7,5,2,1,0].map(trialLine),['Essai · encore 7 jours','Essai · encore 5 jours','Essai · encore 2 jours','Essai · se termine demain','Essai · se termine aujourd’hui']);
 // Calendar days in Paris; the last two days open by themselves, not the third.
 const ends=(iso:string,now:string)=>{const b=trialBanner(st({trial_ends_at:iso}),IDF,Date.parse(now))!;return [b.line,b.ending]};
 assert.deepEqual(ends('2026-12-24T17:00:00Z','2026-12-24T07:00:00Z'),['Essai · se termine aujourd’hui',true]);
 assert.deepEqual(ends('2026-12-24T17:00:00Z','2026-12-23T22:30:00Z'),['Essai · se termine demain',true],'23 h 30 in Paris is still the day before');
 assert.deepEqual(ends('2026-12-24T17:00:00Z','2026-12-23T23:30:00Z'),['Essai · se termine aujourd’hui',true],'after midnight in Paris');
 assert.deepEqual(ends('2026-12-24T17:00:00Z','2026-12-22T07:00:00Z'),['Essai · encore 2 jours',true]);
 assert.deepEqual(ends('2026-12-24T17:00:00Z','2026-12-21T20:00:00Z'),['Essai · encore 3 jours',false]);
 const ui=read('../src/ui/v2/today/TrialBanner.tsx'),jsx=ui.slice(ui.indexOf(' return <section'));
 assert.match(jsx,/<details className="pos-trial" key=\{`\$\{projectId\}\|\$\{b\.ending\}`\} open=\{b\.ending\|\|undefined\}>/);
 assert.match(jsx,/<summary><span><b>\{b\.line\}<\/b><\/span>/);
 const folded=jsx.slice(jsx.indexOf('</summary>'),jsx.indexOf('</details>'));
 for(const x of ['{b.body}','{b.cta}','{b.secondary}'])assert.ok(folded.includes(x),`${x} is inside the fold`);
 assert.ok(jsx.indexOf('data-testid="today-trial-fill"')>jsx.indexOf('</details>'),'what the verification is doing stays visible');
 assert.match(jsx,/<div role="status">\{b\.fill_text&&/,'said to a screen reader when it changes');
 assert.match(read('../src/ui/v2/today/today.css'),/\.pos-trial>summary\{[^}]*min-height:44px/);
 // The focus ring is the one of the whole application (src/ui/v2/shell/shell.css); nothing here takes it away.
 assert.match(read('../src/ui/v2/shell/shell.css'),/\.pos-ui\.pos-app :focus-visible:not\(\.pos-legacy \*\)\{outline:3px solid var\(--pos-focus\)/);
 assert.doesNotMatch(read('../src/ui/v2/today/today.css'),/\.pos-trial>summary:focus/);
 // « Recalculer »: only once the server said there is no trial; a banner that could not be read does not take it away.
 assert.match(read('../src/ui/v2/today/TodayV2.tsx'),/\{trial===false&&model&&<button[^>]*data-testid="today-recompute"/);
 assert.match(ui,/onTrial\?\.\(!!next,!!next\?\.fill_text\)/);assert.match(ui,/catch\(\(\)=>\{if\(live&&tick===0\)onTrial\?\.\(false\)\}\)/);
});
