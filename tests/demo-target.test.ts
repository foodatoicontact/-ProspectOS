// Migration 077 (owner decisions, 7 Dec. 2026), the application side (tests/target-total-db.mjs for the database):
//  - the public demo link shows « Votre cible » read-only: the identification sentence and the counts per event and total —
//    never a company list, a SIREN or a name; no field, no button; an event without a connected source is not shown;
//  - the route reads it with the same token, after the share itself, and a failure only leaves the section out;
//  - the cockpit: « Cibles proposées / confirmées sur la période », and how many saw the screen without confirming.
import test from 'node:test';
import assert from 'node:assert/strict';
import {readFileSync} from 'node:fs';
import {demoTargetView} from '../src/demo-share/target.ts';
import {renderDemoPage,renderDemoTarget} from '../src/demo-share/page.ts';
import {activationLines,type Activation} from '../src/cockpit/activation.ts';

const read=(p:string)=>readFileSync(new URL(p,import.meta.url),'utf8');
const RAW={trade_key:'securite-incendie',table_version:'v1-2026-12-06',targets:['restaurants'],events:['TRANSFERT','REPRISE','ETABLISSEMENT'],
 zone:{departments:['77'],radius_km:30,centre_label:'Annet-sur-Marne'},days:30,total:2,counts:{TRANSFERT:2,REPRISE:1,ETABLISSEMENT:0}};

test('demo link: the sentence and the counts per event and total; an event without a source is not shown',()=>{
 const v=demoTargetView(RAW)!;
 assert.ok(v);
 assert.match(v.sentence,/^Vous êtes .+ à Annet-sur-Marne\. On vous propose les entreprises \(.+\) à 30 km autour d’Annet-sur-Marne et dans le département 77, qui viennent de .+\.$/);
 assert.deepEqual(v.rows.map(r=>[r.key,r.count]).sort(),[['REPRISE',1],['TRANSFERT',2]]);
 assert.equal(v.total,2);
 assert.doesNotMatch(v.sentence,/ouvrir un nouvel établissement/);
 const html=renderDemoTarget(v);
 assert.match(html,/<h2>Votre cible<\/h2>/);assert.match(html,/Au total, chaque entreprise comptée une fois<\/span><b>2 entreprises<\/b>/);
 assert.doesNotMatch(html,/Nouvel établissement/);
 assert.doesNotMatch(html,/<form|<input|<button|<textarea|<select|href=/i,'read-only: nothing to click or fill');
});

test('demo link: never a company, a SIREN or a name — anything else the database sends is dropped',()=>{
 const v=demoTargetView({...RAW,companies:[{siren:'552100554',name:'SOCIETE TEST'}],siren:'552100554',name:'SOCIETE TEST'})!;
 assert.ok(v);
 const out=JSON.stringify(v)+renderDemoTarget(v);
 assert.doesNotMatch(out,/552100554|SOCIETE TEST/);
 assert.deepEqual(Object.keys(v).sort(),['days','rows','sentence','total']);
 for(const bad of [null,undefined,{},{...RAW,trade_key:'inconnu'},{...RAW,targets:['inconnue']},{...RAW,events:['ETABLISSEMENT']},{...RAW,total:-1},{...RAW,days:90}])
  assert.equal(demoTargetView(bad),null,JSON.stringify(bad));
});

test('demo page: the section sits under the header when present, and is simply absent otherwise',()=>{
 const view={project:{name:'Démo'},prospects:[],excluded_opposed:0};
 const withTarget=renderDemoPage(view,{token:'t',nonce:'n',target:demoTargetView(RAW)});
 assert.match(withTarget,/data-testid="demo-target"/);
 assert.ok(withTarget.indexOf('data-testid="demo-target"')<withTarget.indexOf('<main>'));
 assert.doesNotMatch(renderDemoPage(view,{token:'t',nonce:'n'}),/demo-target/);
 assert.doesNotMatch(renderDemoPage(view,{token:'t',nonce:'n',target:null}),/demo-target/);
});

test('route: read with the same token, only after the share was found; a failure only leaves the section out',()=>{
 const src=read('../app/d/[token]/route.ts');
 assert.equal((src.match(/rpc\('read_demo_target',\{p_token_hash:hash\}\)/g)??[]).length,1);
 assert.ok(src.indexOf('if(!data||!view.success)return unavailable()')<src.indexOf("rpc('read_demo_target'"),'an unknown, expired or revoked link never reaches it');
 assert.match(src,/try\{const \{data:t,error:te\}=await admin\.rpc\('read_demo_target',\{p_token_hash:hash\}\);if\(!te\)target=demoTargetView\(t\)\}catch\{/);
 // The browser never calls the database: the page is server-rendered, and the function is granted to the server only (077).
 assert.doesNotMatch(read('../src/demo-share/page.ts'),/read_demo_target|watch_counts|fetch\(/);
});

test('cockpit: « Cibles proposées / confirmées », and how many saw the screen without confirming',()=>{
 const A:Activation={days:30,measure_from:null,list_measure_from:null,created:3,excluded:0,not_measured:0,in_progress:0,eligible:0,opened_48h:0,list_eligible:0,listed_48h:0};
 const line=(a:Partial<Activation>)=>activationLines({...A,...a}).find(l=>l.label==='Cibles proposées / confirmées');
 assert.equal(line({}),undefined,'before 077 the line is not shown');
 assert.deepEqual(line({target_measure_from:'2026-12-07T18:00:00Z',targets_proposed:5,targets_confirmed:2,targets_proposed_not_confirmed:3}),
  {label:'Cibles proposées / confirmées',value:'5 / 2',detail:'3 comptes ont vu l’écran sans confirmer'});
 assert.equal(line({target_measure_from:'2026-12-07T18:00:00Z',targets_proposed:1,targets_confirmed:0,targets_proposed_not_confirmed:1})!.detail,'1 compte a vu l’écran sans confirmer');
 assert.equal(line({target_measure_from:'2026-12-07T18:00:00Z',targets_proposed:2,targets_confirmed:2,targets_proposed_not_confirmed:0})!.detail,'tous les comptes qui ont vu l’écran ont confirmé');
 assert.match(line({target_measure_from:null,targets_proposed:0,targets_confirmed:0,targets_proposed_not_confirmed:0})!.detail,/^pas encore mesuré/);
});
