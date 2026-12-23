// Owner decision (22 Dec. 2026): « fusion », « absorber », « absorption » and « déménager » never appear in what a user sees,
// and a merger is never shown — not on « Votre cible », a record, a card, the recap, either kind of demo, the home page, the
// public pages or the dedicated watch. « établissement » is forbidden wherever an EVENT is named (no source for openings);
// it stays allowed where it means a place (« le site officiel de l’établissement ») — tests/geo-no-establishment-claims
// keeps the public pages from promising openings. The merger notices are still collected (group rule): only their display goes.
// Earlier, the guard only rendered the /d/ demo with its shown companies — this one renders every surface.
import test from 'node:test';
import assert from 'node:assert/strict';
import {readFileSync} from 'node:fs';
import {TABLE,EVENT_KEYS,EVENT_LABEL,tradeByKey} from '../src/onboarding/target-table.ts';
import {eventShown,eventHasSource} from '../src/onboarding/event-sources.ts';
import {proposalSentence,appEventsPhrase,defaultProposal} from '../src/onboarding/proposal.ts';
import {demoTargetView} from '../src/demo-share/target.ts';
import {leadLines,leadText,whyNowOf} from '../src/transfer-origin/lead.ts';
import {HOME_TRADES,WHY_EN} from '../src/ui/v2/home/trades.ts';
import {seoPages} from '../src/domain/seo-content.ts';
import {KIND_LABEL,KIND_SOURCE} from '../src/leads/model.ts';
import {HOME_EVENTS} from '../src/onboarding/api.ts';

const MERGER=/(?<!\p{L})(fusions?|fusionn\w*|absorb\w*|absorption\w*|déménag\w*)(?!\p{L})/iu;
const OPENING=/(?<!\p{L})(nouvel\s+)?établissements?(?!\p{L})/iu;
const clean=(s:string,what:string,event=true)=>{assert.doesNotMatch(s,MERGER,what);if(event)assert.doesNotMatch(s,OPENING,what)};
const read=(p:string)=>readFileSync(new URL(p,import.meta.url),'utf8');
const ALL=[...EVENT_KEYS];

test('a merger keeps its source (collected for the group rule) but is never shown; no default, no count',()=>{
 assert.equal(eventHasSource('FUSION'),true,'the notices are still collected');
 assert.equal(eventShown('FUSION'),false);assert.equal(eventShown('ETABLISSEMENT'),false);
 for(const k of ['TRANSFERT','REPRISE','CEDANT','CREATION'])assert.equal(eventShown(k),true,k);
 for(const t of TABLE){assert.ok(!t.events.some(e=>e.key==='FUSION'||e.key==='ETABLISSEMENT'),t.key);
  assert.ok(!defaultProposal(t).events.includes('FUSION'),`${t.key}: never checked by default`)}
 assert.ok(!HOME_EVENTS.includes('FUSION'),'never counted on the empty « Aujourd’hui »');
});

test('« Votre cible »: every trade’s events, labels, sentences and proposal — even for a saved profile that still lists a merger',()=>{
 const zone={departments:['77'],radius_km:30,centre_label:null,communes:[],postal_codes:[]};
 for(const t of TABLE){
  for(const e of t.events.filter(x=>eventShown(x.key))){clean(EVENT_LABEL[e.key],`${t.key} label`);clean(e.why,`${t.key} ${e.key}`)}
  const p=defaultProposal(t);
  for(const events of [p.events,ALL])for(const join of [undefined,'ou' as const]){
   const s=proposalSentence({trade:t,city:'Meaux',targets:p.targets,zone,events,...(join?{eventsJoin:join}:{})});
   clean(s,`${t.key} proposal`);
  }
  clean(appEventsPhrase(ALL),'events phrase');
 }
 const w=read('../src/ui/v2/onboarding/WatchSetup.tsx');
 assert.doesNotMatch(w,/eventHasSource\(e\.key\)/,'the screen lists only the events shown (eventShown)');
});

test('both kinds of demo: a saved profile with a merger and an opening shows neither',()=>{
 for(const t of TABLE){
  const raw={trade_key:t.key,targets:t.targets.map(x=>x.key).slice(0,3),events:ALL,zone:{departments:['77'],radius_km:30,centre_label:'Meaux'},days:30,total:12,
   counts:Object.fromEntries(ALL.map(k=>[k,3]))};
  for(const v of [demoTargetView(raw),demoTargetView(raw,{shown:[{event:'TRANSFERT'},{event:'REPRISE'},{event:'CREATION'}] as any})]){
   if(!v)continue;
   clean(v.sentence,`${t.key} demo sentence`);
   for(const r of v.rows){clean(r.label,`${t.key} demo row`);assert.ok(r.key!=='FUSION'&&r.key!=='ETABLISSEMENT')}
  }
 }
});

test('records, cards and the recap: every shown event’s lines; a merger has no « pourquoi maintenant »',()=>{
 for(const t of TABLE)for(const k of ALL){
  if(!eventShown(k)){assert.equal(whyNowOf(t.key,k),null,`${t.key} ${k}: no sentence`);continue}
  const l=leadLines({name:'Société X',eventLabel:EVENT_LABEL[k],naf:null,move:null,ageDays:3,tradeKey:t.key,eventKey:k,verifiedAt:null} as any);
  for(const x of leadText(l))clean(x,`${t.key} ${k} line`);
 }
});

test('home page FR/EN, public pages and the dedicated watch: no merger word',()=>{
 for(const t of HOME_TRADES)clean(JSON.stringify(t),`home ${t.key}`,false);
 for(const s of WHY_EN)clean(s,'home EN',false);
 clean(read('../src/ui/v2/home/HomeV2.tsx'),'home page',false);
 for(const p of seoPages)clean(JSON.stringify(p),`page ${p.slug}`,false);
 for(const f of ['../src/components/CompanyCreations.tsx','../src/ui/v2/search/SaleOptions.tsx','../src/i18n/fr.ts','../src/i18n/en.ts'])
  for(const line of read(f).split('\n').filter(l=>!/^\s*\/\//.test(l)))clean(line.replace(/'[a-z.]+(Merge|merge)\w*'/g,''),`${f}: ${line.trim().slice(0,80)}`,false);
 for(const [k,v] of Object.entries(KIND_LABEL))clean(v,`dedicated ${k}`,false);
 for(const [k,v] of Object.entries(KIND_SOURCE))clean(v,`dedicated source ${k}`,false);
});
