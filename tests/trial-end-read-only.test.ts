// Fin d'essai en lecture seule (owner decision, 5 Dec. 2026; migration 062, tests/trial-end-read-only-db.mjs for the database).
// - API: once the access has ended, every change of business data is refused with « accès expiré » (402); reading, the account
//   (privacy, export, deletion, team), billing, notifications, measurement, demo links, the veille dédiée, partners and the
//   administrator are never gated by it.
// - Screen: a full screen replaces the dismissible banner (offers, export, « Consulter mes données »), then a permanent bar.
// - Cockpit: « Essai · expiré le … » read from the date, and « Réactiver l'essai 14 jours » for a trial only.
import test from 'node:test';
import assert from 'node:assert/strict';
import {readFileSync} from 'node:fs';
import {writesBusinessData,BUSINESS_RESOURCES} from '../src/server/read-only.ts';
const SIGNAL_FIRST=new Set(['signal-discovery-runs','signal-discovery-candidates']);
import {handleCockpit} from '../src/cockpit/api.ts';
import {offerLine,canReactivateTrial,TRIAL_REACTIVATION_DAYS,FEED_KINDS,KIND_LABEL,KIND_TONE,FEED_GROUPS,eventSummary} from '../src/cockpit/model.ts';

const read=(p:string)=>readFileSync(new URL(p,import.meta.url),'utf8');

test('API — every change of business data is gated, reading never is',()=>{
 for(const r of ['projects','icps','prospects','evidence','channels','outreach','analyze-company','discovery-runs','discovery-results','candidates','signals',
  'signal-discovery-runs','signal-discovery-candidates','next-best-actions','public-content','outreach-style','icp-imports'])
  for(const m of ['POST','PATCH','PUT','DELETE','post'])assert.equal(writesBusinessData(m,[r,'x'],SIGNAL_FIRST),true,`${m} ${r}`);
 // The event-first search's resources are named by the router only (tests/signal-discovery.test.ts 14), and gated there.
 assert.equal(writesBusinessData('POST',['signal-discovery-runs']),false,'not known outside the router');
 assert.match(read('../app/api/v1/[...path]/route.ts'),/const SIGNAL_FIRST_RESOURCES:ReadonlySet<string>=new Set\(\['signal-discovery-runs','signal-discovery-candidates'\]\);/);
 for(const r of [...BUSINESS_RESOURCES])for(const m of ['GET','HEAD','OPTIONS'])assert.equal(writesBusinessData(m,[r]),false,`${m} ${r}`);
});
test('API — never gated: the account, billing, notifications, app, measurement, demo links, veille dédiée, partners, cockpit, export',()=>{
 for(const r of ['account','billing','notifications','app','product-events','ux-events','zf-events','morning-digest','demo-shares','dedicated','leads',
  'partners','cockpit','organizations','export','tenders','provider-credentials','self-outreach','config',''])
  for(const m of ['POST','PATCH','DELETE'])assert.equal(writesBusinessData(m,[r],SIGNAL_FIRST),false,`${m} ${r}`);
 assert.equal(writesBusinessData('POST',[]),false);
});
test('API — wired once, right after the rate limit and before every handler; answered 402 « accès expiré »',()=>{
 const route=read('../app/api/v1/[...path]/route.ts');
 // Owner decision (28 Dec. 2026): the same gate, which a paid watch passes for the daily work only (tests/watch-daily-access.test.ts).
 const gate=" const byWatch=writesBusinessData(request.method,path,SIGNAL_FIRST_RESOURCES)&&await requireBusinessAccess(db,user.id,request.method,path);\n";
 assert.equal(route.split(gate).length,2,'exactly once');
 const at=route.indexOf(gate);
 assert.ok(at>route.indexOf('if(!rate.allowed)')&&at<route.indexOf('const icpImportResponse=await handleIcpImport('),'before the first handler');
 assert.match(route,/code==='BETA_ACCESS_EXPIRED'\?402/);
 assert.match(route,/'Votre accès a expiré : vos données restent consultables\. Choisissez une offre pour continuer\.'/);
 assert.match(read('../src/server/entitlement.ts'),/if\(data\.plan==='INTERNAL'\)return;/,'the same rule as the costly actions');
});

