// Owner decision (6 Dec. 2026): an official BODACC notice is named « Transfert de siège » / « Reprise de fonds ».
// Labels only — the decision of the engine is unchanged (same timing weight, decay and affinity as before).
import test from 'node:test';
import assert from 'node:assert/strict';
import {classifySignal,type NbaSignal} from '../src/nba/engine.ts';
import {REGISTRY,entryOf} from '../src/nba/registry.ts';

const NOW=new Date('2026-12-06T12:00:00Z');
const daysAgo=(d:number)=>new Date(NOW.getTime()-d*86400000).toISOString();
let n=0;
const bodacc=(o:Partial<NbaSignal>):NbaSignal=>({id:`b${++n}`,signal_type:'new_site',status:'VERIFIED',title:'Modifications diverses — SOCIETE EXEMPLE',
 excerpt:'Modifications diverses — Transfert du siège social. Ancienne adresse : 1 rue A 77000 Melun.',source_url:'https://www.bodacc.fr/annonce/detail/A1',
 source_domain:'www.bodacc.fr',source_type:'legal_announcement',confidence:0.9,event_date:null,published_at:daysAgo(3),observed_at:daysAgo(3),matched_terms:[],provider:'bodacc',...o} as NbaSignal);

test('a head-office move in a BODACC notice reads « Transfert de siège »',()=>{
 for(const excerpt of ['Transfert du siège social','transfert de siège à compter du 1er décembre','Nouvelle adresse du siège : 2 rue B','Siège social transféré','Nouveau siège : Meaux']){
  const c=classifySignal(bodacc({excerpt}),NOW)!;
  assert.equal(c.commercial_type,'TRANSFERT_SIEGE',excerpt);
  assert.equal(entryOf(c.commercial_type).label.fr,'Transfert de siège');
 }
});

// Owner decision (27 Dec. 2026): an official creation notice reads « Création » (tests/creation-label.test.ts); before, « Nouvelle implantation ».
test('a creation notice reads « Création d’entreprise »; the same words outside an official notice are not a BODACC move',()=>{
 assert.equal(classifySignal(bodacc({title:'Créations — SOCIETE EXEMPLE',excerpt:'Créations — Commerce de détail'}),NOW)!.commercial_type,'CREATION');
 // The family « Immatriculations » is nearly all companies that moved in from another registry: not a creation.
 assert.equal(classifySignal(bodacc({title:'Immatriculations — SOCIETE EXEMPLE',excerpt:'Immatriculations — Commerce de détail'}),NOW)!.commercial_type,'NEW_LOCATION');
 assert.equal(classifySignal(bodacc({source_type:'web_page',provider:'web_search'}),NOW)!.commercial_type,'NEW_LOCATION');
});

test('a BODACC purchase (the buyer) reads « Reprise de fonds »; any other acquisition stays « Autre signal »',()=>{
 const c=classifySignal(bodacc({signal_type:'acquisition',title:'Ventes et cessions — SOCIETE EXEMPLE',excerpt:'Achat d’un fonds de commerce de restauration'}),NOW)!;
 assert.equal(c.commercial_type,'REPRISE_FONDS');
 assert.equal(entryOf(c.commercial_type).label.fr,'Reprise de fonds');
 assert.equal(classifySignal(bodacc({signal_type:'acquisition',source_type:'press',provider:'web_search'}),NOW)!.commercial_type,'OTHER');
});

test('labels only: same timing weight, decay, affinity and need as the entry each notice fell into before',()=>{
 const pairs:[string,string][]=[['TRANSFERT_SIEGE','NEW_LOCATION'],['REPRISE_FONDS','OTHER'],['CREATION','NEW_LOCATION']];
 for(const [now,before] of pairs){
  const a=entryOf(now as never),b=entryOf(before as never);
  assert.equal(a.timingWeight,b.timingWeight,now);assert.equal(a.affinity,b.affinity,now);assert.equal(a.need,b.need,now);
  assert.equal(a.decay,undefined,`${now}: the base type's decay, as ${before}`);assert.equal(b.decay,undefined);
 }
 for(const [type,age] of [['new_site',3],['new_site',20],['acquisition',3],['acquisition',40]] as const){
  const c=classifySignal(bodacc({signal_type:type,published_at:daysAgo(age),observed_at:daysAgo(age)}),NOW)!;
  const old=classifySignal(bodacc({signal_type:type,published_at:daysAgo(age),observed_at:daysAgo(age),source_type:'web_page',provider:'web_search'}),NOW)!;
  assert.deepEqual([c.freshness,c.timing,c.affinity,c.decay],[old.freshness,old.timing,old.affinity,old.decay],`${type} at ${age} days`);
 }
 // The specific entries come before the generic ones (first match wins).
 const i=(t:string)=>REGISTRY.findIndex(e=>e.type===t);
 assert.ok(i('TRANSFERT_SIEGE')<i('NEW_LOCATION')&&i('REPRISE_FONDS')<i('OTHER'));
});
