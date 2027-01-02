// PR C, step C1 — the trade table v1 frozen by the owner on 6 Dec. 2026 (src/onboarding/target-table.ts), the trade
// decision (register code × words of the site) and the plain-words confirmation screen.
// Owner decision (6 Dec. 2026): each trade has its own order of events; cédants removed everywhere except expert-comptable
// (3rd), gestion de patrimoine (1st) and avocat d'affaires (2nd); restaurants not by default for cleaning; promoters and
// dealers in property not by default for BTP; the two last trades are « à valider ».
import {readFileSync} from 'node:fs';
import test from 'node:test';
import {strict as assert} from 'node:assert';
import {TABLE,TABLE_VERSION,tradeByKey,defaultTargets,optionalTargets,EVENT_KEYS} from '../src/onboarding/target-table.ts';
import {decideTrade,siteWords,tradesByCode} from '../src/onboarding/trade.ts';
import {proposalSentence,defaultProposal,score,FORBIDDEN_WORDS,zoneLabel} from '../src/onboarding/proposal.ts';
import {communesWithin,foldCommune} from '../src/onboarding/zone.ts';

const order=(k:string)=>tradeByKey(k)!.events.map(e=>e.key);
test('table v1: the version and the event order of every trade, as frozen',()=>{
 // Owner decision (7 Dec. 2026): table v2 — two reclassifications (TABLE_RECLASS), the trades unchanged.
 // Owner decision (12 Dec. 2026): table v3 — the sentences « pourquoi maintenant » only.
 // Owner decision (19 Dec. 2026): v4 adds the trade « Agence digitale et IA »; nothing else changes.
 // Owner decision (20 Dec. 2026): v5 — sentences faithful to the notice; v6 adds « Brasseurs et fournisseurs de boissons ».
 // Owner decision (22 Dec. 2026): v7 adds « Intégrateurs réseau, télécoms et sécurité »; nothing else changes.
 // Owner decision (22 Dec. 2026): v8 — the « pourquoi maintenant » wording (no « cherche », « a besoin », « va », « doit ») and the
 // ten « nouvel établissement » sentences removed (no source; the event stays in EVENT_KEYS for the future Sirene source).
 // Owner decision (23 Dec. 2026): v10 adds ten trades and everyday words (see the v10 test below); nothing else changes.
 // Owner decision (22 Dec. 2026): v9 — a merger is never shown; the ten « fusion » sentences removed (the event stays in
 // EVENT_KEYS; the merger notices are still collected for the group rule).
 // Owner request (27 Dec. 2026): v11 — a transfer is never said to be a change of premises (see the v11 test below); nothing else changes.
 // Owner request (2 Jan. 2027): v12 — one new trade, forklifts and handling equipment (see the v12 test below); nothing else changes.
 assert.equal(TABLE_VERSION,'v12-2027-01-02');
 assert.deepEqual(Object.fromEntries(TABLE.map(t=>[t.key,t.events.map(e=>e.key)])),{
  'securite-incendie':['TRANSFERT','REPRISE','CREATION'],
  'agence-web-seo':['REPRISE','CREATION','TRANSFERT'],
  'agence-ia':['CREATION','REPRISE','TRANSFERT'],
  'nettoyage':['TRANSFERT','REPRISE','CREATION'],
  'expert-comptable':['REPRISE','CREATION','CEDANT','TRANSFERT'],
  'courtage-assurance':['CREATION','REPRISE','TRANSFERT'],
  'btp-second-oeuvre':['REPRISE','TRANSFERT','CREATION'],
  'recrutement-interim':['REPRISE','TRANSFERT','CREATION'],
  'immobilier-entreprise':['CREATION','TRANSFERT'],
  'fournisseurs-restauration':['REPRISE','CREATION'],
  'fournisseurs-boissons':['REPRISE','CREATION'],
  'integrateur-reseau':['TRANSFERT','CREATION','REPRISE'],
  'controle-reglementaire':['TRANSFERT','REPRISE','CREATION'],
  'logiciel-bouche':['REPRISE','TRANSFERT','CREATION'],
  'production-video':['TRANSFERT','REPRISE','CREATION'],
  'formation-cyber':['TRANSFERT','CREATION','REPRISE'],
  'protection-sociale':['REPRISE','TRANSFERT','CREATION'],
  'travaux-amenagement':['TRANSFERT','REPRISE','CREATION'],
  'mobilier-bureau':['TRANSFERT','CREATION','REPRISE'],
  'signaletique-enseignes':['REPRISE','TRANSFERT','CREATION'],
  'alarme-videoprotection':['REPRISE','TRANSFERT','CREATION'],
  'logiciel-gestion-pme':['TRANSFERT','CREATION','REPRISE'],
  'chariots-manutention':['TRANSFERT','REPRISE','CREATION'], // Owner request (2 Jan. 2027): v12.
  'gestion-patrimoine':['CEDANT','REPRISE'],
  'avocat-affaires':['CEDANT','REPRISE','CREATION'],
 });
 assert.deepEqual(TABLE.filter(t=>t.status==='A_VALIDER').map(t=>t.key),['gestion-patrimoine','avocat-affaires']);
 for(const t of TABLE){assert.equal(new Set(t.events.map(e=>e.key)).size,t.events.length);for(const e of t.events)assert.ok(EVENT_KEYS.includes(e.key)&&e.why.length>20)}
});
test('table v1: the phrases given by the owner, word for word',()=>{
 // Owner decision (12 Dec. 2026): table v3 wording — the fact, then the need as frequent, never as certain.
 assert.equal(tradeByKey('immobilier-entreprise')!.events[1]!.why,'Quand une entreprise transfère son siège, elle revoit souvent ses besoins immobiliers.'); // Owner request (27 Dec. 2026): v11.
 assert.equal(tradeByKey('gestion-patrimoine')!.events[0]!.why,'La société a vendu son fonds : son dirigeant a souvent un capital à placer et une société à transformer.');
});
test('table v1: targets by default, and those offered under « Modifier »',()=>{
 const keys=(k:string)=>defaultTargets(tradeByKey(k)!).map(x=>x.key);
 assert.deepEqual(keys('securite-incendie'),['restaurants','hotels','commerces','entrepots','industrie','ehpad','ecoles','tertiaire']);
 assert.equal(tradeByKey('securite-incendie')!.targets.find(x=>x.key==='tertiaire')!.priority,2);
 assert.ok(!keys('nettoyage').includes('restaurants'));assert.deepEqual(optionalTargets(tradeByKey('nettoyage')!).map(x=>x.key),['restaurants']);
 assert.deepEqual(optionalTargets(tradeByKey('btp-second-oeuvre')!).map(x=>x.key),['promoteurs','marchands']);
 assert.ok(keys('fournisseurs-restauration').includes('boulangeries'));
 assert.deepEqual(keys('agence-web-seo'),['commerces','restaurants','artisans','toutes']);
});
test('Détec Incendie: 46.69B is shared with the restaurant suppliers — the words of the site decide (guard)',()=>{
 assert.deepEqual(tradesByCode('46.69B').map(t=>t.key),['securite-incendie','fournisseurs-restauration']);
 const html='<title>Détec Incendie – Installation & maintenance de sécurité incendie</title><meta name="description" content="Extincteurs, désenfumage, alarme incendie"><h1>Vos équipements incendie installés et vérifiés</h1>';
 const v=decideTrade('46.69B',siteWords(html));
 assert.equal(v.kind,'AGREED');assert.equal(v.kind==='AGREED'&&v.trade.key,'securite-incendie');
 // Code alone: two trades → the client chooses, never chosen for them.
 const alone=decideTrade('46.69B','');
 assert.equal(alone.kind,'CHOOSE');
 // Divergence: the code says cleaning, the site says fire safety → both proposed.
 const div=decideTrade('81.21Z',siteWords(html));
 assert.equal(div.kind,'CHOOSE');assert.deepEqual(div.kind==='CHOOSE'&&div.options.map(t=>t.key).sort(),['nettoyage','securite-incendie']);
 assert.equal(div.kind==='CHOOSE'&&div.reason,'DIVERGENT');
 assert.equal(decideTrade(null,'').kind,'UNKNOWN');
});
test('the confirmation screen speaks plainly: never ICP, NAF nor poids',()=>{
 const zone={departments:['77'],radius_km:30,centre_label:'Annet-sur-Marne',communes:[]};
 for(const t of TABLE){
  const p=defaultProposal(t);
  const s=proposalSentence({trade:t,city:'Annet-sur-Marne',targets:p.targets,zone,events:p.events});
  assert.doesNotMatch(s,FORBIDDEN_WORDS,s);
  for(const e of t.events)assert.doesNotMatch(e.why,FORBIDDEN_WORDS);
  for(const x of t.targets)assert.doesNotMatch(x.label,FORBIDDEN_WORDS);
  for(const e of t.events){const r=score({trade:t,event:e.key,targetPriority:1,daysAgo:3,domiciliation:true});for(const l of r.reasons)assert.doesNotMatch(l,FORBIDDEN_WORDS)}
 }
 const t=tradeByKey('securite-incendie')!;const p=defaultProposal(t);
 assert.equal(proposalSentence({trade:t,city:'Annet-sur-Marne',targets:p.targets.slice(0,2),zone,events:['TRANSFERT','REPRISE']}),
  'Vous êtes dans la sécurité incendie à Annet-sur-Marne. On vous propose les entreprises (restaurants et bars et hôtels) à 30 km autour d’Annet-sur-Marne et dans le département 77, qui viennent de transférer leur siège ou d’être reprises.'); // Owner decision (21 Dec. 2026): « de transférer leur siège, d’être reprises ou créées », no merger, no « déménager ».
 assert.equal(zoneLabel({departments:['77','93'],radius_km:0,centre_label:null}),'dans les départements 77 et 93');
});
test('score: the trade order first, a probable domiciliation lowers it and never excludes',()=>{
 const t=tradeByKey('securite-incendie')!;
 const a=score({trade:t,event:'TRANSFERT',targetPriority:1,daysAgo:3}),b=score({trade:t,event:'FUSION',targetPriority:1,daysAgo:3});
 assert.ok(a.value>b.value);
 const d=score({trade:t,event:'TRANSFERT',targetPriority:1,daysAgo:3,domiciliation:true});
 assert.ok(d.value<a.value&&d.value>0);
 assert.equal(score({trade:t,event:'CEDANT',targetPriority:1,daysAgo:3}).value,0,'an event the trade does not use scores nothing');
});
test('zone: communes within 30 km of an establishment, folded as the database folds them',()=>{
 assert.equal(foldCommune('Crèvecœur-en-Brie'),'crevec ur en brie');
 const z=communesWithin([{nom:'Meaux',codeDepartement:'77',centre:{coordinates:[2.8877,48.9601]}},{nom:'Provins',codeDepartement:'77',centre:{coordinates:[3.2995,48.5594]}},
  {nom:'Noisy-le-Grand',codeDepartement:'93',centre:{coordinates:[2.5532,48.8366]}}],[{lat:48.9247,lon:2.7203}]);
 assert.deepEqual(z,{communes:['77|meaux','93|noisy le grand'],postal_codes:[]});
});
test('C1-bis: Paris, Lyon and Marseille by arrondissement — only those within 30 km, by postal code (guard)',()=>{
 const centre=[{lat:48.9247,lon:2.7203}];
 const paris={nom:'Paris',code:'75056',codeDepartement:'75',centre:{coordinates:[2.347,48.8589] as [number,number]}};
 const arr=[{nom:'Paris 20e Arrondissement',code:'75120',codeDepartement:'75',codesPostaux:['75020'],centre:{coordinates:[2.4011,48.8637] as [number,number]}},
  {nom:'Paris 16e Arrondissement',code:'75116',codeDepartement:'75',codesPostaux:['75016','75116'],centre:{coordinates:[2.2620,48.8604] as [number,number]}}];
 const z=communesWithin([paris],centre,30,arr);
 assert.deepEqual(z,{communes:[],postal_codes:['75020']},'Paris as a whole is never taken; the 16e is beyond 30 km');
 assert.deepEqual(communesWithin([{nom:'Lyon',codeDepartement:'69',centre:{coordinates:[4.835,45.758]}}],[{lat:45.76,lon:4.84}],30,[]).communes,[]);
});
test('C1-bis: a trade that is not recognised gives no proposal (Protec Minéral: 81.29B, one word « nettoyage »)',()=>{
 assert.equal(decideTrade('81.29B','protec mineral nettoyage et traitement des mineraux').kind,'UNKNOWN');
 // One word counts when the register code says the same trade.
 const v=decideTrade('81.21Z','nettoyage de bureaux');assert.equal(v.kind,'AGREED');
 // Two words of the dictionary, no code: proposed, to be confirmed.
 assert.equal(decideTrade(null,'nettoyage et entretien de locaux').kind,'CONFIRM');
});

