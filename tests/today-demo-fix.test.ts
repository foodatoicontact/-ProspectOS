// Owner decisions of 6 Dec. 2026 (the demo project's Today screen was unusable: 0 to contact, 15 « à vérifier » cards, each
// saying « Correspondance à votre cible pas encore documentée. Le signal doit être vérifié avant toute décision. »):
//  1. no type of event is ever shown without a verifiable source and an https link to it;
//  3. the cards « à contacter » come first; the companies without SIREN are one folded block « N entreprises à identifier »
//     with « Identifier l'entreprise » opening the register's candidates; 0 to contact = a useful empty state (« Réglez votre
//     cible… » + a button to « Votre cible »), never a list of companies waiting;
//  4. the card of a company without SIREN says it in plain words, no jargon.
import test from 'node:test';
import assert from 'node:assert/strict';
import {readFileSync} from 'node:fs';
import {todayV2,eventSourceUrl,IDENTIFY_TEXT,toIdentify} from '../src/ui/v2/today/model.ts';
import {DEMO_ROWS,ALL_STATES_ROWS,CANARY_ROWS} from '../src/ui/v2/today/fixture.ts';
import {REGISTRY} from '../src/nba/registry.ts';
import type {TodayRow} from '../src/nba/today.ts';
const read=(p:string)=>readFileSync(new URL(`../${p}`,import.meta.url),'utf8');
const OLD_UNKNOWN='Correspondance à votre cible pas encore documentée.';
const OLD_VERIFY='Le signal doit être vérifié avant toute décision.';
const JARGON=/\b(FIT|ICP|SIREN|SIRET|NAF|BODACC|INSEE|score|signal|lead|matching|registry)\b/i;

const withRefs=(r:TodayRow,url:string|null):TodayRow=>({...r,explanation:{...r.explanation,
 why_now:[{kind:'fact',text:'Un fait.',refs:url?[{kind:'signal',id:'x',source_url:url}]:[]}]}});

test('1 — no event type is shown without an https link to its source, whatever the type',()=>{
 const base=DEMO_ROWS[0]!;
 for(const e of REGISTRY){
  const r={...base,primary_signal_type:e.type};
  for(const bad of [null,'','http://example.org/x','javascript:alert(1)','https://localhost/x','pas un lien']){
   const m=todayV2([withRefs(r,bad)],'fr');
   assert.equal(m.cards[0]?.signal??null,null,`${e.type} shown with ${bad}`);
  }
  assert.equal(todayV2([withRefs(r,'https://www.bodacc.fr/pages/annonces-commerciales-detail/?q.id=id:A1')],'fr').cards[0]?.signal?.type,e.label.fr);
 }
 assert.match(read('src/ui/v2/activity/ActivityV2.tsx'),/const what=!sourced\?tr\('nba\.noSignal'\):/,'Activité: the same rule');
 for(const r of [...ALL_STATES_ROWS,...CANARY_ROWS,...DEMO_ROWS])
  for(const c of todayV2([r],'fr').cards)if(c.signal)assert.ok(eventSourceUrl(r)?.startsWith('https://'),`${c.id}: an event without a link`);
});

