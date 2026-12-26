// The reason to call on the demo link « Aujourd'hui » (owner decision of 22 Dec. 2026, migration 098): a company created or
// that bought a business says its event, when, and why to call it, as a move already does — in place of « Correspond à votre
// cible. » The code works before the migration (same page as today) and after it.
import test from 'node:test';
import assert from 'node:assert/strict';
import {demoTodayView} from '../src/demo-share/today.ts';
import {renderDemoTodayPage} from '../src/demo-share/today-page.ts';
import {whyNowOf} from '../src/transfer-origin/lead.ts';
import {TABLE} from '../src/onboarding/target-table.ts';

const NOW=new Date('2026-12-26T09:00:00Z'),P='07f01451-0000-4000-8000-000000000098';
const url=(n:string)=>`https://www.bodacc.fr/pages/annonces-commerciales-detail/?q.id=id:${n}`;
const row=(id:string,name:string,notice:string,type:string)=>({id,project_id:P,prospect_id:`p-${id}`,recommended_action:'CONTACT',rule:'CONTACT_RULE',state:'PENDING',opportunity_score:80,
 fit_score:70,fit_basis:'verified',intent_score:60,timing_score:60,freshness_score:60,evidence_quality_score:60,primary_kind:'signal',primary_signal_type:type,primary_evidence_status:'VERIFIED',
 signal_age_days:5,primary_detail:{place:'69 · Lyon',geo_relevance:'MATCH'},scores:{fit:{profile:{state:'SUFFICIENT',supporting:['Dans votre zone'],missing:[]}}},
 explanation:{why_this_account:[],why_now:[{kind:'fact',text:'Annonce',refs:[{kind:'signal',source_url:url(notice)}]}],why_this_action:[],inferred:[],unknown:[]},
 computed_at:'2026-12-26T08:00:00Z',prospects:{name,siren:'known'}});
const proof=(id:string,n:string)=>({prospect_id:`p-${id}`,excerpt:'activité principale (code NAF) : 56.30Z — Débits de boissons',source_url:url(n),created_at:'2026-12-24T07:00:00Z'});
const RAW={project:{name:'Démo boissons'},expires_at:'2027-01-02T09:00:00Z',trade_key:'boissons',transfers:{},tenders:null,
 rows:[row('a','LE BAR NEUF','B2026000001','NEW_LOCATION'),row('b','LE REPRENEUR','B2026000002','REPRISE_FONDS')],
 evidence:[proof('a','B2026000001'),proof('b','B2026000002')]};
const confirmations=[{prospect_id:'p-a',event:'CREATION',source_url:url('B2026000001')},{prospect_id:'p-b',event:'REPRISE',source_url:url('B2026000002')}];
const page=(raw:unknown)=>renderDemoTodayPage(demoTodayView(raw,NOW)!,{now:NOW.getTime()});
const TRADE=TABLE.find(t=>/boisson|bière/i.test(t.label))!.key;
const raw={...RAW,trade_key:TRADE};

test('after the migration: each card says the event, when, why to call and the notice — never « Correspond à votre cible »',()=>{
 const html=page({...raw,confirmations});
 assert.doesNotMatch(html,/Correspond à votre cible/);
 for(const [label,event,notice] of [['Création d’entreprise','CREATION','B2026000001'],['Reprise d’un fonds (repreneur)','REPRISE','B2026000002']] as const){
  const why=whyNowOf(TRADE,event)!;assert.ok(why,event);
  const card=html.split('<article').find(c=>c.includes(notice))!;
  assert.ok(card.includes(`<p class="ev">${label} · il y a 5 jours</p>`),card);
  assert.ok(card.includes(why.replace(/'/g,'&#39;'))||card.includes(why),why);
  assert.match(card,/Voir l’annonce officielle/);
 }
});
test('before the migration (no key), or with an answer that cannot be read: the page of today, never refused',()=>{
 const today=page(raw);
 assert.equal((today.match(/data-testid="demo-today-card"/g)??[]).length,2);
 assert.match(today,/Correspond à votre cible/);
 for(const bad of [null,'x',[{prospect_id:1}],{}])assert.equal(page({...raw,confirmations:bad}),today,JSON.stringify(bad));
});
test('an event is said only for the very notice it was confirmed on, and only when it is the card’s own',()=>{
 const other=page({...raw,confirmations:[{...confirmations[0],source_url:url('B2026000999')},{...confirmations[1],event:'CEDANT'}]});
 assert.doesNotMatch(other,/Création d’entreprise|Reprise d’un fonds/);
 const one=page({...raw,confirmations:[confirmations[1]]});// the other confirmation was revoked: the database returns nothing for it
 assert.match(one,/Reprise d’un fonds/);assert.doesNotMatch(one,/Création d’entreprise/);
});
test('a move keeps its own sentence: its age is said once',()=>{
 const move={...raw,rows:[row('c','LE PARTANT','B2026000003','TRANSFERT_SIEGE')],evidence:[proof('c','B2026000003')],
  transfers:{B2026000003:{status:'FOUND',former:{commune:'Villeurbanne',postal_code:'69100',department:'69'},new:{commune:'Lyon',postal_code:'69003',department:'69'}}},
  confirmations:[{prospect_id:'p-c',event:'TRANSFERT',source_url:url('B2026000003')}]};
 assert.equal((page(move).match(/il y a 5 jours/g)??[]).length,1);
});