// Owner decision (7 Dec. 2026) — table v2, for every trade of the table: bakeries-pastry shops (10.71C, 10.71D) are shops
// open to the public, never « industrie »; distance selling (47.91A, 47.91B) is never a priority target, only the secondary
// « bureaux / entrepôt ». The history of the table is kept.
import {TABLE_RECLASS,TABLE_HISTORY} from '../src/onboarding/target-table.ts';
import {activityTarget,categoryOf,type ProfileTarget} from '../src/autoverify/rules.ts';
test('table v2: the two reclassifications, exactly, and the history',()=>{
 assert.deepEqual(TABLE_HISTORY.map(h=>h.version),['v1-2026-12-06','v2-2026-12-07','v3-2026-12-12','v4-2026-12-19','v5-2026-12-20','v6-2026-12-20','v7-2026-12-22','v8-2026-12-22','v9-2026-12-22','v10-2026-12-23','v11-2026-12-27','v12-2027-01-02']);
 assert.deepEqual([...TABLE_RECLASS.shop.naf],['10.71C','10.71D']);assert.deepEqual([...TABLE_RECLASS.shop.targets],['boulangeries','commerces']);
 assert.deepEqual([...TABLE_RECLASS.secondary.naf],['47.91A','47.91B']);assert.deepEqual([...TABLE_RECLASS.secondary.targets],['tertiaire']);
 assert.equal(TABLE_RECLASS.secondary.label,'bureaux / entrepôt (vente à distance)');
});
const place={department:'75',commune:'Paris',postal_code:'75001'};
const cat=(naf:string)=>categoryOf({event:'TRANSFERT',head_office:place,zone:{departments:['75']},main_activity:naf,establishments:null,complete:false,head_office_activity:naf});
const profile=(trade:string):ProfileTarget[]=>tradeByKey(trade)!.targets.map(t=>({key:t.key,naf:t.naf}));
test('table v2: a bakery is a shop for every trade — never « industrie » nor any other target',()=>{
 for(const trade of TABLE)for(const naf of ['10.71C','10.71D']){
  const got=activityTarget(naf,profile(trade.key),cat(naf));
  const keys=trade.targets.map(t=>t.key);
  const want=keys.includes('boulangeries')?'boulangeries':keys.includes('commerces')?'commerces':trade.targets.find(t=>!t.naf.length)?.key??null;
  assert.equal(got,want,`${trade.key} ${naf}`);
  assert.notEqual(got,'industrie');
 }
 assert.equal(activityTarget('10.71C',profile('securite-incendie'),cat('10.71C')),'commerces');
 assert.equal(activityTarget('10.71A',profile('securite-incendie'),cat('10.71A')),'industrie','an industrial bakery (10.71A) is not reclassified');
});
test('table v2: distance selling is never a priority target — the secondary « bureaux / entrepôt » only',()=>{
 for(const naf of ['47.91A','47.91B']){
  assert.deepEqual(cat(naf),{kind:'DISTANCE_SELLING',label:'bureaux / entrepôt (vente à distance)'});
  for(const trade of TABLE){
   const got=activityTarget(naf,profile(trade.key),cat(naf));
   const want=trade.targets.some(t=>t.key==='tertiaire')?'tertiaire':trade.targets.find(t=>!t.naf.length)?.key??null;
   assert.equal(got,want,`${trade.key} ${naf}`);
   assert.ok(!['commerces','restaurants','hotels','entrepots','industrie','ehpad','ecoles','artisans','boulangeries'].includes(got??''),`${trade.key}: never a shop or an ERP target`);
  }
 }
 assert.equal(activityTarget('47.91B',profile('securite-incendie'),cat('47.91B')),'tertiaire');
 assert.equal(activityTarget('47.91B',profile('securite-incendie'),{kind:'ACTIVITY'}),'commerces','only through its category: the code alone is the v1 rule');
});
test('table v2: the database checks the same codes (migration 080)',()=>{
 const m=readFileSync(new URL('../db/migrations/080_reclass_v2.sql',import.meta.url),'utf8');
 assert.match(m,/shop:=c\.naf in \('10\.71C','10\.71D'\); distance:=c\.naf in \('47\.91A','47\.91B'\);/);
 assert.match(m,/when 'ACTIVITY' then not distance and case when shop then target in \('boulangeries','commerces'\) or cardinality\(target_naf\)=0/);
 assert.match(m,/when 'DISTANCE_SELLING' then distance and \(target='tertiaire' or cardinality\(target_naf\)=0\)/);
});

