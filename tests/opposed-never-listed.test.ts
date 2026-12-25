// Owner request (25 Dec. 2026): « une entreprise opposée n'apparaît plus dans aucune liste, démo, récap, export ou
// livraison. L'opposition est revérifiée à l'affichage et avant chaque envoi. […] il garde son historique, mais elle passe
// à part avec : "Cette entreprise ne souhaite pas être prospectée." et aucun bouton pour la contacter. Un test par écran. »
// Every case below starts from a company whose RECORD is not marked: only the register's latest reading says it refused.
import './helpers/tsx.ts';
import test from 'node:test';
import assert from 'node:assert/strict';
import {readFileSync} from 'node:fs';
import {createElement} from 'react';
import {renderToStaticMarkup} from 'react-dom/server';
import {markedNow,markedWith,isRefused,refusalOf,registerFacts,keepProspectable,withoutRefusedResults,checkBeforeSending,type RegisterFacts} from '../src/server/opposition.ts';
import {handleNextBestActions} from '../src/nba/api.ts';
import {handleNotices} from '../src/notices/api.ts';
import {handleDedicated} from '../src/dedicated/api.ts';
import {handleLeads} from '../src/leads/api.ts';
import {digestProspectable} from '../src/digest/prospectable.ts';
import {runMorningDigest} from '../src/digest/send.ts';
import {demoListNow,demoTodayNow} from '../src/demo-share/prospectable.ts';
import {DemoViewSchema,demoCompanies} from '../src/demo-share/view.ts';
import {listedToRefresh,refreshListed} from '../src/collect/listed.ts';
import {setApart,apartStatuses,prospectsCsv,registryExclusionOf} from '../src/ui/v2/prospects/model.ts';
import {BENCH_CRITERIA,benchProspects} from '../src/ui/v2/prospects/fixture.ts';
import {csv,scoreProspect,type Prospect} from '../src/domain/core.ts';
import {estimateFit} from '../src/domain/fit-estimate.ts';
import {fitDisplay} from '../src/domain/score-display.ts';
import {STATUSES} from '../src/domain/statuses.ts';

const read=(p:string)=>readFileSync(new URL('../'+p,import.meta.url),'utf8');
const SENTENCE='Cette entreprise ne souhaite pas être prospectée.';
const OPP='111111111',OK='222222222',OLD='333333333';
const NOW=new Date('2026-12-25T10:00:00Z');const now=()=>NOW;
const FRESH='2026-12-25T05:00:00Z',STALE='2026-12-20T05:00:00Z';
const PROJECT='11111111-1111-4111-8111-111111111111',P1='22222222-2222-4222-8222-222222222221',P2='22222222-2222-4222-8222-222222222222',A1='33333333-3333-4333-8333-333333333331',A2='33333333-3333-4333-8333-333333333332';
const facts=(o:Record<string,[string|null,string]>):RegisterFacts=>new Map(Object.entries(o).map(([s,[reason,fetched_at]])=>[s,{reason:reason as never,fetched_at}]));
const readFacts=async()=>facts({[OPP]:['OPPOSED',FRESH],[OK]:[null,FRESH]});
const json=(v:unknown,status=200)=>Response.json(v,{status});
// A read-only stand-in for the database: rows per table, filters applied for .in / .eq / .is(null).
function db(tables:Record<string,Record<string,unknown>[]>,rpc:(n:string,a:any)=>unknown=()=>null){
 const calls:[string,unknown][]=[];
 const client={calls,rpc:async(n:string,a:unknown)=>{calls.push([n,a]);const data=await rpc(n,a);return data instanceof Error?{data:null,error:data}:{data,error:null}},
  from:(t:string)=>{let rows=[...(tables[t]??[])];
   const q:any={select:()=>q,order:()=>q,limit:()=>q,gte:()=>q,gt:()=>q,not:(c:string)=>{rows=rows.filter(r=>r[c]!==null&&r[c]!==undefined);return q},
    in:(c:string,v:unknown[])=>{rows=rows.filter(r=>v.includes(r[c]));return q},eq:(c:string,v:unknown)=>{if(rows.some(r=>c in r))rows=rows.filter(r=>r[c]===v);return q},
    is:(c:string,v:unknown)=>{rows=rows.filter(r=>(r[c]??null)===v);return q},range:(a:number,b:number)=>{rows=rows.slice(a,b+1);return q},
    single:async()=>({data:rows[0]??null,error:null}),maybeSingle:async()=>({data:rows[0]??null,error:null}),then:(ok:any,ko:any)=>Promise.resolve({data:rows,error:null}).then(ok,ko)};
   for(const m of ['insert','update','upsert','delete'])q[m]=()=>{throw Error('no write')};
   return q}};
 return client as typeof client&any;
}
const PROSPECTS=[{id:P1,project_id:PROJECT,organization_id:'o',name:'OPPOSEE SAS',city:'Gex',siren:OPP,registry_exclusion:null,registry_excluded_at:null},
 {id:P2,project_id:PROJECT,organization_id:'o',name:'CONTACTABLE SAS',city:'Lyon',siren:OK,registry_exclusion:null,registry_excluded_at:null}];

