// Product measurement in production (owner decision, 5 Dec. 2026): a record opened, the veille opened, a click on
// « Préparer le message », an official BODACC notice opened — anonymous events, independent of the UX A/B, no migration.
// - The browser names a kind and a project; the server takes the organization from that project read with the user's own
//   RLS client. The row holds the organization and the kind ONLY: actor_id NULL (not business activity), no prospect, no
//   user id, no URL, no text (payload = {schema:1}).
// - Written in every environment, production included (unlike the ux.* A/B events).
// - Bounded: one record per prospect and one veille visit per screen visit in the browser; at most DAILY_CAP per account
//   and kind per day on the server. Always 202, a failure never breaks the page.
import test from 'node:test';
import assert from 'node:assert/strict';
import {readFileSync} from 'node:fs';
import {createProductTracker,isBodaccHref,PRODUCT_KINDS,PRODUCT_EVENT_ATTRIBUTE} from '../src/analytics/product-events.ts';
import {recordProductEvent,handleProductEvent,DAILY_CAP} from '../src/server/product-events.ts';

const read=(p:string)=>readFileSync(new URL(p,import.meta.url),'utf8');
const ORG='10000000-0000-4000-8000-000000000001',PROJECT='20000000-0000-4000-8000-000000000002';
const NOW=new Date('2026-12-05T10:00:00Z');

function fakes(o:{project?:boolean;count?:number;countError?:boolean;insertError?:boolean;noAdmin?:boolean;throws?:boolean}={}){
 const inserts:any[]=[],filters:any[]=[],reads:any[]=[];
 const db:any={from:(t:string)=>{assert.equal(t,'projects');const q:any={select:(c:string)=>{reads.push(c);return q},eq:(k:string,v:string)=>{reads.push([k,v]);return q},
  maybeSingle:async()=>({data:o.project===false?null:{organization_id:ORG},error:null})};return q}};
 const q:any={eq:(k:string,v:unknown)=>{filters.push(['eq',k,v]);return q},gte:(k:string,v:unknown)=>{filters.push(['gte',k,v]);return Promise.resolve({count:o.count??0,error:o.countError?{message:'x'}:null})}};
 const admin:any={from:(t:string)=>{if(o.throws)throw Error('boom');assert.equal(t,'events');
  return {select:(_c:string,opts:unknown)=>{filters.push(['select',opts]);return q},insert:async(row:unknown)=>{inserts.push(row);return {error:o.insertError?{message:'x'}:null}}}}};
 return {db,admin:()=>o.noAdmin?null:admin,inserts,filters,reads};
}
const deps=(f:ReturnType<typeof fakes>)=>({admin:f.admin,now:()=>NOW});

// Owner decision (5 Dec. 2026, PR B1 plan, point 6): the contact sheet's four kinds are added; still a closed list.
// Owner decision (5 Dec. 2026, PR B2): « téléphone affiché » — found on the site, found on Google, not found.
// Owner decision (6 Dec. 2026, étape 1): « première liste affichée » — list_viewed.
// Owner decision (2026-12-07): « cible_proposee » (the confirmation screen shown with figures) and « cible_confirmee » (the
// profile saved) — still a kind and an account, nothing else.
test('the fourteen kinds, nothing else',()=>{
 assert.deepEqual([...PRODUCT_KINDS],['prospect_opened','watch_opened','message_prepare_clicked','bodacc_link_opened',
  'contact_sheet_viewed','linkedin_search_opened','letter_copied','letter_printed','phone_found_site','phone_found_google','phone_not_found','list_viewed',
  'cible_proposee','cible_confirmee']);
});

for(const kind of PRODUCT_KINDS)test(`server — ${kind}: one anonymous row, organization from the RLS-read project`,async()=>{
 const f=fakes();
 assert.equal(await recordProductEvent({kind,project_id:PROJECT},f.db,deps(f)),'recorded');
 assert.deepEqual(f.inserts,[{organization_id:ORG,prospect_id:null,actor_id:null,kind:`product.${kind}`,payload:{schema:1}}]);
 assert.deepEqual(f.reads,['organization_id',['id',PROJECT]],'the project is read with the caller\'s own client');
 assert.deepEqual(f.filters.slice(1),[['eq','organization_id',ORG],['eq','kind',`product.${kind}`],['gte','created_at',new Date(NOW.getTime()-86400000).toISOString()]]);
});