// Owner decision (7 Dec. 2026): distance selling stays secondary for EVERY trade — no exception per trade, nettoyage and BTP
// included, even where « bureaux » (and « commerces », whose prefix 47 covers 47.91) is a priority target. A priority target
// supposes premises that are almost certain; distance selling does not guarantee them.
import {targetPriority} from '../src/onboarding/target-table.ts';
import {previewNaf,NO_CODE} from '../src/onboarding/preview-naf.ts';
const covers=(naf:string[],code:string)=>naf.length===0||naf.some(p=>code.startsWith(p));
test('guard: distance selling is secondary in nettoyage and BTP, where « bureaux » and « commerces » are priority targets',()=>{
 for(const key of ['nettoyage','btp-second-oeuvre']){
  const trade=tradeByKey(key)!;
  assert.equal(trade.targets.find(t=>t.key==='tertiaire')?.priority,1,`${key}: bureaux is a priority target`);
  assert.equal(trade.targets.find(t=>t.key==='commerces')?.priority,1,`${key}: commerces is a priority target`);
  for(const naf of ['47.91A','47.91B']){
   const c=cat(naf);
   assert.equal(activityTarget(naf,profile(key),c),'tertiaire');
   assert.equal(targetPriority(trade,'tertiaire',c.kind),2,`${key} ${naf}: secondary`);
   const keys=trade.targets.map(t=>t.key);
   assert.ok(!covers(previewNaf(trade,keys,'priority'),naf),`${key} ${naf}: never counted among the priority targets`);
   assert.ok(covers(previewNaf(trade,keys,'all'),naf),`${key} ${naf}: still counted, as a secondary target`);
  }
  // The rest of « commerces » stays a priority target.
  for(const naf of ['47.11F','47.78C','47.99A'])assert.ok(covers(previewNaf(trade,trade.targets.map(t=>t.key),'priority'),naf),`${key} ${naf}`);
  assert.equal(targetPriority(trade,'tertiaire','ACTIVITY'),1);
 }
});
test('guard: for every trade, distance selling is never a priority count; bakeries never through industrie or artisans; ≤ 200 codes',()=>{
 for(const trade of TABLE){
  const sets=[trade.targets.map(t=>t.key),trade.targets.filter(t=>t.byDefault).map(t=>t.key),...trade.targets.map(t=>[t.key])];
  for(const keys of sets){
   const chosen=trade.targets.filter(t=>keys.includes(t.key));
   for(const part of ['all','priority'] as const){
    if(part==='priority'&&!chosen.some(t=>t.priority===1))continue;
    const naf=previewNaf(trade,keys,part);
    assert.ok(naf.length<=200,`${trade.key} ${keys} ${part}: ${naf.length} codes`);
    if(part==='priority')for(const c of ['47.91A','47.91B'])assert.ok(!covers(naf,c),`${trade.key} ${keys}: ${c} never priority`);
    for(const c of ['10.71C','10.71D']){
     // Owner decision (26 Dec. 2026): the food shops' target names these codes, its bakeries are counted.
     const owner=['boulangeries','commerces'].find(k=>keys.includes(k))??chosen.find(t=>!t.naf.length)?.key??chosen.find(t=>t.naf.includes(c))?.key;
     const counted=!!owner&&(part==='all'||chosen.find(t=>t.key===owner)!.priority===1);
     assert.equal(covers(naf,c),counted,`${trade.key} ${keys} ${part}: ${c}`);
    }
   }
  }
  assert.equal(targetPriority(trade,'anything','DISTANCE_SELLING'),2);
 }
 assert.deepEqual(previewNaf(tradeByKey('securite-incendie')!,['industrie'],'all').some(p=>'10.71C'.startsWith(p)),false);
 assert.equal(NO_CODE,'none');
});