test('the shared check — the latest reading sets a company apart; a mark is never lifted; an unreadable register keeps the marks',async()=>{
 assert.deepEqual([refusalOf({opposition:true,individual:true,active:true}),refusalOf({opposition:false,individual:true,active:true}),refusalOf({opposition:false,individual:false,active:false}),refusalOf({opposition:false,individual:false,active:true})],['OPPOSED','SOLE_TRADER','CEASED',null]);
 const [a,b]=await markedNow(PROSPECTS,readFacts);
 assert.equal(isRefused(a!),true);assert.equal(a!.registry_exclusion,'OPPOSED');assert.equal((a as any).registry_opposition_at,FRESH);assert.equal(isRefused(b!),false);
 const marked={siren:OK,registry_exclusion:'OPPOSED'};
 assert.equal(isRefused(markedWith([marked],facts({[OK]:[null,FRESH]}))[0]!),true,'the register alone never lifts a mark');
 assert.deepEqual(await markedNow(PROSPECTS,async()=>{throw Error('down')}),PROSPECTS);
 const client=db({company_cache:[{siren:OPP,opposition:true,individual:false,active:true,fetched_at:FRESH}]});
 assert.deepEqual([...await registerFacts(()=>client)([OPP,OK,'not a siren'])],[[OPP,{reason:'OPPOSED',fetched_at:FRESH}]]);
});

test('Prospects — the list: no row, no count; the company is apart, closed, with the sentence',async()=>{
 const {ProspectsV2}=await import('../src/ui/v2/prospects/ProspectsV2.tsx');
 const all=benchProspects(NOW),kept=setApart(all);
 assert.deepEqual(kept.apart.map(p=>p.name),['Le Verger des Halles']);
 const html=renderToStaticMarkup(createElement(ProspectsV2,{locale:'fr',busy:false,visible:all,total:kept.listed.length,apart:kept.apart,criteria:BENCH_CRITERIA,statuses:STATUSES,query:'',onQuery(){},filter:'Tous',onFilter(){},onOpen(){},
  focusId:null,hasProject:true,onAdd(){},onExport(){},activation:null,top:null,notice:'',onDismissNotice(){},paywall:null,listFooter:null,record:null}));
 const list=html.slice(html.indexOf('pos-plist__rows'),html.indexOf('data-testid="prospects-apart"')),apart=html.slice(html.indexOf('data-testid="prospects-apart"'));
 assert.ok(list.includes('Kantina')&&!list.includes('Le Verger des Halles'));
 assert.ok(html.includes(`${kept.listed.length} prospects`)&&!html.includes(`${all.length} prospects`),'the count is the list’s');
 assert.ok(apart.includes('Le Verger des Halles')&&apart.includes(SENTENCE));
 assert.match(html,/<details class="pos-pdetails pos-plist__apart" data-testid="prospects-apart">/,'closed by default');
});

