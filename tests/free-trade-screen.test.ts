// « Votre cible » (owner decisions of 23 Dec. 2026): the free field, the close proposals, the trade that is not in the list, and
// the simplified confirmation — src/ui/v2/onboarding/WatchSetup.tsx and the answers of src/onboarding/api.ts it relies on.
import test from 'node:test';
import {strict as assert} from 'node:assert';
import {readFileSync} from 'node:fs';
import {handleOnboarding,type OnboardingDeps} from '../src/onboarding/api.ts';
import {TABLE,OTHER_TRADE,tradeByKey,tradeOrOther} from '../src/onboarding/target-table.ts';
import {previewNaf} from '../src/onboarding/preview-naf.ts';
import {whyNowOf,leadLines} from '../src/transfer-origin/lead.ts';
import {eventShown} from '../src/onboarding/event-sources.ts';

const w=readFileSync(new URL('../src/ui/v2/onboarding/WatchSetup.tsx',import.meta.url),'utf8');
const json=(v:unknown,status=200)=>new Response(JSON.stringify(v),{status});
const deps:OnboardingDeps={readPages:async()=>[],fetch:(async()=>json({results:[]})) as unknown as typeof fetch,communes:async()=>[]};
const call=async(method:string,path:string,body?:unknown,db:unknown={})=>{const r=await handleOnboarding(new Request(`https://x/api/v1/${path}`,{method,...(body?{body:JSON.stringify(body)}:{})}),path.split('/'),db as never,json,deps);return {status:r!.status,body:await r!.json() as any}};
const ID='00000000-0000-4000-8000-000000000001';

test('close: asked, never announced — three proposals at most and « Aucun des trois »',()=>{
 assert.match(w,/const NONE_OF=\['','Non, autre chose','Aucun des deux','Aucun des trois'\];/);
 assert.match(w,/if\(ps\.length===1&&\(a\.reading\?\.kind!=='CLOSE'\|\|src==='PHRASE'\)\)choose\(ps\[0\]!\);else\{setPick\(null\);if\(!ps\.length\)setFallback\(1\)\}/);
 assert.match(w,/<button onClick=\{ask\}>\{NONE_OF\[answer\.proposals\.length\]/);
 // The words of the site are shown as text, never as HTML.
 assert.equal(w.match(/« \{answer\.reading\.passage\} »/g)!.length,2);assert.doesNotMatch(w,/dangerouslySetInnerHTML/);
});
test('« Que vendez-vous ? »: two fields, the list one click away; an unreadable site asks the same question',()=>{
 for(const x of ['Que vendez-vous ?','Ce que vous vendez<input','Vos clients <small>(facultatif)</small>','Choisir dans la liste des métiers','Nous n’avons pas pu lire votre site.'])assert.ok(w.includes(x),x);
 assert.match(w,/sort\(\(x,y\)=>x\.label\.localeCompare\(y\.label,'fr'\)\)/,'the list is alphabetical');
});
test('a trade that is not in the list: its customers, its events, its zone — and no reason to call',async()=>{
 const r=await call('POST','onboarding/phrase',{text:'paysagiste dans le Rhône',clients:'restaurants et commerces'});
 assert.equal(r.body.outcome,'NOT_UNDERSTOOD');assert.deepEqual(r.body.proposals,[]);
 const o=r.body.other;assert.equal(o.trade_key,'autre');assert.deepEqual(o.zone.departments,['69']);
 assert.deepEqual(o.targets.filter((t:any)=>t.by_default).map((t:any)=>t.key),['commerces','restauration']);
 assert.ok(o.events.every((e:any)=>e.why===''&&eventShown(e.key)));assert.doesNotMatch(o.sentence,/Vous êtes/);
 for(const e of OTHER_TRADE.events){assert.equal(whyNowOf('autre',e.key),null);
  assert.equal(leadLines({name:'A',eventLabel:'Création',naf:null,move:null,ageDays:1,tradeKey:'autre',eventKey:e.key,verifiedAt:null}).whyNow,null)}
 // Never one of the trades: not listed, not found by the readers of the trades (nor sold), but saved and counted.
 assert.equal(tradeByKey('autre'),null);assert.equal(tradeOrOther('autre'),OTHER_TRADE);assert.ok(!TABLE.some(t=>t.key==='autre'));
 const l=await call('GET','onboarding/trades');assert.equal(l.body.trades.length,TABLE.length);assert.equal(l.body.other.trade_key,'autre');
 assert.deepEqual(previewNaf(OTHER_TRADE,['toutes'],'all'),[],'every company');assert.ok(previewNaf(OTHER_TRADE,['btp'],'all').every(n=>/^4[123]/.test(n)));
});
test('a trade that is not in the list is saved like any other',async()=>{
 const rows:any[]=[];const db={from:(t:string)=>{const q:any={select:()=>q,eq:()=>q,maybeSingle:async()=>({data:t==='projects'?{id:ID,organization_id:'o'}:null,error:null}),
  upsert:async(r:any)=>{rows.push(r);return {error:null}},insert:async()=>({error:null}),update:()=>({eq:async()=>({error:null})})};return q}};
 const r=await call('PUT',`projects/${ID}/watch-profile`,{source:'PHRASE',client_siren:null,trade_key:'autre',targets:['btp'],departments:['69'],communes:[],postal_codes:[],events:['TRANSFERT','CREATION'],radius_km:0,centre_label:null},db);
 assert.equal(r.status,200);assert.equal(rows[0].trade_key,'autre');assert.deepEqual(rows[0].targets,[{key:'btp',naf:['41','42','43']}]);assert.deepEqual(rows[0].events,['TRANSFERT','CREATION']);
 const bad=await call('PUT',`projects/${ID}/watch-profile`,{source:'PHRASE',client_siren:null,trade_key:'inconnu',targets:['btp'],departments:['69'],communes:[],postal_codes:[],events:['CREATION'],radius_km:0,centre_label:null},db);
 assert.equal(bad.status,422);
});
test('the company found on the site is kept when the trade is then typed: its number and its zone',()=>{
 assert.match(w,/if\(a\.client\)setFound\(\{client:a\.client,zone:a\.zone\?\?null\}\)/);
 assert.match(w,/const p=!known\(q\.zone\)&&known\(found\?\.zone\)\?\{\.\.\.q,zone:found!\.zone!,sentence:undefined\}:q;/);
 assert.match(w,/client_siren:found\?\.client\.siren\?\?savedSiren/);
});
test('the confirmation: one total, the split folded, one main action',()=>{
 assert.equal(w.match(/data-testid="cible-total"/g)!.length,1);assert.match(w,/à contacter <span className="nb">ce mois-ci<\/span><\/p>/);
 assert.match(w,/<details data-testid="cible-detail"><summary>Voir le détail<\/summary>/);assert.doesNotMatch(w,/<details[^>]* open/);
 const card=w.slice(w.indexOf('{pick&&<div className="card">'));assert.equal(card.match(/className="primary"/g)!.length,1);
});
// Second review (26 Dec. 2026): two ways out that must not be dead ends.
test('none of the candidates keeps the trade read on the site; too many sites opens the field the message speaks of',()=>{
 const w=readFileSync(new URL('../src/ui/v2/onboarding/WatchSetup.tsx',import.meta.url),'utf8');
 assert.match(w,/if\(answer\.none\?\.proposals\?\.length\)receive\(answer\.none,'SITE'\);else\{setAnswer\(null\);setFallback\(1\)\}/);
 assert.match(w,/code==='SITE_LIMIT'\)setFallback\(1\)/);
});