test('screen — an ended access (not a team member, not internal) gets the full screen instead of the dismissible banner',()=>{
 const page=read('../app/page.tsx');const at=page.indexOf(' if(v2){');
 assert.doesNotMatch(page.slice(0,at),/TrialEnded|accessEnded/,'the legacy screens are unchanged');
 const v2=page.slice(at);
 assert.match(v2,/const accessEnded=mode==='live'&&!!token&&paywallReasonForAccount\(\{mode,active:betaActive,role,plan:entitlementPlan\}\)==='expired';/);
 // Owner request (28 Dec. 2026): `api` only tells the screen whether the account already pays for a watch (src/ui/v2/watch/state.ts).
 assert.match(v2,/const trialEnded=accessEnded&&<v2\.TrialEnded api=\{api\} locale=\{locale\} onOffers=\{\(\)=>setModal\('pricing'\)\} onExport=\{\(\)=>openAccount\('privacy'\)\}\/>;/);
 assert.match(v2,/const v2Paywall=todayPaywall&&!paywallDismissed&&!accessEnded\?/,'no dismissible banner on top of it');
 assert.match(v2,/<\/Shell>\{overlays\}\{productTracker\}\{trialEnded\}<\/>\}/,'outside the shell, after the dialogs');
 assert.match(read('../src/domain/paywall.ts'),/i\.role==='member'\|\|i\.plan==='INTERNAL'\|\|i\.plan==='ENTERPRISE'/,'never for a team member or an internal account');
 // Owner request (27 Dec. 2026: the homepage at 95 at least on a phone): the screens are in screens.tsx, loaded with the shell's first drawing.
 assert.match(read('../src/ui/v2/shell/screens.tsx'),/export \{TrialEnded\} from '\.\/TrialEnded\.tsx';/);
});
test('screen — offers, consult (read-only bar without a close button), export; nothing deleted; below the dialogs',()=>{
 const ui=read('../src/ui/v2/shell/TrialEnded.tsx');
 // Owner decision (20 Dec. 2026): the trial is the watch's trial; the watch first, then Solo and Pro; no long dash.
 for(const s of ['Votre essai est terminé','Continuer avec la veille : chaque lundi','179 € par mois par région, sans engagement','Recevoir une démo et un devis','Voir Solo et Pro','Consulter mes données','Exporter mes données','rien n’est supprimé','Lecture seule. Votre essai est terminé.','Continuer avec la veille'])assert.ok(ui.includes(s),s);
 assert.ok(ui.indexOf('Continuer avec la veille : chaque lundi')<ui.indexOf('Solo 49 €/mois'),'the watch before the software');
 assert.doesNotMatch(ui.slice(ui.indexOf('const TEXT='),ui.indexOf('} as const;')),/—/,'no long dash in the texts');
 assert.match(ui,/onConsult=\{\(\)=>setConsulting\(true\)\}/);
 const bar=ui.slice(ui.indexOf('className="pos-readonly"'),ui.indexOf(':read.failed?page('));
 assert.equal((bar.match(/<button/g)??[]).length,1,'one button on the bar: the offers — no close');
 assert.match(bar,/onClick=\{onOffers\}/);
 assert.doesNotMatch(ui,/fetch\(|api\(|checkout|stripe/i,'it never starts a payment by itself');
 // Owner decision (28 Dec. 2026): a paid watch keeps the application open; an unpaid one is said as such, never offered again.
 for(const t of ['Votre veille est en pause : le dernier paiement n’a pas abouti.','Votre veille est active','Vos entreprises de la semaine sont dans « Votre veille ».','Ouvrir « Votre veille »','Activer ma veille'])assert.ok(ui.includes(t),t);
 assert.match(ui,/read\.unpaid\?t\.mine:t\.watch/);assert.match(ui,/watch==='none'\?DEMO_HREF:WATCH_HREF/);
 const st=read('../src/ui/v2/watch/state.ts');assert.match(st,/api\('watch'\)/);assert.doesNotMatch(st,/POST|checkout|stripe/i,'a reading, never a payment');
 assert.match(ui,/\.pos-ui \.pos-trialend\{position:fixed;inset:0;z-index:8;/,'above the shell (5), below the dialogs (10)');
 assert.match(read('../app/globals.css'),/\.modal-backdrop\{position:fixed;inset:0;z-index:10;/);
});

test('cockpit — « expiré le » from the date; the stored status is not trusted alone',()=>{
 const now=Date.parse('2026-12-05T12:00:00Z');
 assert.equal(offerLine('BETA','ACTIVE','2026-10-06T10:00:00Z',now),'Essai · expiré le 6 oct. 2026');
 assert.equal(offerLine('PAID','ACTIVE','2026-12-01T10:00:00Z',now),'Solo · expiré le 1 déc. 2026');
 assert.equal(offerLine('BETA','ACTIVE','2026-12-17T10:00:00Z',now),'Essai · actif · jusqu’au 17 déc. 2026');
 assert.equal(offerLine('INTERNAL','ACTIVE','2026-01-01T00:00:00Z',now),'Interne · actif');
 assert.equal(offerLine('BETA','REVOKED','2026-10-06T10:00:00Z',now),'Essai · retiré · jusqu’au 6 oct. 2026');
 assert.equal(offerLine('BETA','ACTIVE','2026-10-06T10:00:00Z'),'Essai · actif · jusqu’au 6 oct. 2026','without now: unchanged (pure)');
 const ui=read('../src/ui/v2/cockpit/CockpitClients.tsx');
 assert.equal((ui.match(/offerLine\([^)]*,Date\.now\(\)\)/g)??[]).length,2,'the list and the sheet');
});
test('cockpit — « Réactiver l’essai 14 jours »: a trial only, confirmed, through the database function',async()=>{
 assert.equal(TRIAL_REACTIVATION_DAYS,14);
 assert.equal(canReactivateTrial({plan:'BETA',status:'ACTIVE'}),true);
 for(const e of [{plan:'BETA',status:'REVOKED'},{plan:'PAID',status:'ACTIVE'},{plan:'PRO',status:'EXPIRED'},{plan:'INTERNAL',status:'ACTIVE'},null,undefined])assert.equal(canReactivateTrial(e as never),false,JSON.stringify(e));
 const json=(v:unknown,status=200)=>new Response(JSON.stringify(v),{status});
 const id='00000000-0000-4000-8000-0000000000c1';
 const calls:[string,Record<string,unknown>][]=[];
 const ok={rpc:async(fn:string,a:Record<string,unknown>)=>{calls.push([fn,a]);return {data:{organization_id:id,expires_at:'2026-12-19T12:00:00Z',extended:false},error:null}}} as any;
 const post=(db:any)=>handleCockpit(new Request(`https://x/api/v1/cockpit/clients/${id}/reactivate-trial`,{method:'POST',body:'{}'}),['cockpit','clients',id,'reactivate-trial'],db,json,{});
 assert.equal((await post(ok))!.status,200);assert.deepEqual(calls,[['admin_reactivate_trial',{p_org:id,p_days:14}]]);
 const refuse=(message:string)=>({rpc:async()=>({data:null,error:{message,code:'P0001'}})}) as any;
 assert.equal((await post(refuse('Admin access required')))!.status,403);
 const paid=await post(refuse('trial_reactivation_not_trial'));assert.equal(paid!.status,409);assert.equal(((await paid!.json()) as any).code,'NOT_A_TRIAL');
 const revoked=await post(refuse('trial_reactivation_revoked'));assert.equal(revoked!.status,409);assert.equal(((await revoked!.json()) as any).code,'TRIAL_REVOKED');
 assert.equal((await handleCockpit(new Request(`https://x/api/v1/cockpit/clients/${id}/reactivate-trial`),['cockpit','clients',id,'reactivate-trial'],ok,json,{}))!.status,404,'POST only');
 const ui=read('../src/ui/v2/cockpit/CockpitClients.tsx');
 assert.match(ui,/\{canReactivateTrial\(e\)&&onReactivate&&/);assert.match(ui,/window\.confirm\(/,'confirmed first');
 assert.match(ui,/api\(`cockpit\/clients\/\$\{sheet\.organization\.id\}\/reactivate-trial`,'POST',\{\}\)/);
});
test('cockpit — the feed knows TRIAL_REACTIVATED (label, tone, group, line) like the database (062)',()=>{
 assert.ok((FEED_KINDS as readonly string[]).includes('TRIAL_REACTIVATED'));
 assert.equal(KIND_LABEL.TRIAL_REACTIVATED,'Essai réactivé');assert.equal(KIND_TONE.TRIAL_REACTIVATED,'accent');
 assert.ok(FEED_GROUPS.find(g=>g.key==='accounts')!.kinds.includes('TRIAL_REACTIVATED'));
 assert.equal(eventSummary({id:1,kind:'TRIAL_REACTIVATED',occurred_at:'',organization_id:null,organization:'ACME',source_table:'account_entitlements',source_id:'x',detail:{days:14},source:null}),'ACME — essai réactivé 14 jours');
 const m=read('../db/migrations/062_trial_end_read_only.sql');
 const kinds=/add constraint admin_events_kind_check check\(kind in \(([^)]*)\)\)/.exec(m)![1]!.match(/'([A-Z_]+)'/g)!.map(k=>k.slice(1,-1));
 assert.deepEqual([...kinds].sort(),[...FEED_KINDS].sort(),'the screen and the database list the same kinds');
});