test('Prospects — the record apart: the sentence, the history kept, nothing to contact it with',async()=>{
 const {ProspectsV2}=await import('../src/ui/v2/prospects/ProspectsV2.tsx');
 const all=benchProspects(NOW),pr=all.find(p=>p.id==='verger')!,scored=scoreProspect(BENCH_CRITERIA,pr.evidence,NOW),estimate=estimateFit(BENCH_CRITERIA,pr.evidence,NOW);
 const node=(s:string)=>createElement('p',null,s);
 const render=(prospect:Prospect)=>renderToStaticMarkup(createElement(ProspectsV2,{locale:'fr',busy:false,visible:all,total:5,apart:[pr],criteria:BENCH_CRITERIA,statuses:STATUSES,query:'',onQuery(){},filter:'Tous',onFilter(){},onOpen(){},
  focusId:null,hasProject:true,onAdd(){},onExport(){},activation:null,top:null,notice:'',onDismissNotice(){},paywall:null,listFooter:null,
  record:{prospect,criteria:BENCH_CRITERIA,scored,estimate,fit:fitDisplay(estimate),summary:{criteria:{},linkedEvidenceIds:[],contextEvidenceIds:[]} as never,/* as the app has it: the review blocks that fill it are not on this record */intent:null,back:{label:'Retour',onBack(){}},badge:null,note:null,statuses:STATUSES,
   onStatus(){},onAddEvidence(){},onAnalyze(){},onAddChannel(){},onVerify(){},onReview(){},observations:node('OBSERVATIONS'),signals:node('SIGNAUX'),publicContent:node('CONTENU'),contact:node('FICHE CONTACT'),whyCall:node('TROUVER LE NUMERO'),notices:null,
   outreach:{draft:'Bonjour, mon ancien message.',status:'APPROVED',description:'',angle:null,hint:null,note:null,error:'',ai:null,canSave:true,linkedin:'https://www.linkedin.com/company/x',style:null,onChange(){},onGenerate(){},onSave(){},onApprove(){},onCopy(){}},
   history:[{text:'Statut : Réponse',at:'12/12'}]}}));
 const html=render(pr);
 assert.ok(html.includes(SENTENCE)&&html.includes('data-testid="prospect-record-apart"'));
 for(const kept of ['Le Verger des Halles rouvre après travaux.','Statut : Réponse','Bonjour, mon ancien message.','Le Verger des Halles'])assert.ok(html.includes(kept),kept);
 for(const gone of ['FICHE CONTACT','TROUVER LE NUMERO','04 00 00 00 00','linkedin.com','verger.example','Marquer contacté','Préparer le message','Régénérer','Copier','Ajouter un canal','textarea',pr.website!])assert.ok(!html.includes(gone),gone);
 assert.doesNotMatch(html,/<option value="(À contacter|Contacté)"/,'no new contact as a status');
 assert.deepEqual(apartStatuses(STATUSES,'Contacté').includes('Contacté'),true,'the status it had is kept');
 const usual=render({...pr,registry_exclusion:null,registry_excluded_at:null,registry_opposition_at:null} as Prospect);
 assert.ok(usual.includes('Marquer contacté')&&usual.includes('FICHE CONTACT')&&usual.includes('TROUVER LE NUMERO'),'any other company keeps its tools');
 assert.equal(registryExclusionOf(pr,'fr')!.note,SENTENCE);
});