test('server — a closed body: unknown kind, extra field (a prospect, a URL, a user), bad project → nothing written',async()=>{
 for(const body of [{kind:'ux.prospect_detail_viewed',project_id:PROJECT},{kind:'prospect_opened',project_id:'x'},{kind:'prospect_opened'},
  {kind:'prospect_opened',project_id:PROJECT,prospect_id:PROJECT},{kind:'bodacc_link_opened',project_id:PROJECT,url:'https://www.bodacc.fr/x'},
  {kind:'prospect_opened',project_id:PROJECT,user_id:PROJECT},null,[],'prospect_opened']){
  const f=fakes();assert.equal(await recordProductEvent(body,f.db,deps(f)),'invalid',JSON.stringify(body));assert.equal(f.inserts.length,0);
 }
});

test('server — a project the user cannot read (RLS) is not found; no writer, a cap reached, a failure → nothing more',async()=>{
 let f=fakes({project:false});assert.equal(await recordProductEvent({kind:'prospect_opened',project_id:PROJECT},f.db,deps(f)),'not_found');assert.equal(f.inserts.length,0);
 f=fakes({noAdmin:true});assert.equal(await recordProductEvent({kind:'prospect_opened',project_id:PROJECT},f.db,deps(f)),'no_writer');
 f=fakes({count:DAILY_CAP});assert.equal(await recordProductEvent({kind:'prospect_opened',project_id:PROJECT},f.db,deps(f)),'capped');assert.equal(f.inserts.length,0);
 f=fakes({count:DAILY_CAP-1});assert.equal(await recordProductEvent({kind:'prospect_opened',project_id:PROJECT},f.db,deps(f)),'recorded');
 f=fakes({countError:true});assert.equal(await recordProductEvent({kind:'prospect_opened',project_id:PROJECT},f.db,deps(f)),'failed');assert.equal(f.inserts.length,0);
 f=fakes({insertError:true});assert.equal(await recordProductEvent({kind:'prospect_opened',project_id:PROJECT},f.db,deps(f)),'failed');
 f=fakes({throws:true});assert.equal(await recordProductEvent({kind:'prospect_opened',project_id:PROJECT},f.db,deps(f)),'failed');
});

test('server — the log line holds the kind and the outcome only',async()=>{
 const lines:any[]=[];const f=fakes();
 await handleProductEvent({kind:'watch_opened',project_id:PROJECT},f.db,{...deps(f),log:l=>lines.push(l)});
 await handleProductEvent({kind:'nope',project_id:PROJECT},f.db,{...deps(f),log:l=>lines.push(l)});
 assert.deepEqual(lines,[{component:'product-events',kind:'watch_opened',outcome:'recorded'},{component:'product-events',kind:null,outcome:'invalid'}]);
});

test('BODACC — https on bodacc.fr / www.bodacc.fr only',()=>{
 for(const h of ['https://www.bodacc.fr/pages/annonces-commerciales-detail/?q.id=id:A20260001','https://bodacc.fr/x'])assert.ok(isBodaccHref(h),h);
 for(const h of ['http://www.bodacc.fr/x','https://www.bodacc.fr.evil.com/x','https://evilbodacc.fr/x','https://annuaire-entreprises.data.gouv.fr/','/relative','javascript:alert(1)','',null,undefined])assert.ok(!isBodaccHref(h),String(h));
});