// Owner decision (26 Dec. 2026): « Logiciel pour commerces de bouche » sells to bakeries; the trial already brought them, the
// count of « Votre cible » left them out (Île-de-France: 12 companies counted instead of 22).
test('food-shop software: the bakeries are counted like the trial brings them; no other trade changes',()=>{
 const food=tradeByKey('logiciel-bouche')!,naf=previewNaf(food,food.targets.map(t=>t.key),'all');
 for(const c of ['10.13B','10.71B','10.71C','10.71D','10.72Z','47.22Z'])assert.ok(covers(naf,c),c);
 for(const c of ['10.71A','10.11Z','47.11F'])assert.ok(!covers(naf,c),c);
 for(const [key,target] of [['securite-incendie','industrie'],['agence-web-seo','artisans']])for(const c of ['10.71C','10.71D'])assert.ok(!covers(previewNaf(tradeByKey(key!)!,[target!],'all'),c),`${key} ${target} ${c}`);
});
// Owner request (26 Dec. 2026): six trades propose « toutes les sociétés » only. Their profile was saved without any activity
// code, and the trial (migration 093, which selects by the saved codes) brought no company. The profile now keeps the list
// of every activity, without the companies that have none of their own (holdings, property rental companies…).
import {EVERY_ACTIVITY,NO_OWN_ACTIVITY,storedTargets} from '../src/onboarding/preview-naf.ts';
test('« toutes les sociétés » alone: the profile keeps real codes, the count and the trial read the same list',()=>{
 const six=TABLE.filter(t=>t.targets.every(x=>!x.naf.length)).map(t=>t.key).sort();
 assert.deepEqual(six,['avocat-affaires','expert-comptable','gestion-patrimoine','immobilier-entreprise','integrateur-reseau','protection-sociale']);
 // No trade can be saved with an empty selection any more, whatever the targets kept.
 for(const trade of TABLE)for(const chosen of [trade.targets,...trade.targets.map(t=>[t])])
  assert.ok(storedTargets(chosen).some(t=>t.naf.length),`${trade.key} ${chosen.map(t=>t.key)}: an empty trial`);
 for(const key of six){const trade=tradeByKey(key)!,saved=storedTargets(trade.targets);
  assert.deepEqual(saved,[{key:'toutes',naf:[...EVERY_ACTIVITY]}]);assert.deepEqual(previewNaf(trade,['toutes'],'all'),saved[0]!.naf);
  // The automatic verification answers as before: every activity of the list belongs to « toutes ».
  for(const naf of ['56.10A','43.22A','62.01Z','86.21Z','68.31Z','70.22Z','01.11Z','96.09Z'])assert.equal(activityTarget(naf,saved,cat(naf)),'toutes',naf);
  // The database (migration 080) proves the activity of a bakery or of distance selling under « toutes » only when it has no
  // code at all: no activity proof is asked for them — the event and the zone are verified (70 of 100, enough to call),
  // where asking for it would refuse the whole notice (tests/auto-verification-db.mjs).
  for(const naf of ['10.71C','10.71D','47.91A','47.91B'])assert.equal(activityTarget(naf,saved,cat(naf)),null,naf);
  // Never a holding, a fund manager, a property rental company nor a group head office.
  for(const naf of ['64.20Z','66.30Z','68.20A','68.20B','70.10Z']){assert.ok(!covers([...EVERY_ACTIVITY],naf),naf);assert.equal(activityTarget(naf,saved,cat(naf)),null,naf)}
 }
 assert.deepEqual([...NO_OWN_ACTIVITY],['64.2','66.3','68.2','70.10']);
 // Every existing division is covered, but the four codes above.
 for(const c of ['01.1','35.1','49.4','64.1','64.9','66.2','68.1','68.3','70.2','85.5','99.0'])assert.ok(covers([...EVERY_ACTIVITY],c+'9Z'),c);
 // With precise targets beside it, the profile is saved as before: the trial keeps the precise ones.
 const web=tradeByKey('agence-web-seo')!;assert.deepEqual(storedTargets(web.targets),web.targets.map(t=>({key:t.key,naf:t.naf})));
 assert.deepEqual(previewNaf(web,web.targets.map(t=>t.key),'all'),[],'and its count too');
});