test('Prospects — the export of the screen and the export of the API leave it out',()=>{
 const all=benchProspects(NOW);const out=prospectsCsv(all,BENCH_CRITERIA,'fr',scoreProspect,csv);
 assert.ok(out.includes('Kantina')&&!out.includes('Le Verger des Halles'));
 const route=read('app/api/v1/[...path]/route.ts');
 assert.match(route,/const listed=\(await markedNow\(rows as any\[\],readRegisterFacts\)\)\.filter\(\(p:any\)=>!isRefused\(p\)\);\n return new Response\(csv\(\[\[[^\]]+\],\.\.\.listed\.map\(/);
 assert.match(route,/await attachEvidenceSources\(db,await markedNow\(all\.rows,readRegisterFacts\)\)/,'the list of the screen is checked each time it is read');
 assert.match(read('app/page.tsx'),/onExport=\{\(\)=>v2\.saveProspectsCsv\(/);
});

test('Aujourd’hui, « À faire » and the recommendation itself — dropped when the screen opens',async()=>{
 const action=(id:string,prospect_id:string)=>({id,project_id:PROJECT,prospect_id,organization_id:'o',recommended_action:'CONTACT',state:'PENDING',opportunity_score:50,computed_at:'2026-12-24T10:00:00Z',signal_age_days:2,scores:{},explanation:{},prospects:{name:prospect_id===P1?'OPPOSEE SAS':'CONTACTABLE SAS'}});
 const client=db({nba_actions:[action(A1,P1),action(A2,P2)],prospects:PROSPECTS},n=>n==='refresh_nba_states'?0:{});
 const get=(path:string[])=>handleNextBestActions(new Request(`https://x/api/v1/${path.join('/')}`),path,undefined,client,json,{enabled:true,now,requireEntitlement:async()=>{},registerFacts:readFacts});
 for(const path of [['projects',PROJECT,'next-best-actions'],['projects',PROJECT,'next-best-actions','today'],['projects',PROJECT,'next-best-actions','home']]){
  const r=await (await get(path))!.json();const rows=Array.isArray(r)?r:r.items;
  assert.deepEqual(rows.map((x:any)=>x.prospect_id),[P2],path.at(-1));
 }
 const one=await get(['next-best-actions',A1]);assert.equal(one!.status,409);assert.ok(!(await one!.text()).includes('OPPOSEE'));
 assert.match(read('src/nba/api.ts'),/select\('id,project_id,name,status,evidence\(\*\)'\)\.eq\('project_id',projectId\)\.is\('registry_excluded_at',null\)/,'none is computed again for it');
 assert.deepEqual((await keepProspectable(client,[{prospect_id:P1},{prospect_id:P2},{prospect_id:'unknown'}],readFacts)).map(x=>x.prospect_id),[P2]);
 assert.match(read('app/api/v1/[...path]/route.ts'),/requireEntitlement:\(\)=>requireActiveEntitlement\(db,user\.id\),registerFacts:readRegisterFacts\}\);if\(nbaResponse\)/);
});

test('notices to confirm, and the results of an earlier search — dropped too',async()=>{
 const url='https://www.bodacc.fr/pages/annonces-commerciales-detail/?q.id=id:A20260001';
 const signal=(id:string,p:string,siren:string)=>({id,prospect_id:p,provider:'bodacc',source_type:'official_registry',source_url:url,excerpt:'x',status:'PENDING_REVIEW',raw_metadata:{siren},published_at:'2026-12-20'});
 const client=db({prospects:PROSPECTS,signals:[signal('s1',P1,OPP),signal('s2',P2,OK)],notice_reviews:[]});
 const r=await (await handleNotices(new Request('https://x'),['projects',PROJECT,'notices-pending'],undefined,client,json,{registerFacts:readFacts}))!.text();
 assert.ok(!r.includes('OPPOSEE'),r);
 const rows=[{id:'1',dedupe_key:`siren:${OPP}`},{id:'2',dedupe_key:`siren:${OK}`},{id:'3',dedupe_key:'domain:x.fr'}];
 const kept=await (await withoutRefusedResults(['discovery-runs','r','results'],Response.json(rows),readFacts)).json();
 assert.deepEqual(kept.map((x:any)=>x.id),['2','3']);
 const other=Response.json(rows);assert.equal(await withoutRefusedResults(['discovery-config'],other,readFacts),other);
});

test('public demo links — both pages, checked again when the link is opened',async()=>{
 const client=db({demo_shares:[{token_hash:'h',project_id:PROJECT,organization_id:'o'}],prospects:PROSPECTS});
 const view=DemoViewSchema.parse({project:{name:'Démo'},prospects:PROSPECTS.map(p=>({name:p.name,city:p.city,signals:[]})),excluded_opposed:1});
 const list=await demoListNow(client,'h',view,readFacts);
 assert.deepEqual(demoCompanies(list).map(c=>c.name),['CONTACTABLE SAS']);assert.equal(list.excluded_opposed,2,'counted, never named');
 const today=await demoTodayNow(client,'h',{rows:[{id:A1,prospect_id:P1},{id:A2,prospect_id:P2}]},readFacts) as any;
 assert.deepEqual(today.rows.map((r:any)=>r.prospect_id),[P2]);
 assert.equal(await demoListNow(client,'h',view,async()=>{throw Error('down')}),view,'the database’s own filter stays in charge');
 const page=read('app/d/[token]/route.ts');
 assert.match(page,/demoTodayView\(await demoTodayNow\(admin,hash,today,facts\)\)/);assert.match(page,/data:await demoListNow\(admin,hash,view\.data,facts\)/);
});

test('before a sending — read less than a day ago, else read now; refused or unanswered is not sent',async()=>{
 const seen:string[][]=[];let store=facts({[OPP]:['OPPOSED',STALE],[OK]:[null,FRESH],[OLD]:[null,STALE]});
 const o={read:async()=>store,now,refresh:async(s:string[])=>{seen.push(s);store=facts({[OPP]:['OPPOSED',STALE],[OK]:[null,FRESH],[OLD]:['OPPOSED',FRESH]})}};
 const c=await checkBeforeSending([OPP,OK,OLD],o);
 assert.deepEqual(seen,[[OLD]],'only what is older than a day is read again');assert.deepEqual([...c.refused].sort(),[OPP,OLD]);assert.equal(c.unknown.size,0);
 const down=await checkBeforeSending([OK,OLD],{read:async()=>facts({[OK]:[null,FRESH],[OLD]:[null,STALE]}),now,refresh:async()=>{throw Error('register down')}});
 assert.deepEqual([[...down.refused],[...down.unknown]],[[],[OLD]]);
});

test('morning recap — the company is not in the e-mail; a check that fails sends nothing and is tried again tomorrow',async()=>{
 const client=db({signals:[{id:'s1',prospect_id:P1},{id:'s2',prospect_id:P2}],prospects:PROSPECTS});
 const check=digestProspectable(client,{read:readFacts,refresh:async()=>{},now});
 const signal=(id:string,name:string)=>({signal_id:id,project_name:'P',prospect_name:name,signal_type:'acquisition',title:'Reprise',excerpt:'x',source_url:'https://www.bodacc.fr/x',published_at:'2026-12-24',created_at:'2026-12-24'});
 const run=async(prospectable:any,signals:unknown[])=>{const sent:string[]=[],marks:unknown[]=[];
  const s=await runMorningDigest({rpc:async(n,a)=>{if(n==='claim_morning_digests')return [{user_id:'u',email:'a@exemple.fr',since:'2026-12-24',claimed_at:'2026-12-25'}];if(n==='morning_digest_signals')return signals;if(n==='mark_morning_digest')marks.push(a);return null},prospectable,
   transport:async()=>({send:async(m:any)=>{sent.push(m.text);return {kind:'SENT'}},close:async()=>{}}) as never,secret:'s'.repeat(40),siteUrl:'https://prospectos.fr',contact:'c@exemple.fr',messageDomain:'exemple.fr',now});
  return {s,sent,marks}};
 const both=[signal('s1','OPPOSEE SAS'),signal('s2','CONTACTABLE SAS')];
 const r=await run(check,both);assert.equal(r.sent.length,1);assert.ok(r.sent[0]!.includes('CONTACTABLE SAS')&&!r.sent[0]!.includes('OPPOSEE SAS'));
 const only=await run(check,[both[0]]);assert.equal(only.sent.length,0);assert.equal(only.s.nothing_new,1);
 const failed=await run(async()=>{throw Error('down')},both);assert.equal(failed.sent.length,0);assert.equal(failed.marks.length,0,'not recorded: offered again');assert.equal(failed.s.failed,1);
 assert.match(read('app/api/cron/morning-digest/route.ts'),/runMorningDigest\(\{rpc,prospectable,/);
});

const C='44444444-4444-4444-8444-444444444444',D='55555555-5555-4555-8555-555555555555';
const item=(siren:string,name:string,n:number)=>({id:`i${n}`,delivery_id:D,contract_id:C,organization_id:'o',position:n,reference:`L1-F00${n}`,siren,name,city:'Lyon',department:'69',source_label:'BODACC',source_url:'https://www.bodacc.fr/x',delivered_on:'2026-12-14',status:'CONTACTE',status_changed_at:null,first_invoice_on:null,known_proof:null,statement_id:null,fact:'A repris un fonds.',why_now:'Maintenant.',hook:'Mon accroche.'});
test('dedicated watch — the space sets it apart with its follow-up; the exports leave it out, the PDF as sent included',async()=>{
 const rows=[item(OPP,'OPPOSEE SAS',1),item(OK,'CONTACTABLE SAS',2)];
 const client=db({memberships:[{organization_id:'o'}],dedicated_items:rows,dedicated_deliveries:[{id:D,contract_id:C,organization_id:'o',number:1,delivered_on:'2026-12-14',header:{},pdf:'\\x255044462d',pdf_file_name:'l.pdf'}]},n=>n==='export_dedicated_items'?{contract:'Veille',rows:rows.map(r=>({...r,delivery_number:1}))}:null);
 const get=(q:string,path=['dedicated'])=>handleDedicated(new Request(`https://x/api/v1/dedicated${q}`),path,client,json,{enabled:true,now,registerFacts:readFacts});
 const space=await (await get(''))!.json();
 assert.deepEqual(space.items.map((i:any)=>[i.name,i.refused??null,i.status]),[['OPPOSEE SAS','OPPOSED','CONTACTE'],['CONTACTABLE SAS',null,'CONTACTE']]);
 const out=await (await get(`/export?contract_id=${C}`,['dedicated','export']))!.text();assert.ok(out.includes('CONTACTABLE SAS')&&!out.includes('OPPOSEE SAS'));
 const pdf=(await get(`/export?contract_id=${C}&delivery_id=${D}&format=pdf`,['dedicated','export']))!;
 assert.equal(client.calls.filter((x:any)=>x[0]==='export_dedicated_items').length,2);assert.match(pdf.headers.get('content-disposition')!,/filename="veille-/,'the generated list, never the document that names it');
 const {DeliveryDocument}=await import('../src/ui/v2/dedicated/DeliveryView.tsx');
 const html=renderToStaticMarkup(createElement(DeliveryDocument,{d:{id:D,contract_id:C,number:1,delivered_on:'2026-12-14',scope:'Rhône'},items:space.items,contract:{id:C,known_client_days:15} as never,today:'2026-12-25',busy:false,open:true,onToggle(){},onOpen:async()=>[],onStatus:async()=>{},onExport(){}}));
 const apart=html.slice(html.indexOf('data-testid="delivery-apart"')),list=html.slice(0,html.indexOf('data-testid="delivery-apart"'));
 assert.ok(!list.includes('OPPOSEE SAS')&&list.includes('CONTACTABLE SAS')&&list.includes('Mon accroche.'));
 assert.ok(apart.includes('OPPOSEE SAS')&&apart.includes(SENTENCE)&&apart.includes('Journal de la fiche'));assert.ok(!apart.includes('Mon accroche.')&&!apart.includes('Maintenant.'));
});

test('dedicated watch — a delivery is checked before it exists: refused names to take out, or « réessayez », and nothing written',async()=>{
 const post=async(sirens:[string,string][],read=readFacts)=>{const client=db({},()=>({number:1}));
  const r=(await handleDedicated(new Request('https://x',{method:'POST',body:JSON.stringify({contract_id:C,scope:'Rhône',lines:sirens.map(([s,n])=>`${s};${n};Lyon;BODACC;https://www.bodacc.fr/x`).join('\n')})}),['dedicated','admin','deliveries'],client,json,{enabled:true,now,registerFacts:read}))!;
  return {status:r.status,body:await r.json(),written:client.calls.filter((c:any)=>c[0]==='create_dedicated_delivery').length}};
 const no=await post([[OPP,'OPPOSEE SAS'],[OK,'CONTACTABLE SAS']]);assert.deepEqual([no.status,no.body.code,no.written],[409,'DELIVERY_REFUSED_COMPANIES',0]);assert.match(no.body.error,/Retirez-la de la liste : OPPOSEE SAS/);
 const later=await post([[OLD,'ANCIENNE SAS']]);assert.deepEqual([later.status,later.body.code,later.written],[503,'DELIVERY_NOT_CHECKED',0]);
 const yes=await post([[OK,'CONTACTABLE SAS']]);assert.deepEqual([yes.status,yes.written],[201,1]);
 assert.match(read('src/leads/api.ts'),/const no=deliveryRefusal\(doc\.items,await deliveryCheck\([^\n]+\n   const \{data,error\}=await db\.rpc\('create_dedicated_delivery'/);
 assert.match(read('src/dedicated/api.ts'),/deliveryCheck\(p\.data\.import\.items\.map\(i=>i\.siren\),deps\)\);if\(no\)return json\(no\.body,no\.status\);\n   const r=await call\('create_dedicated_delivery'/);
});

test('every night — the companies already on a list are read again first, the oldest reading first, once a night',async()=>{
 const client=db({prospects:[{siren:OPP,registry_excluded_at:null},{siren:OK,registry_excluded_at:null},{siren:OLD,registry_excluded_at:null},{siren:'444444444',registry_excluded_at:null},{siren:'555555555',registry_excluded_at:FRESH},{siren:null,registry_excluded_at:null}],dedicated_items:[{siren:'666666666'}],
  company_cache:[{siren:OPP,opposition:true,individual:false,active:true,fetched_at:STALE},{siren:OK,opposition:false,individual:false,active:true,fetched_at:FRESH},{siren:OLD,opposition:false,individual:false,active:true,fetched_at:STALE},{siren:'666666666',opposition:false,individual:false,active:true,fetched_at:'2026-12-23T05:00:00Z'}]});
 assert.deepEqual(await listedToRefresh(client,NOW),['444444444',OLD,'666666666'],'never read, then the oldest; refused and already read tonight left out');
 assert.deepEqual(await listedToRefresh(client,NOW,1),['444444444']);
 const asked:string[]=[];let t=NOW.getTime();
 const r=await refreshListed(client,async()=>0,async url=>{asked.push(url);throw Error('HTTP_503')},{deadline:t+290_000,now:()=>t,sleep:async ms=>{t+=ms}});
 assert.equal(r.listed,3);assert.ok(asked.length>=3);
 const cron=read('app/api/cron/enrich/[slot]/route.ts');assert.ok(cron.indexOf('refreshListed(')<cron.indexOf('await enrichCompanies('),'before the new notices');
});
