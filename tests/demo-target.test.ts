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
 // Owner decision (20 Dec. 2026): the counts are those of the companies the page shows, and the project may carry its own sentence.
 assert.match(src,/try\{const \{data:t,error:te\}=await admin\.rpc\('read_demo_target',\{p_token_hash:hash\}\);if\(!te\)target=demoTargetView\(t,\{projectName:view!\.data!\.project\.name,shown:demoCompanies\(view!\.data!\)\}\)\}catch\{/);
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

// Owner decision (20 Dec. 2026, Normandie demo): the project's own sentence, the counts of the companies shown (creation,
// takeover, transfer only, never a merger), and « de » elided before a vowel.
import {demoTargetView as dtv,PROJECT_WHO} from '../src/demo-share/target.ts';
import {demoEventOf} from '../src/demo-share/view.ts';
import {proposalSentence as ps,de as elide} from '../src/onboarding/proposal.ts';
import {tradeByKey as tbk} from '../src/onboarding/target-table.ts';
test('demo target: counts = the companies shown, three events only, the project sentence, elision',()=>{
 const raw={trade_key:'agence-ia',targets:tbk('agence-ia')!.targets.map(t=>t.key).slice(0,3),events:['REPRISE','TRANSFERT','CREATION','FUSION'],
  zone:{departments:['14','27','50','61','76'],radius_km:0,centre_label:null},days:30,total:120,counts:{CREATION:5,REPRISE:16,TRANSFERT:40,FUSION:3}};
 const shown=[...Array(12)].map(()=>({event:'REPRISE' as const})).concat([...Array(8)].map(()=>({event:'TRANSFERT' as const})),[{event:'CREATION' as const}]);
 const v=dtv(raw,{projectName:'Démo, Outils internes et applis web, Normandie',shown})!;
 assert.deepEqual(v.rows.map(r=>[r.key,r.count]),[['CREATION',1],['REPRISE',12],['TRANSFERT',8]]);
 assert.equal(v.total,21);
 assert.ok(v.sentence.startsWith(PROJECT_WHO['Démo, Outils internes et applis web, Normandie']!));
 assert.doesNotMatch(v.sentence,/agence digitale|fusion|absorber/i);
 assert.doesNotMatch(v.sentence,/\bde [aeiouyàâéèêîôûh]/i,'no « de » before a vowel');
 assert.match(v.sentence,/qui viennent (d’|de )/);
 // Without the project's own sentence, the trade's sentence stays.
 assert.match(dtv(raw,{projectName:'Autre',shown})!.sentence,/^Vous êtes /);
 // Elision, wherever the sentence is built.
 assert.equal(elide('être créées'),'d’être créées');assert.equal(elide('déménager leur siège'),'de déménager leur siège');
 const t=tbk('agence-ia')!;
 assert.match(ps({trade:t,city:null,targets:t.targets.slice(0,1),zone:{departments:['14'],radius_km:0,centre_label:null,communes:[],postal_codes:[]},events:['CREATION']}),/qui viennent d’être créées\.$/);
 assert.doesNotMatch(ps({trade:t,city:null,targets:t.targets.slice(0,1),zone:{departments:['14'],radius_km:0,centre_label:null,communes:[],postal_codes:[]},events:['CREATION']}),/de être/);
 // The card's event comes from its notice: never « Nouvel établissement » for a creation or a transfer.
 assert.equal(demoEventOf({signal_type:'new_site',title:'Création d’entreprise publiée au BODACC'}),'CREATION');
 assert.equal(demoEventOf({signal_type:'new_site',title:'Transfert de siège publié au BODACC'}),'TRANSFERT');
 assert.equal(demoEventOf({signal_type:'acquisition',title:'Reprise de fonds de commerce publiée au BODACC'}),'REPRISE');
});

// Owner decision (20 Dec. 2026): each /d/ card says why now (the trade table's sentence for its event), and the footer says
// where the data comes from and how to contact the company — never a personal phone or e-mail.
import {renderDemoPage as rdp} from '../src/demo-share/page.ts';
import {DemoViewSchema as DVS} from '../src/demo-share/view.ts';
test('demo page: « pourquoi maintenant » on each card, the footer wording',()=>{
 const view=DVS.parse({project:{name:'Démo, Outils internes et applis web, Normandie'},prospects:[
  {name:'A',city:'Caen',signals:[{signal_type:'acquisition',title:'Reprise de fonds de commerce publiée au BODACC',excerpt:'café',source_url:'https://www.bodacc.fr/x',event_date:'2026-12-10',demo:{department:'14',activity:'café'}}]},
  {name:'B',city:'Rouen',signals:[{signal_type:'new_site',title:'Transfert de siège publié au BODACC',excerpt:'conseil',source_url:'https://www.bodacc.fr/y',event_date:'2026-12-11',demo:{department:'76',activity:'conseil'}}]}]});
 const target={sentence:'s',days:30,total:2,shown:true,tradeKey:'agence-ia',rows:[]};
 const html=rdp(view,{token:'x'.repeat(43),nonce:'n',target});
 assert.equal((html.match(/data-testid="demo-why"/g)??[]).length,2);
 assert.match(html,/Pourquoi maintenant<\/span>Elle vient de reprendre un fonds de commerce : un repreneur revoit souvent/);
 assert.match(html,/Pourquoi maintenant<\/span>Elle a transféré son siège : si elle a changé de locaux/);
 assert.ok(html.indexOf('demo-why')<html.indexOf('Extrait de l’annonce'),'above the excerpt');
 assert.match(html,/Chaque fiche vient d’une annonce officielle, avec son lien\. ProspectOS ne fournit ni téléphone ni e-mail personnel : vous contactez l’entreprise par ses canaux publics \(standard, site, LinkedIn\)\. La raison d’appeler est une proposition à vérifier avant tout contact\./);
 // Without a trade (an older link), no sentence is invented.
 assert.doesNotMatch(rdp(view,{token:'x'.repeat(43),nonce:'n',target:null}),/demo-why/);
});

// Owner decision (20 Dec. 2026): the La Deux Cinq demo carries its own target sentence, on the beverage trade (table v6).
test('La Deux Cinq demo: its own target sentence, the beverage trade, takeovers then creations',()=>{
 const raw={trade_key:'fournisseurs-boissons',targets:['restaurants-bars','cavistes','epiceries-fines'],events:['REPRISE','CREATION'],
  zone:{departments:['69','01','38','42','03','07','15','26','43','63','73','74'],radius_km:0,centre_label:null},days:30,total:16,counts:{REPRISE:15,CREATION:1}};
 const v=dtv(raw,{projectName:'Démo, Bières légères, Auvergne-Rhône-Alpes',shown:[{event:'REPRISE'},{event:'REPRISE'},{event:'CREATION'}]})!;
 assert.ok(v.sentence.startsWith('Vous vendez vos bières aux bars, restaurants et cavistes.'),v.sentence);
 assert.deepEqual(v.rows.map(r=>[r.key,r.count]),[['CREATION',1],['REPRISE',2],['TRANSFERT',0]]);
 assert.equal(v.total,3);
});

// Owner decision (20 Dec. 2026): the list page (14-day link) shows the same neutral banner as « Aujourd'hui » for the
// generic partner demo; a personal demo of the same trade keeps « Démo préparée pour vous ».
test('list demo page: neutral banner for the generic agency demo only',()=>{
 const view=DVS.parse({project:{name:'Démo, Agence IA, Paris et petite couronne'},prospects:[
  {name:'A',city:'Paris',signals:[{signal_type:'acquisition',title:'Reprise de fonds de commerce publiée au BODACC',excerpt:'café',source_url:'https://www.bodacc.fr/x',event_date:'2026-12-10',demo:{department:'75',activity:'café'}}]}]});
 const target={sentence:'s',days:30,total:1,shown:true,tradeKey:'agence-ia',rows:[]};
 const generic=rdp(view,{token:'x'.repeat(43),nonce:'n',author:'Kevin',target});
 assert.match(generic,/<div class="by">Exemple de démo ProspectOS pour une agence IA<\/div>/);
 assert.doesNotMatch(generic,/préparée pour vous/);
 const personal=rdp({...view,project:{...view.project,name:'Démo, Outils internes et applis web, Normandie'}},{token:'x'.repeat(43),nonce:'n',author:'Kevin',target});
 assert.match(personal,/Démo préparée pour vous par <b>Kevin<\/b>, ProspectOS/);
 assert.match(rdp(view,{token:'x'.repeat(43),nonce:'n',author:'Kevin',target:null}),/Démo préparée pour vous par <b>Kevin<\/b>/,'no trade known: the personal banner');
});