test('browser — a record counts once per prospect, the veille once per visit, the clicks each time; the prospect id is never sent',()=>{
 const sent:any[]=[];const t=createProductTracker((k,p)=>sent.push([k,p]));
 assert.equal(t.recordOpened(PROJECT,'a'),true);assert.equal(t.recordOpened(PROJECT,'a'),false);assert.equal(t.recordOpened(PROJECT,'b'),true);assert.equal(t.recordOpened('', 'c'),false);
 assert.equal(t.view(PROJECT,'prospects'),false);assert.equal(t.view(PROJECT,'dedicated'),true);assert.equal(t.view(PROJECT,'dedicated'),false);
 t.view(PROJECT,'today');assert.equal(t.view(PROJECT,'dedicated'),true);
 assert.equal(t.prepareClicked(PROJECT),true);assert.equal(t.prepareClicked(PROJECT),true);
 assert.equal(t.linkClicked(PROJECT,'https://www.bodacc.fr/x'),true);assert.equal(t.linkClicked(PROJECT,'https://example.com'),false);
 assert.deepEqual(sent,[['prospect_opened',PROJECT],['prospect_opened',PROJECT],['watch_opened',PROJECT],['watch_opened',PROJECT],
  ['message_prepare_clicked',PROJECT],['message_prepare_clicked',PROJECT],['bodacc_link_opened',PROJECT]]);
 assert.ok(sent.every(s=>s.length===2&&s[1]===PROJECT),'only a kind and the project');
});

test('browser — the list counts once per project and session, only on the prospects screen and only when it shows a record',()=>{
 const sent:any[]=[];const t=createProductTracker((k,p)=>sent.push([k,p]));
 assert.equal(t.listShown(PROJECT,'prospects',0),false,'an empty list is not a list shown');
 assert.equal(t.listShown(PROJECT,'today',3),false,'another screen');
 assert.equal(t.listShown('','prospects',3),false);
 assert.equal(t.listShown(PROJECT,'prospects',3),true);assert.equal(t.listShown(PROJECT,'prospects',4),false,'once per project and session');
 assert.equal(t.listShown('00000000-0000-4000-8000-000000000002','prospects',1),true,'another project');
 assert.deepEqual(sent.map(s=>s[0]),['list_viewed','list_viewed']);
 assert.ok(sent.every(s=>s.length===2),'a kind and the project, never the size or a record');
});

test('wiring — the route always answers 202, outside the A/B, without an entitlement check; v2 shell only',()=>{
 const route=read('../app/api/v1/[...path]/route.ts');
 const block=route.slice(route.indexOf("if(resource==='product-events'"),route.indexOf("if(resource==='ux-events'"));
 assert.match(block,/await handleProductEvent\(body,db,\{admin:uxAdmin,now:\(\)=>new Date\(\),log:/);
 assert.match(block,/return json\(\{accepted:true\},202\);/);
 assert.doesNotMatch(block,/uxAbEnabled|parseUxHeader|\bux\b&&|requireActiveEntitlement/,'production included, never gated by the experiment or the plan');
 const page=read('../app/page.tsx');const at=page.indexOf(' if(v2){');
 assert.doesNotMatch(page.slice(0,at),/ProductTracker|product-events/,'the legacy screens are unchanged');
 // Owner decision (6 Dec. 2026, étape 1): the tracker also receives the size of the list shown (a number, never the records).
 assert.match(page.slice(at),/const productTracker=mode==='live'&&token&&projectId&&<v2\.ProductTracker api=\{api\} projectId=\{projectId\} view=\{view\} recordId=\{current&&v2Record===current\.id\?current\.id:null\} listSize=\{prospects\.length\}\/>;/);
 assert.match(page.slice(at),/<\/Shell>\{overlays\}\{productTracker\}(\{trialEnded\})?<\/>\}/);
 // Owner request (27 Dec. 2026: the homepage at 95 at least on a phone): the screens are in screens.tsx, loaded with the shell's first drawing.
 assert.match(read('../src/ui/v2/shell/screens.tsx'),/export \{ProductTracker\} from '\.\/ProductTracker\.tsx';/);
 assert.equal(PRODUCT_EVENT_ATTRIBUTE,'data-product-event');
 assert.match(read('../src/ui/v2/prospects/ProspectsV2.tsx'),/onClick=\{o\.onGenerate\} data-product-event=\{drafted\?undefined:'message_prepare_clicked'\}>\{drafted\?t\.regenerate:t\.prepare\}/,'« Préparer le message » only, not « Régénérer »');
 const tracker=read('../src/ui/v2/shell/ProductTracker.tsx');
 assert.match(tracker,/apiRef\.current\('product-events','POST',\{kind,project_id:project\}\)/,'the body: a kind and the project, nothing else');
 assert.match(tracker,/\.catch\(\(\)=>\{\}\)/,'fire and forget');
});