test('3 — companies to contact first; the ones without SIREN leave the list for one block, counted apart',()=>{
 const m=todayV2(DEMO_ROWS,'fr');
 assert.deepEqual(m.cards.map(c=>c.section),['contact','contact','contact']);
 assert.deepEqual(m.identify.map(c=>c.id),['d4','d5','d6','d7']);
 assert.deepEqual(m.counts,{contact:3,verify:0,engage:0,watched:0,document:0,identify:4});
 assert.equal(m.total,3);
 assert.ok(!m.cards.some(c=>c.action.kind==='IDENTIFY')&&!m.watched.some(c=>c.action.kind==='IDENTIFY'));
 const order=todayV2(ALL_STATES_ROWS,'fr').cards.map(c=>c.section);
 assert.equal(order.lastIndexOf('contact'),order.filter(s=>s==='contact').length-1,'a card to contact after another one');
 // A row read before the SIREN was selected (no siren key) keeps its card.
 assert.equal(toIdentify(CANARY_ROWS[0]!),false);
 assert.equal(toIdentify({...CANARY_ROWS[0]!,prospects:{name:'X',siren:null}}),true);
 assert.match(read('src/nba/api.ts'),/prospects\(name,city,website,status,siren\)'/,'the Today rows carry the SIREN');
});

test('4 — the card of a company without SIREN: the owner\'s sentence and button, never the old ones, no jargon',()=>{
 assert.equal(IDENTIFY_TEXT.fr.body,'On n’a pas encore identifié cette entreprise avec certitude. Confirmez-la en un clic pour débloquer le contact.');
 assert.equal(IDENTIFY_TEXT.fr.action,'Identifier l’entreprise');
 assert.equal(IDENTIFY_TEXT.fr.block(4),'4 entreprises à identifier');assert.equal(IDENTIFY_TEXT.fr.block(1),'1 entreprise à identifier');
 for(const c of todayV2(DEMO_ROWS,'fr').identify){
  assert.equal(c.explanation,IDENTIFY_TEXT.fr.body);assert.equal(c.note,null);
  assert.deepEqual({kind:c.action.kind,label:c.action.label},{kind:'IDENTIFY',label:'Identifier l’entreprise'});
  assert.ok(![c.explanation,c.note??'',c.action.label??''].some(t=>t.includes(OLD_UNKNOWN)||t.includes(OLD_VERIFY)));
 }
 for(const l of ['fr','en'] as const){const x=IDENTIFY_TEXT[l];
  for(const t of [x.body,x.action,x.block(3),x.open,x.title])assert.doesNotMatch(t,JARGON,`${l}: ${t}`);}
 const ui=read('src/ui/v2/today/TodayV2.tsx');
 // Owner decision (6 Dec. 2026, after #144): the empty day's title became « Collez l’adresse de votre site, on vous montre vos
 // premières entreprises » (guarded in tests/today-empty-state.test.ts).
 for(const t of ['Collez l’adresse de votre site, on vous montre vos premières entreprises','Choisissez la bonne entreprise parmi celles du registre. Rien n’est enregistré tant que vous n’avez pas choisi.','Voir les entreprises du registre'])
  {assert.ok(ui.includes(t),t);assert.doesNotMatch(t,JARGON,t)}
});

test('3 — the screen: no list while nothing is to contact, the empty state leads to « Votre cible », one folded block',()=>{
 const ui=read('src/ui/v2/today/TodayV2.tsx');
 // Owner decision (20 Dec. 2026, trial PR): the invitation to paste the site only while there is no target.
 // Owner request (27 Dec. 2026, one style for ProspectOS): no card around it, no filters. Owner request of the same day: the companies to
 // confirm are one folded line under the list, on a day without a new company too (never on the invitation to paste the site);
 // those being watched, with nothing to do, are not said here any more.
 assert.match(ui,/const \[first,\.\.\.others\]=of\('contact'\);/);
 assert.match(ui,/const noTarget=!!model&&!first&&hasTarget===false,/);
 assert.match(ui,/\{noTarget&&<div className="pos-empty" data-testid="today-no-contact">/);
 assert.match(ui,/\{onTarget\?<Button size="lg" variant="primary" onClick=\{onTarget\}>\{t\.noContactAction\}<\/Button>/);
 assert.ok(ui.includes('{first&&talking.length>0&&<section'));assert.ok(ui.includes('{!noTarget&&toConfirm.length>0&&<section'));assert.doesNotMatch(ui,/counts\.watched>0/);
 assert.match(ui,/<IdentifyBlock cards=\{model\.identify\}/);
 assert.match(ui,/const \[open,setOpen\]=useState\(false\)/,'the block starts folded');
 assert.match(ui,/<PublicRecordsControl prospectId=\{current\.prospectId\}/,'« Identifier » opens the register\'s candidates');
 // Owner decision (6 Dec. 2026, after #144): the button also asks « Votre cible » to focus the website field.
 // Owner decision (20 Dec. 2026, migration 093): Today also receives onOffers, for the trial banner (Solo or Pro).
 assert.match(read('app/page.tsx'),/paywall=\{v2Paywall\} onTarget=\{\(\)=>\{v2\.requestSiteFocus\(\);v2Navigate\('settings'\)\}\} onOffers=\{\(\)=>setModal\('pricing'\)\}\/>/,'« Votre cible » is the settings screen (view icp)');
});