// Owner decision (12 Dec. 2026, audit of the « Pourquoi cette recommandation ? » panel) — table v3:
//  - every sentence says the need as frequent (« souvent »), never as certain (« doit », « doivent », « il faut », « il lui faut »);
//  - a head-office transfer never asserts a move: no « déménag… », no « s’installe ». Owner request (27 Dec. 2026, v11): premises
//    (« locaux », « local ») are not named at all any more, not even under a condition.
test('table v3 — needs said as frequent, never certain; a transfer never asserts a move',()=>{
 const CERTAIN=/\b(doit|doivent|il faut|il lui faut)\b/i;
 for(const t of TABLE)for(const e of t.events){
  assert.match(e.why,/\bsouvent\b/,`${t.key} ${e.key}: « souvent » missing`);
  assert.doesNotMatch(e.why,CERTAIN,`${t.key} ${e.key}: need said as certain`);
 }
 const transfers=TABLE.flatMap(t=>t.events.filter(e=>e.key==='TRANSFERT').map(e=>({trade:t.key,why:e.why})));
 assert.ok(transfers.length>=7);
 for(const {trade,why} of transfers){
  assert.match(why,/^(Elle a transféré son siège : |Quand une entreprise transfère son siège, )/,trade); // v11: said once, never twice.
  assert.doesNotMatch(why,/déménag|s’install|s'install|nouveaux locaux|quitte son/i,`${trade}: a transfer asserts a move`);
  assert.doesNotMatch(why,/\b(local|locaux)\b/i,`${trade}: a transfer named with premises`);
 }
 assert.equal(tradeByKey('securite-incendie')!.events.find(e=>e.key==='TRANSFERT')!.why,
  'Quand une entreprise transfère son siège, elle revoit souvent sa sécurité incendie (extincteurs, alarme, registre de sécurité).'); // Owner request (27 Dec. 2026): v11 wording.
});

// Owner decision (19 Dec. 2026): the « Agence digitale et IA » trade — validated sentences, prudent (« souvent »), a
// transfer said as a condition, targets without regulated activities, recognised by words only (62.01Z unchanged).
test('v4 agence-ia: validated sentences, no regulated targets, words only',()=>{
 const ia=tradeByKey('agence-ia')!;
 assert.deepEqual(Object.fromEntries(ia.events.map(e=>[e.key,e.why])),{
  CREATION:'Elle vient d’être créée : une jeune entreprise met souvent en place ses outils, son site et sa présence en ligne dans les premiers mois.',
  REPRISE:'Elle vient de reprendre un fonds de commerce : un repreneur revoit souvent les outils, le site et les process dans les premiers mois.', // Owner decision (20 Dec. 2026): faithful to the notice.
  TRANSFERT:'Quand une entreprise transfère son siège, elle en profite souvent pour remettre à plat ses outils et ses supports.'}); // Owner request (27 Dec. 2026): v11, no premises. Owner decision (22 Dec. 2026): v9, no merger sentence.
 for(const e of ia.events){assert.match(e.why,/souvent/);assert.doesNotMatch(e.why,/\bdoit\b|il faut|a déménagé/);}
 assert.deepEqual(ia.targets.map(x=>x.key),['commerces','services','artisans','restauration']);
 const codes=ia.targets.flatMap(x=>x.naf);
 for(const regulated of ['64','65','66','69','71.11','86','87','85'])assert.ok(!codes.some(c=>c===regulated||c.startsWith(regulated+'.')||regulated.startsWith(c+'.')),regulated);
 assert.deepEqual(ia.recognise.naf,[]);
 assert.equal(TABLE.filter(t=>t.recognise.naf.includes('62.01Z')).map(t=>t.key).join(),'agence-web-seo');
});

// Owner decision (20 Dec. 2026): each « pourquoi maintenant » says exactly what the official notice says. A takeover notice
// says the company bought a business (« fonds de commerce »), never that it changed hands or leaders; a creation notice
// says the company was registered, never that a shop opened; a transfer notice says the head office moved.
test('table v5: the event part of each sentence is faithful to the notice',()=>{
 for(const t of TABLE)for(const e of t.events){
  if(e.key==='REPRISE'){assert.ok(e.why.startsWith('Elle vient de reprendre un fonds de commerce : '),`${t.key}: ${e.why}`);
   assert.doesNotMatch(e.why,/changé de (dirigeant|propriétaire)|nouveau (dirigeant|propriétaire)/,`${t.key}: ${e.why}`)}
  if(e.key==='CREATION'){assert.ok(e.why.startsWith('Elle vient d’être créée : '),`${t.key}: ${e.why}`);assert.doesNotMatch(e.why,/vient d’ouvrir|a ouvert/,`${t.key}: ${e.why}`)}
  if(e.key==='TRANSFERT')assert.match(e.why,/^(Elle a transféré son siège : |Quand une entreprise transfère son siège, )/,`${t.key}: ${e.why}`);
 }
});

// Owner decision (20 Dec. 2026): table v6 adds the trade « Brasseurs et fournisseurs de boissons » (La Deux Cinq demo).
// Its sentences word for word; its targets by exact code (never 56.10C fast food); and every OTHER trade byte-identical
// to table v5 (fingerprint of v5's TABLE taken before the change).

// Owner decision (22 Dec. 2026): table v8 — exactly these 17 differences from v7 (7 sentences reworded, the 10 « nouvel
// établissement » sentences removed). asV7 rebuilds table v7 from the current table and this list, so the v6 and v7
// fingerprints below still pin every other byte of the table.
const V8_DIFF:readonly (readonly [string,string,number|string,string,string?])[]=[["changed", "securite-incendie", "TRANSFERT", "Elle a transféré son siège : quand une entreprise change de locaux, elle a souvent besoin de les équiper et de les faire vérifier (extincteurs, alarme, registre de sécurité).", "Elle a transféré son siège : quand une entreprise change de locaux, elle fait souvent équiper et vérifier ses locaux (extincteurs, alarme, registre de sécurité)."], ["removed", "securite-incendie", 1, "ETABLISSEMENT", "Elle a ouvert un nouvel établissement : un nouveau site a souvent besoin d’être équipé et vérifié avant d’accueillir du public ou des salariés."], ["changed", "agence-web-seo", "CREATION", "Elle vient d’être créée : elle a souvent besoin d’un site et d’une fiche Google.", "Elle vient d’être créée : elle met souvent en place son site et sa fiche Google."], ["removed", "agence-web-seo", 3, "ETABLISSEMENT", "Elle a ouvert un nouvel établissement : il a souvent besoin d’une page et d’une fiche Google."], ["removed", "agence-ia", 3, "ETABLISSEMENT", "Elle a ouvert un nouvel établissement : un nouveau lieu demande souvent d’organiser ses outils et sa présence en ligne."], ["changed", "nettoyage", "TRANSFERT", "Elle a transféré son siège : quand une entreprise change de locaux, elle cherche souvent un prestataire de nettoyage.", "Elle a transféré son siège : quand une entreprise change de locaux, elle revoit souvent son nettoyage."], ["removed", "nettoyage", 1, "ETABLISSEMENT", "Elle a ouvert un nouveau site : il a souvent besoin d’un prestataire de nettoyage dès l’ouverture."], ["changed", "expert-comptable", "REPRISE", "Elle vient de reprendre un fonds de commerce : elle a souvent besoin d’un expert-comptable, ou d’en changer, avant son premier bilan.", "Elle vient de reprendre un fonds de commerce : elle choisit souvent un expert-comptable, ou en change, avant son premier bilan."], ["changed", "expert-comptable", "CREATION", "Elle vient d’être créée : elle a souvent besoin d’un expert-comptable avant son premier bilan.", "Elle vient d’être créée : elle choisit souvent son expert-comptable avant son premier bilan."], ["removed", "expert-comptable", 5, "ETABLISSEMENT", "Elle a ouvert un nouvel établissement : sa comptabilité s’alourdit souvent."], ["removed", "courtage-assurance", 3, "ETABLISSEMENT", "Elle a ouvert un nouveau site : il a souvent besoin d’être assuré."], ["removed", "btp-second-oeuvre", 2, "ETABLISSEMENT", "Elle a ouvert un nouveau site : des travaux d’aménagement se décident souvent dans les premières semaines."], ["removed", "recrutement-interim", 0, "ETABLISSEMENT", "Elle a ouvert un nouveau site : elle a souvent besoin de constituer une équipe rapidement."], ["changed", "recrutement-interim", "REPRISE", "Elle vient de reprendre un fonds de commerce : un repreneur a souvent besoin de renforcer l’équipe.", "Elle vient de reprendre un fonds de commerce : un repreneur renforce souvent l’équipe."], ["changed", "immobilier-entreprise", "CREATION", "Elle vient d’être créée : elle cherche souvent des locaux.", "Elle vient d’être créée : elle s’installe souvent dans ses premiers locaux."], ["removed", "immobilier-entreprise", 2, "ETABLISSEMENT", "Elle a ouvert un nouvel établissement : une entreprise qui s’agrandit a souvent d’autres besoins de locaux."], ["removed", "fournisseurs-restauration", 2, "ETABLISSEMENT", "Un nouvel établissement ouvre : il a souvent besoin d’être équipé (caisse, terminal de paiement, cuisine)."]];
// Owner decision (22 Dec. 2026): table v9 — exactly these 10 differences from v8 (the « fusion » sentences removed: a merger is
// never shown). asV8 rebuilds table v8 from the current table and this list, then asV7 rebuilds v7, so every other byte stays pinned.
const V9_DIFF:readonly (readonly [string,string,number,string,string])[]=[["removed","securite-incendie",3,"FUSION","Elle a absorbé une autre société : les sites regroupés ont souvent besoin d’une remise à niveau."],["removed","agence-web-seo",3,"FUSION","Elle a absorbé une autre société : sa marque et son site sont souvent à refaire."],["removed","agence-ia",3,"FUSION","Elle a absorbé une autre société : les outils et les process des deux structures sont souvent à rapprocher."],["removed","nettoyage",3,"FUSION","Elle a absorbé une autre société : ses prestataires sont souvent renégociés."],["removed","expert-comptable",3,"FUSION","Elle a absorbé une autre société : une opération comptable souvent lourde."],["removed","courtage-assurance",3,"FUSION","Elle a absorbé une autre société : ses contrats sont souvent à regrouper."],["removed","recrutement-interim",2,"FUSION","Elle a absorbé une autre société : l’organisation et les équipes sont souvent revues."],["removed","immobilier-entreprise",2,"FUSION","Elle a absorbé une autre société : ses locaux sont souvent regroupés."],["removed","gestion-patrimoine",1,"FUSION","Elle a absorbé une autre société : le patrimoine de la société et de son dirigeant est souvent à réorganiser."],["removed","avocat-affaires",0,"FUSION","Elle a absorbé une autre société : contrats, baux et salariés sont souvent à reprendre."]];
// Owner decision (23 Dec. 2026): table v10 — the ten new trades and the words added to two trades, undone so the
// fingerprints below still pin the earlier trades byte for byte.
const V10_TRADES=['controle-reglementaire','logiciel-bouche','production-video','formation-cyber','protection-sociale','travaux-amenagement','mobilier-bureau','signaletique-enseignes','alarme-videoprotection','logiciel-gestion-pme'];
const V10_WORDS:Record<string,string[]>={nettoyage:['menage','entretien de bureaux','nettoyage de bureaux','agent d entretien','societe de nettoyage','menage de bureaux'],
 'integrateur-reseau':['telephonie','standard telephonique','ligne pro','lignes pro','voip','forfait mobile pro','operateur telecom']};
// Owner request (27 Dec. 2026): table v11 — exactly these 18 differences from v10 (the transfer sentences that named premises).
// asV10 puts them back, so the fingerprints below still pin every other byte of the table.
const V11_DIFF:readonly (readonly [string,string,string])[]=[["securite-incendie", "Elle a transféré son siège : quand une entreprise change de locaux, elle fait souvent équiper et vérifier ses locaux (extincteurs, alarme, registre de sécurité).", "Quand une entreprise transfère son siège, elle revoit souvent sa sécurité incendie (extincteurs, alarme, registre de sécurité)."], ["agence-ia", "Elle a transféré son siège : si elle a changé de locaux, elle en profite souvent pour remettre à plat ses outils et ses supports.", "Quand une entreprise transfère son siège, elle en profite souvent pour remettre à plat ses outils et ses supports."], ["nettoyage", "Elle a transféré son siège : quand une entreprise change de locaux, elle revoit souvent son nettoyage.", "Quand une entreprise transfère son siège, elle revoit souvent son nettoyage."], ["courtage-assurance", "Elle a transféré son siège : quand une entreprise change de locaux, ses contrats d’assurance sont souvent à revoir.", "Quand une entreprise transfère son siège, ses contrats d’assurance sont souvent à revoir."], ["btp-second-oeuvre", "Elle a transféré son siège : quand une entreprise change de locaux, des travaux d’aménagement se décident souvent dans les premières semaines.", "Quand une entreprise transfère son siège, elle revoit souvent ses prestataires, dont ceux du bâtiment."], ["recrutement-interim", "Elle a transféré son siège : quand une entreprise change de locaux, une partie de l’équipe est souvent à recruter sur place.", "Quand une entreprise transfère son siège, une partie de l’équipe est souvent à recruter sur place."], ["immobilier-entreprise", "Elle a transféré son siège : quand une entreprise change de locaux, l’ancien local se libère souvent.", "Quand une entreprise transfère son siège, elle revoit souvent ses besoins immobiliers."], ["integrateur-reseau", "Elle a transféré son siège : une entreprise qui change de locaux revoit souvent son réseau, sa téléphonie et sa sécurité informatique.", "Quand une entreprise transfère son siège, elle revoit souvent son réseau, sa téléphonie et sa sécurité informatique."], ["controle-reglementaire", "Elle a transféré son siège : quand une entreprise change de locaux, elle en fait souvent vérifier les installations.", "Quand une entreprise transfère son siège, elle fait souvent vérifier ses installations."], ["logiciel-bouche", "Elle a transféré son siège : quand une entreprise change de locaux, elle revoit souvent ses outils de caisse et de gestion.", "Quand une entreprise transfère son siège, elle revoit souvent ses outils de caisse et de gestion."], ["production-video", "Elle a transféré son siège : quand une entreprise change de locaux, elle met souvent à jour sa présentation et ses contenus.", "Quand une entreprise transfère son siège, elle met souvent à jour sa présentation et ses contenus."], ["formation-cyber", "Elle a transféré son siège : quand une entreprise change de locaux, elle revoit souvent ses accès et ses usages informatiques.", "Quand une entreprise transfère son siège, elle revoit souvent ses accès et ses usages informatiques."], ["protection-sociale", "Elle a transféré son siège : quand une entreprise change de locaux, elle revoit souvent ses contrats, dont la mutuelle.", "Quand une entreprise transfère son siège, elle revoit souvent ses contrats, dont la mutuelle."], ["travaux-amenagement", "Elle a transféré son siège : quand une entreprise change de locaux, elle fait souvent aménager les lieux.", "Quand une entreprise transfère son siège, elle revoit souvent l’aménagement de ses bureaux."], ["mobilier-bureau", "Elle a transféré son siège : quand une entreprise change de locaux, elle renouvelle souvent une partie de son mobilier.", "Quand une entreprise transfère son siège, elle renouvelle souvent une partie de son mobilier."], ["signaletique-enseignes", "Elle a transféré son siège : quand une entreprise change de locaux, elle refait souvent son enseigne et sa signalétique.", "Quand une entreprise transfère son siège, elle refait souvent son enseigne et sa signalétique."], ["alarme-videoprotection", "Elle a transféré son siège : quand une entreprise change de locaux, elle fait souvent installer une alarme et un contrôle d’accès.", "Quand une entreprise transfère son siège, elle fait souvent installer une alarme et un contrôle d’accès."], ["logiciel-gestion-pme", "Elle a transféré son siège : quand une entreprise change de locaux, elle revoit souvent ses outils de gestion.", "Quand une entreprise transfère son siège, elle revoit souvent ses outils de gestion."]];
// Owner request (2 Jan. 2027): table v12 — one new trade, taken out here so the fingerprints below still pin every other byte.
const V12_TRADE='chariots-manutention';
const asV11=(table:typeof TABLE)=>table.filter(t=>t.key!==V12_TRADE);
function asV10(table:typeof TABLE):typeof TABLE{
 const t=JSON.parse(JSON.stringify(asV11(table))) as {key:string;events:{key:string;why:string}[]}[];
 for(const [trade,before,after] of V11_DIFF){const e=t.find(x=>x.key===trade)!.events.find(x=>x.key==='TRANSFERT')!;assert.equal(e.why,after,`${trade}: v11 sentence`);e.why=before}
 return t as unknown as typeof TABLE;
}
function asV9(table:typeof TABLE):typeof TABLE{
 const t=(JSON.parse(JSON.stringify(asV10(table))) as {key:string;recognise:{keywords:string[]}}[]).filter(x=>!V10_TRADES.includes(x.key));
 for(const [trade,words] of Object.entries(V10_WORDS)){const tr=t.find(x=>x.key===trade)!;
  assert.deepEqual(tr.recognise.keywords.slice(-words.length),words,`${trade}: v10 words at the end`);tr.recognise.keywords.splice(-words.length)}
 // The one renamed earlier trade: only its displayed name changed.
 const drinks=t.find(x=>x.key==='fournisseurs-boissons')! as unknown as {label:string};
 assert.equal(drinks.label,'Bières et boissons');drinks.label='Brasseurs et fournisseurs de boissons';
 // The target group added for « Logiciel pour commerces de bouche » is used by no earlier trade.
 return t as unknown as typeof TABLE;
}
function asV8(table:typeof TABLE):typeof TABLE{
 const t=JSON.parse(JSON.stringify(table)) as {key:string;events:{key:string;why:string}[]}[];
 for(const [,trade,i,key,why] of V9_DIFF){const tr=t.find(x=>x.key===trade)!;assert.ok(!tr.events.some(x=>x.key===key),`${trade}: ${key} removed`);tr.events.splice(i,0,{key,why})}
 return t as unknown as typeof TABLE;
}
function asV7(table:typeof TABLE):unknown{
 const t=JSON.parse(JSON.stringify(table)) as {key:string;events:{key:string;why:string}[]}[];
 for(const [kind,trade,a,b,c] of V8_DIFF){const tr=t.find(x=>x.key===trade)!;
  if(kind==='changed'){const e=tr.events.find(x=>x.key===a)!;assert.equal(e.why,c,`${trade} ${a}: v8 sentence`);e.why=b}
  else{assert.ok(!tr.events.some(x=>x.key===b),`${trade}: ${b} removed`);tr.events.splice(a as number,0,{key:b,why:c!})}}
 return t;
}
test('table v6: the beverage trade as validated, and every other trade unchanged since v5',async()=>{
 const b=tradeByKey('fournisseurs-boissons')!;
 // Owner decision (23 Dec. 2026): shown « Bières et boissons »; the name only (asV9 restores the former one for the fingerprints).
 assert.equal(b.label,'Bières et boissons');assert.equal(b.status,'VALIDE');
 assert.deepEqual(b.events.map(e=>[e.key,e.why]),[
  ['REPRISE','Elle vient de reprendre un fonds de commerce : un repreneur revoit souvent ses fournisseurs et sa carte des boissons.'],
  ['CREATION','Elle vient d’être créée : ses fournisseurs et sa carte des boissons se choisissent souvent avant l’ouverture.']]);
 assert.deepEqual(b.targets.map(x=>[x.key,x.naf]),[['restaurants-bars',['56.10A','56.30Z']],['cavistes',['47.25Z']],['epiceries-fines',['47.29Z']]]);
 assert.ok(!b.targets.flatMap(x=>x.naf).some(c=>'56.10C'.startsWith(c)),'never fast food');
 const {createHash}=await import('node:crypto');
 // Owner decision (22 Dec. 2026): the v7 trade is left out too, so this fingerprint still pins v5's trades.
 const others=(asV7(asV8(asV9(TABLE))) as {key:string}[]).filter(t=>t.key!=='fournisseurs-boissons'&&t.key!=='integrateur-reseau');
 assert.equal(createHash('sha256').update(JSON.stringify(others)).digest('hex'),'4f69089629adfbd7de43096b4022bd9447ea735048275e22a07502a778c9ef63');
 // Its own activity codes are not claimed by another trade.
 for(const c of ['11.05Z','46.34Z'])assert.equal(TABLE.filter(t=>t.recognise.naf.includes(c)).map(t=>t.key).join(),'fournisseurs-boissons',c);
});

// Owner decision (21 Dec. 2026): « Votre cible » never promises mergers (we do not detect them) nor new premises.
test('Votre cible: transfers first, takeovers and creations, never a merger, an absorption, « déménager » nor an establishment',async()=>{
 const {appEventsPhrase}=await import('../src/onboarding/proposal.ts');
 assert.equal(appEventsPhrase(['TRANSFERT','REPRISE','FUSION','CREATION']),'de transférer leur siège, d’être reprises ou créées');
 assert.equal(appEventsPhrase(['CREATION','REPRISE']),'d’être reprises ou créées');
 assert.equal(appEventsPhrase(['FUSION','TRANSFERT','CEDANT']),'de transférer leur siège ou d’être reprises');
 assert.equal(appEventsPhrase(['CREATION']),'d’être créées');
 const FORBID=/fusion|fusionn|absorb|absorption|d[ée]m[ée]nag|[ée]tablissement/i;
 const zone={departments:['77'],radius_km:30,centre_label:'Annet-sur-Marne',communes:[],postal_codes:[]};
 for(const t of TABLE){const p=defaultProposal(t);
  const s=proposalSentence({trade:t,city:'Annet-sur-Marne',targets:p.targets,zone,events:[...EVENT_KEYS]});
  assert.doesNotMatch(s.split(', qui viennent')[1]??s,FORBID,s);
  assert.doesNotMatch(proposalSentence({trade:t,city:null,targets:p.targets,zone,events:p.events}),FORBID);}
});

// Owner decision (22 Dec. 2026): table v7 adds the trade « Intégrateurs réseau, télécoms et sécurité » (Axians demo).
// Its sentences word for word; every company as target; recognised by the words of the site only; and every OTHER trade
// byte-identical to table v6 (fingerprint of v6's TABLE taken before the change).
test('table v7: the network integrator trade as validated, and every other trade unchanged since v6',async()=>{
 const n=tradeByKey('integrateur-reseau')!;
 assert.equal(n.label,'Intégrateurs réseau, télécoms et sécurité');assert.equal(n.status,'VALIDE');
 assert.deepEqual(n.events.map(e=>[e.key,e.why]),[
  ['TRANSFERT','Quand une entreprise transfère son siège, elle revoit souvent son réseau, sa téléphonie et sa sécurité informatique.'], // Owner request (27 Dec. 2026): v11.
  ['CREATION','Elle vient d’être créée : son réseau, sa téléphonie et sa sécurité informatique sont souvent à mettre en place.'],
  ['REPRISE','Elle vient de reprendre un fonds de commerce : un repreneur revoit souvent le réseau, la téléphonie et la sécurité en place.']]);
 assert.deepEqual(n.targets.map(x=>x.key),['toutes']);
 assert.deepEqual(n.recognise.naf,[]);
 const {createHash}=await import('node:crypto');
 const others=(asV7(asV8(asV9(TABLE))) as {key:string}[]).filter(t=>t.key!=='integrateur-reseau');
 assert.equal(createHash('sha256').update(JSON.stringify(others)).digest('hex'),'e6b77c806709739181466bba9190eb0aa618f3c76a20ff3f757d95c445e1422b');
});

// Owner decision (23 Dec. 2026): table v10 — ten new trades, validated with their sentences; mutual insurance puts
// takeovers and transfers before creations; « ménage » finds « Nettoyage et propreté »; the telephony words find the network
// integrator; each new trade is found by one of its everyday words.
test('table v10: ten trades as validated, everyday words, mutual insurance order',async()=>{
 const {readPhrase}=await import('../src/onboarding/api.ts');
 const found=(text:string)=>readPhrase(text).trades.map(t=>t.key);
 assert.deepEqual(found('je fais du ménage'),['nettoyage']);
 assert.deepEqual(found('Ménage de bureaux'),['nettoyage']);
 assert.deepEqual(found('standard téléphonique'),['integrateur-reseau']);
 const words:[string,string][]=[['bureau de contrôle','controle-reglementaire'],['logiciel de caisse','logiciel-bouche'],['vidéaste','production-video'],
  ['formation cybersécurité','formation-cyber'],['mutuelle entreprise','protection-sociale'],['agencement','travaux-amenagement'],
  ['mobilier de bureau','mobilier-bureau'],['enseignes','signaletique-enseignes'],['télésurveillance','alarme-videoprotection'],['logiciel de gestion','logiciel-gestion-pme']];
 for(const [w,k] of words)assert.deepEqual(found(w),[k],w);
 assert.deepEqual(TABLE.map(t=>t.key).filter(k=>V10_TRADES.includes(k)),V10_TRADES);
 for(const k of V10_TRADES){const t=tradeByKey(k)!;assert.equal(t.status,'VALIDE',k);
  assert.deepEqual(t.events.map(e=>e.key).sort(),['CREATION','REPRISE','TRANSFERT'],k);}
 assert.deepEqual(tradeByKey('protection-sociale')!.events.map(e=>e.key),['REPRISE','TRANSFERT','CREATION']);
 assert.deepEqual(tradeByKey('protection-sociale')!.targets.map(t=>t.key),['toutes']);
 assert.deepEqual(tradeByKey('logiciel-bouche')!.targets.map(t=>[t.key,t.naf]),[['commerces-bouche',['10.13B','10.71B','10.71C','10.71D','10.72Z','47.2']]]);
 assert.equal(asV11(TABLE).length,24);
 // Owner decision (23 Dec. 2026): the three names as given; what each trade recognises, targets and says is unchanged.
 const named=(k:string)=>[tradeByKey(k)!.label,tradeByKey(k)!.who];
 assert.deepEqual(named('controle-reglementaire'),['Vérifications réglementaires des bâtiments','dans les vérifications réglementaires des bâtiments']);
 assert.deepEqual(named('travaux-amenagement'),['Aménagement de bureaux et commerces','dans l’aménagement de bureaux et commerces']);
 assert.deepEqual(named('fournisseurs-boissons'),['Bières et boissons','brasseur ou fournisseur de boissons']);
 assert.deepEqual(found('brasserie artisanale'),['fournisseurs-boissons']);
});

// Owner request (27 Dec. 2026): « « Une entreprise qui change de locaux revoit souvent ses prestataires » → « Quand une entreprise
// transfère son siège, elle revoit souvent ses prestataires. » » — the 18 sentences, and the whole v10 table byte for byte otherwise.
test('table v11: a transfer is never a change of premises, and nothing else changed since v10',async()=>{
 const {createHash}=await import('node:crypto');
 assert.equal(V11_DIFF.length,18);
 for(const [trade,,why] of V11_DIFF)assert.match(why,/^Quand une entreprise transfère son siège, .*\bsouvent\b/,trade);
 assert.equal(createHash('sha256').update(JSON.stringify(asV10(TABLE))).digest('hex'),'185f1b1c401c5b59f3d879a8f39127096f1a21373f0d63cf9436532ce42e25ba');
});

// Owner request (2 Jan. 2027): « Ce métier n'existe pas dans l'appli. Propose sa cible (industrie, commerce de gros, transport et
// entrepôts) et les événements utiles, avec des raisons d'appeler qui disent « souvent ». »
test('table v12: forklifts and handling equipment, and nothing else changed since v11',async()=>{
 const {readPhrase}=await import('../src/onboarding/api.ts');const {defaultTargets}=await import('../src/onboarding/target-table.ts');
 assert.equal(TABLE.length,25);const t=tradeByKey(V12_TRADE)!;
 assert.deepEqual(t.targets.map(x=>x.label),['industrie','commerce de gros','transport et entrepôts']);assert.deepEqual(defaultTargets(t).length,3);
 const naf=t.targets.flatMap(x=>x.naf);const has=(code:string)=>naf.some(p=>code.startsWith(p));
 for(const code of ['10.13A','10.71A','10.89Z','25.62B','46.39B','46.90Z','49.41A','52.10B','52.29B'])assert.ok(has(code),code);
 // An agent without stock, a taxi, a shop, an airport service, a neighbourhood bakery or cooked-meat shop: no forklift.
 for(const code of ['10.71B','10.71C','10.71D','10.13B','46.19B','49.32Z','47.11D','52.23Z','70.22Z'])assert.ok(!has(code),code);
 for(const e of t.events){assert.match(e.why,/\bsouvent\b/);assert.doesNotMatch(e.why,/—|–|locaux|déménag|établissement/)}
 assert.deepEqual(t.recognise.naf,[],'never from a register code');
 // The words of the real request, and the other everyday ways to say it; a training centre or a temp agency is not this trade.
 for(const w of ['Chariot élévateur','location de chariots élévateurs','vente de transpalettes','matériel de manutention'])assert.deepEqual(readPhrase(w).trades.map(x=>x.key),[V12_TRADE],w);
 for(const w of ['agence d’intérim','nettoyage de bureaux','sécurité incendie','location de chariots à bonbons'])assert.ok(!readPhrase(w).trades.some(x=>x.key===V12_TRADE),w);
});
