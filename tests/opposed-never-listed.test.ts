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
const NONE='66666666-6666-4666-8666-666666666666';// a record without a SIREN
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
 assert.deepEqual(kept.apart.map(p=>p.name),['Primeur Fictif']);
 const html=renderToStaticMarkup(createElement(ProspectsV2,{locale:'fr',busy:false,visible:all,total:kept.listed.length,apart:kept.apart,criteria:BENCH_CRITERIA,statuses:STATUSES,query:'',onQuery(){},filter:'Tous',onFilter(){},onOpen(){},
  focusId:null,hasProject:true,onAdd(){},onExport(){},activation:null,top:null,notice:'',onDismissNotice(){},paywall:null,listFooter:null,record:null}));
 const list=html.slice(html.indexOf('pos-plist__rows'),html.indexOf('data-testid="prospects-apart"')),apart=html.slice(html.indexOf('data-testid="prospects-apart"'));
 assert.ok(list.includes('Cantine Exemple')&&!list.includes('Primeur Fictif'));
 assert.ok(html.includes(`${kept.listed.length} prospects`)&&!html.includes(`${all.length} prospects`),'the count is the list’s');
 assert.ok(apart.includes('Primeur Fictif')&&apart.includes(SENTENCE));
 assert.match(html,/<details class="pos-pdetails pos-plist__apart" data-testid="prospects-apart">/,'closed by default');
});

test('Prospects — the record apart: the sentence, the history kept, nothing to contact it with',async()=>{
 const {ProspectsV2}=await import('../src/ui/v2/prospects/ProspectsV2.tsx');
 const all=benchProspects(NOW),pr=all.find(p=>p.id==='primeur')!,scored=scoreProspect(BENCH_CRITERIA,pr.evidence,NOW),estimate=estimateFit(BENCH_CRITERIA,pr.evidence,NOW);
 const node=(s:string)=>createElement('p',null,s);
 const render=(prospect:Prospect)=>renderToStaticMarkup(createElement(ProspectsV2,{locale:'fr',busy:false,visible:all,total:5,apart:[pr],criteria:BENCH_CRITERIA,statuses:STATUSES,query:'',onQuery(){},filter:'Tous',onFilter(){},onOpen(){},
  focusId:null,hasProject:true,onAdd(){},onExport(){},activation:null,top:null,notice:'',onDismissNotice(){},paywall:null,listFooter:null,
  record:{prospect,criteria:BENCH_CRITERIA,scored,estimate,fit:fitDisplay(estimate),summary:{criteria:{},linkedEvidenceIds:[],contextEvidenceIds:[]} as never,/* as the app has it: the review blocks that fill it are not on this record */intent:null,back:{label:'Retour',onBack(){}},badge:null,note:null,statuses:STATUSES,
   onStatus(){},onAddEvidence(){},onAnalyze(){},onAddChannel(){},onVerify(){},onReview(){},observations:node('OBSERVATIONS'),signals:node('SIGNAUX'),publicContent:node('CONTENU'),contact:node('FICHE CONTACT'),whyCall:node('TROUVER LE NUMERO'),notices:null,
   outreach:{draft:'Bonjour, mon ancien message.',status:'APPROVED',description:'',angle:null,hint:null,note:null,error:'',ai:null,canSave:true,linkedin:'https://www.linkedin.com/company/x',style:null,onChange(){},onGenerate(){},onSave(){},onApprove(){},onCopy(){}},
   history:[{text:'Statut : Réponse',at:'12/12'}]}}));
 const html=render(pr);
 assert.ok(html.includes(SENTENCE)&&html.includes('data-testid="prospect-record-apart"'));
 for(const kept of ['Primeur Fictif rouvre après travaux.','Statut : Réponse','Bonjour, mon ancien message.','Primeur Fictif'])assert.ok(html.includes(kept),kept);
 for(const gone of ['FICHE CONTACT','TROUVER LE NUMERO','04 00 00 00 00','linkedin.com','primeur.example','Je l’ai contactée','Préparer le message','Régénérer','Copier','Ajouter un canal','textarea',pr.website!])assert.ok(!html.includes(gone),gone);
 assert.doesNotMatch(html,/<option value="(À contacter|Contacté)"/,'no new contact as a status');
 assert.deepEqual(apartStatuses(STATUSES,'Contacté').includes('Contacté'),true,'the status it had is kept');
 const usual=render({...pr,registry_exclusion:null,registry_excluded_at:null,registry_opposition_at:null} as Prospect);
 // Owner request (27 Dec. 2026): two buttons, « Je l'ai contactée » and « Pas pour moi ».
 assert.ok(usual.includes('Je l’ai contactée')&&usual.includes('FICHE CONTACT')&&usual.includes('TROUVER LE NUMERO'),'any other company keeps its tools');
 assert.equal(registryExclusionOf(pr,'fr')!.note,SENTENCE);
});

test('Prospects — the export of the screen and the export of the API leave it out',()=>{
 const all=benchProspects(NOW);const out=prospectsCsv(all,BENCH_CRITERIA,'fr',scoreProspect,csv);
 assert.ok(out.includes('Cantine Exemple')&&!out.includes('Primeur Fictif'));
 const route=read('app/api/v1/[...path]/route.ts');
 assert.match(route,/const listed=\(await shownNow\(rows as any\[\],readRegisterFacts\)\)\.filter\(\(p:any\)=>!isRefused\(p\)\);\n return new Response\(csv\(\[\[[^\]]+\],\.\.\.listed\.map\(/);
 assert.match(route,/await attachEvidenceSources\(db,await shownNow\(all\.rows,readRegisterFacts\)\)/,'the list of the screen is checked each time it is read');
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
 // Owner decision (28 Dec. 2026): the daily list also opens for a paid watch (src/server/watch-access.ts).
 assert.match(read('app/api/v1/[...path]/route.ts'),/requireEntitlement:async\(\)=>\{if\(!byWatch\)await requireActiveEntitlement\(db,user\.id\)\},registerFacts:readRegisterFacts\}\);if\(nbaResponse\)/);
});

test('notices to confirm, and the results of an earlier search — dropped too',async()=>{
 const url='https://www.bodacc.fr/pages/annonces-commerciales-detail/?q.id=id:A20260001';
 const signal=(id:string,p:string,siren:string)=>({id,prospect_id:p,provider:'bodacc',source_type:'legal_announcement',source_url:url,excerpt:'x',status:'PENDING_REVIEW',raw_metadata:{siren},published_at:'2026-12-20'});
 const client=db({prospects:PROSPECTS,signals:[signal('s1',P1,OPP),signal('s2',P2,OK)],notice_reviews:[]});
 const r=await (await handleNotices(new Request('https://x'),['projects',PROJECT,'notices-pending'],undefined,client,json,{registerFacts:readFacts}))!.text();
 assert.ok(r.includes('CONTACTABLE SAS')&&!r.includes('OPPOSEE'),r);
 const rows=[{id:'1',dedupe_key:`siren:${OPP}`},{id:'2',dedupe_key:`siren:${OK}`},{id:'3',dedupe_key:'domain:x.fr'}];
 const kept=await (await withoutRefusedResults(['discovery-runs','r','results'],Response.json(rows),readFacts)).json();
 assert.deepEqual(kept.map((x:any)=>x.id),['2','3']);
 // A teammate's search served again answers the same way (POST projects/:id/discovery): filtered too, the rest untouched.
 const again=await (await withoutRefusedResults(['projects',PROJECT,'discovery'],Response.json({run:{id:'r'},results:rows},{status:201}),readFacts)).json();
 assert.deepEqual([again.run,again.results.map((x:any)=>x.id)],[{id:'r'},['2','3']]);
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
 const c=await checkBeforeSending([OPP,OK,OLD],o);assert.deepEqual([c.silent.size,c.down],[0,false]);
 assert.deepEqual(seen,[[OLD]],'only what is older than a day is read again');assert.deepEqual([...c.refused].sort(),[OPP,OLD]);assert.equal(c.unknown.size,0);
 const down=await checkBeforeSending([OK,OLD],{read:async()=>facts({[OK]:[null,FRESH],[OLD]:[null,STALE]}),now,refresh:async()=>{throw Error('register down')}});
 assert.deepEqual([[...down.refused],[...down.unknown],[...down.silent],down.down],[[],[OLD],[OLD],true]);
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
 const post=async(sirens:[string,string][],read=readFacts,refresh?:any)=>{const client=db({},()=>({number:1}));
  const r=(await handleDedicated(new Request('https://x',{method:'POST',body:JSON.stringify({contract_id:C,scope:'Rhône',lines:sirens.map(([s,n])=>`${s};${n};Lyon;BODACC;https://www.bodacc.fr/x`).join('\n')})}),['dedicated','admin','deliveries'],client,json,{enabled:true,now,registerFacts:read,...(refresh?{refresh}:{})}))!;
  return {status:r.status,body:await r.json(),written:client.calls.filter((c:any)=>c[0]==='create_dedicated_delivery').length}};
 const no=await post([[OPP,'OPPOSEE SAS'],[OK,'CONTACTABLE SAS']]);assert.deepEqual([no.status,no.body.code,no.written],[409,'DELIVERY_REFUSED_COMPANIES',0]);assert.match(no.body.error,/Retirez-la de la liste : OPPOSEE SAS/);
 const later=await post([[OLD,'ANCIENNE SAS']],readFacts,async s=>({silent:s,down:true}));assert.deepEqual([later.status,later.body.code,later.written],[503,'DELIVERY_NOT_CHECKED',0]);assert.match(later.body.error,/Réessayez dans un instant : ANCIENNE SAS/);
 // The register answered and does not know it: trying again would change nothing, the line is named.
 const lost=await post([[OLD,'ANCIENNE SAS'],[OK,'CONTACTABLE SAS']],readFacts,async()=>({silent:[],down:false}));assert.deepEqual([lost.status,lost.body.code,lost.written],[409,'DELIVERY_NOT_FOUND',0]);assert.match(lost.body.error,/introuvable au registre\. Vérifiez son numéro SIREN, ou retirez-la de la liste : ANCIENNE SAS/);assert.ok(!lost.body.error.includes('CONTACTABLE'));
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

// ── Owner request (26 Dec. 2026) ─────────────────────────────────────────────────────────────────────────────────
// « à l'ouverture d'un écran, on lit l'opposition déjà connue en base, sans appeler le registre à chaque fois ;
//   si le registre est en panne, le client garde ses listes à l'écran, et seuls les envois attendent ;
//   les fiches sans SIREN disparaissent des démos, et portent « Entreprise à identifier » ailleurs, sans bouton de contact. »
const UNKNOWN={id:NONE,project_id:PROJECT,organization_id:'o',name:'SANS SIREN SARL',city:'Lyon',siren:null,registry_exclusion:null,registry_excluded_at:null};
const CACHE=[{siren:OPP,opposition:true,individual:false,active:true,fetched_at:STALE},{siren:OK,opposition:false,individual:false,active:true,fetched_at:STALE}];
// Every screen of the app and both demo pages, on a register reading five days old (so nothing here is « fresh »).
async function openEveryScreen(){
 const action=(id:string,prospect_id:string,name:string)=>({id,project_id:PROJECT,prospect_id,organization_id:'o',recommended_action:'CONTACT',state:'PENDING',opportunity_score:50,computed_at:'2026-12-24T10:00:00Z',signal_age_days:2,scores:{},explanation:{},prospects:{name}});
 const url='https://www.bodacc.fr/pages/annonces-commerciales-detail/?q.id=id:A20260001';
 const signal=(id:string,p:string,siren:string)=>({id,prospect_id:p,provider:'bodacc',source_type:'legal_announcement',source_url:url,excerpt:'x',status:'PENDING_REVIEW',raw_metadata:{siren},published_at:'2026-12-20'});
 const all=[...PROSPECTS,UNKNOWN];
 const client=db({company_cache:CACHE,prospects:all,nba_actions:[action(A1,P1,'OPPOSEE SAS'),action(A2,P2,'CONTACTABLE SAS')],signals:[signal('s1',P1,OPP),signal('s2',P2,OK)],notice_reviews:[],
  demo_shares:[{token_hash:'h',project_id:PROJECT,organization_id:'o'}],memberships:[{organization_id:'o'}],dedicated_items:[item(OPP,'OPPOSEE SAS',1),item(OK,'CONTACTABLE SAS',2)],dedicated_deliveries:[]},n=>n==='refresh_nba_states'?0:{});
 const known=registerFacts(()=>client);
 const nba=async(last:string[])=>JSON.stringify(await (await handleNextBestActions(new Request('https://x'),['projects',PROJECT,'next-best-actions',...last],undefined,client,json,{enabled:true,now,requireEntitlement:async()=>{},registerFacts:known}))!.json());
 const view=DemoViewSchema.parse({project:{name:'Démo'},prospects:all.map(p=>({name:p.name,city:p.city,signals:[]})),excluded_opposed:0});
 return {client,screens:{
  prospects:JSON.stringify(setApart(await markedNow(all,known) as never).listed),
  aujourdhui:await nba(['today']),aFaire:await nba([]),accueil:await nba(['home']),
  annonces:await (await handleNotices(new Request('https://x'),['projects',PROJECT,'notices-pending'],undefined,client,json,{registerFacts:known}))!.text(),
  recherche:await (await withoutRefusedResults(['discovery-runs','r','results'],Response.json([{dedupe_key:`siren:${OPP}`,name:'OPPOSEE SAS'},{dedupe_key:`siren:${OK}`,name:'CONTACTABLE SAS'}]),known)).text(),
  veille:JSON.stringify((await (await handleDedicated(new Request('https://x/api/v1/dedicated'),['dedicated'],client,json,{enabled:true,now,registerFacts:known}))!.json()).items.filter((i:any)=>!i.refused)),
  demoListe:JSON.stringify(demoCompanies(await demoListNow(client,'h',view,known))),
  demoAujourdhui:JSON.stringify(((await demoTodayNow(client,'h',{rows:[{name:'OPPOSEE SAS',prospect_id:P1},{name:'CONTACTABLE SAS',prospect_id:P2},{name:'SANS SIREN SARL',prospect_id:NONE}]},known)) as any).rows)}};
}
test('26 Dec., 1 — opening any screen reads what the database already knows and never calls the register',async()=>{
 const real=globalThis.fetch;const asked:string[]=[];
 globalThis.fetch=(async(u:unknown)=>{asked.push(String(u));throw Error('no network when a screen opens')}) as never;
 try{
  const {client,screens}=await openEveryScreen();
  for(const [name,body] of Object.entries(screens)){assert.ok(body.includes('CONTACTABLE SAS'),`${name}: the list is there`);assert.ok(!body.includes('OPPOSEE SAS'),`${name}: the refusal known in the database is applied`)}
  assert.deepEqual(asked,[]);assert.ok(!client.calls.some((c:any)=>c[0]==='take_register_read'||c[0]==='upsert_company_cache'),'not one read asked for');
 }finally{globalThis.fetch=real}
 // Reading a watch space with the live reader within reach: never called.
 const {client}=await openEveryScreen();let live0=0;const spy=async()=>{live0++;return {silent:[],down:false}};
 for(const path of [['dedicated'],['dedicated','export']])await handleDedicated(new Request(`https://x/api/v1/${path.join('/')}?contract_id=${C}`),path,client,json,{enabled:true,now,registerFacts:registerFacts(()=>client),refresh:spy});
 assert.equal(live0,0);
 // Where the live reader is given: only to what is sent or written — never to a screen, a demo page or an export. The router
 // reads what the database knows (registerFacts), and hands the live reader to the two modules that write deliveries.
 const router=read('app/api/v1/[...path]/route.ts');
 assert.match(router,/\nconst readRegisterFacts=registerFacts\(createAdminClient\);\n/);assert.equal(router.split('refreshNow(').length-1,1);
 assert.deepEqual(router.split('\n').filter(l=>/\brefreshRegister\b/.test(l)).map(l=>l.trim().slice(0,44)),['const refreshRegister=refreshNow(createAdmin','notifyAccepted:notifyAcceptance,registerFact','const leadsResponse=await handleLeads(reques']);
 const live=['app/d/[token]/route.ts','src/nba/api.ts','src/notices/api.ts','src/demo-share/prospectable.ts','src/ui/v2/prospects/model.ts'];
 for(const f of live)assert.doesNotMatch(read(f),/refreshNow|refreshRegister|fetchRegisterJson/,f);
 for(const f of ['src/leads/api.ts','src/dedicated/api.ts']){const src=read(f);assert.equal(src.split('deliveryCheck(').length-1,src.split('create_dedicated_delivery').length-1,`${f}: only before a delivery is written`)}
});
test('26 Dec., 2 — register down: every list stays on screen, the recap and the delivery wait, nothing is lost',async()=>{
 const {refreshNow}=await import('../src/collect/refresh.ts');
 const urls:string[]=[];let asked=0;const down=async(u:unknown)=>{asked++;urls.push(String(u));throw Error('HTTP_503')};
 const real=globalThis.fetch;globalThis.fetch=down as never;
 try{
  const {client,screens}=await openEveryScreen();
  for(const [name,body] of Object.entries(screens))assert.ok(body.includes('CONTACTABLE SAS'),`${name}: still there`);
  assert.equal(asked,0);
  const sent:string[]=[],marks:unknown[]=[];
  const mail=db({signals:[{id:'s2',prospect_id:P2,created_at:'2026-12-20T05:00:00Z'}],prospects:PROSPECTS,company_cache:CACHE},n=>n==='take_register_read'?0:null);
  const recap=(fetcher:any)=>runMorningDigest({rpc:async(n,a)=>{if(n==='claim_morning_digests')return [{user_id:'u',email:'a@exemple.fr',since:'2026-12-24',claimed_at:'2026-12-25'}];
    if(n==='morning_digest_signals')return [{signal_id:'s2',project_name:'P',prospect_name:'CONTACTABLE SAS',signal_type:'acquisition',title:'Reprise',excerpt:'x',source_url:'https://www.bodacc.fr/x',published_at:'2026-12-24'}];if(n==='mark_morning_digest')marks.push(a);return null},
   prospectable:digestProspectable(mail,{read:registerFacts(()=>mail),refresh:refreshNow(()=>mail,()=>Date.now()+20_000,fetcher),now}),
   transport:async()=>({send:async(m:any)=>{sent.push(m.text);return {kind:'SENT'}},close:async()=>{}}) as never,secret:'s'.repeat(40),siteUrl:'https://prospectos.fr',contact:'c@exemple.fr',messageDomain:'exemple.fr',now});
  const s=await recap(down);
  assert.equal(asked,3,'asked twice, then the known company');assert.match(urls[2]!,/q=356000000/);assert.deepEqual([sent.length,marks.length,s.failed],[0,0,1],'no e-mail, nothing recorded: offered again tomorrow');
  const post=(await handleDedicated(new Request('https://x',{method:'POST',body:JSON.stringify({contract_id:C,scope:'Rhône',lines:`${OK};CONTACTABLE SAS;Lyon;BODACC;https://www.bodacc.fr/x`})}),['dedicated','admin','deliveries'],client,json,
   {enabled:true,now,registerFacts:registerFacts(()=>client),refresh:refreshNow(()=>client,()=>Date.now()+20_000,down as never)}))!;
  assert.equal(asked,6,'the delivery really asked the register');assert.equal(post.status,503);assert.equal((await post.json()).code,'DELIVERY_NOT_CHECKED');assert.ok(!client.calls.some((c:any)=>c[0]==='create_dedicated_delivery'));
 }finally{globalThis.fetch=real}
 // One company it fails on alone while the register works: its e-mail waits one morning, then leaves without it.
 const only=(fetcher:any,created_at:string)=>{const base=db({signals:[{id:'s2',prospect_id:P2,created_at}],prospects:PROSPECTS,company_cache:CACHE},n=>n==='take_register_read'?0:null);
  return digestProspectable(base,{read:registerFacts(()=>base),refresh:refreshNow(()=>base,()=>Date.now()+20_000,fetcher),now})([{signal_id:'s2',prospect_name:'CONTACTABLE SAS'} as never])};
 const alone=async(u:unknown)=>{if(String(u).includes(OK))throw Error('HTTP_500');return {results:[]}};
 await assert.rejects(only(alone,new Date(NOW.getTime()-3600_000).toISOString()),/REGISTER_NOT_ANSWERING/);
 assert.deepEqual(await only(alone,new Date(NOW.getTime()-25*3600_000).toISOString()),[]);
 await assert.rejects(only(async()=>{throw Error('HTTP_500')},new Date(NOW.getTime()-25*3600_000).toISOString()),/REGISTER_NOT_ANSWERING/,'register down: waits as long as it lasts');
 // Partly down: the one that did not answer is asked again; nothing is lost.
 let calls=0;const second=async(u:unknown)=>{if(++calls===1)throw Error('HTTP_429');return {results:[]}};
 await only(second,NOW.toISOString());assert.equal(calls,2);
 // Both tries share one deadline: a register that hangs never keeps a delivery past it.
 const until:number[]=[];await refreshNow(()=>db({},()=>0),()=>{until.push(1);return Date.now()+3_001},async()=>{throw Error('x')})([OK],{deadline:Date.now()-1});assert.equal(until.length,0);
});
test('26 Dec., 3 — no SIREN: on no public link, neither shown nor counted; « Entreprise à identifier » everywhere else, with nothing to contact it',async()=>{
 const {screens}=await openEveryScreen();
 assert.ok(!screens.demoListe.includes('SANS SIREN')&&!screens.demoAujourdhui.includes('SANS SIREN'));
 assert.deepEqual([JSON.parse(screens.demoListe).length,JSON.parse(screens.demoAujourdhui).length],[1,1],'the page counts its rows');
 // A demo whose records cannot be read is refused, never shown unchecked.
 await assert.rejects(demoListNow(db({}),'h',DemoViewSchema.parse({project:{name:'D'},prospects:[],excluded_opposed:0}),readFacts));
 assert.equal((read('app/d/[token]/route.ts').match(/catch\{return html\(renderDemoUnavailable\('unavailable'\),503,null\)\}/g)??[]).length,3);
 // Prospects: the row, the record, the export.
 const {ProspectsV2}=await import('../src/ui/v2/prospects/ProspectsV2.tsx');
 const all=benchProspects(NOW),known=all.find(p=>p.name==='Cantine Exemple')!;const node=(s:string)=>createElement('p',null,s);
 const render=(prospect:Prospect|null,visible:Prospect[])=>renderToStaticMarkup(createElement(ProspectsV2,{locale:'fr',busy:false,visible,total:visible.length,apart:[],criteria:BENCH_CRITERIA,statuses:STATUSES,query:'',onQuery(){},filter:'Tous',onFilter(){},onOpen(){},
  focusId:null,hasProject:true,onAdd(){},onExport(){},activation:null,top:null,notice:'',onDismissNotice(){},paywall:null,listFooter:null,
  record:prospect&&{prospect,criteria:BENCH_CRITERIA,scored:scoreProspect(BENCH_CRITERIA,prospect.evidence,NOW),estimate:estimateFit(BENCH_CRITERIA,prospect.evidence,NOW),fit:fitDisplay(estimateFit(BENCH_CRITERIA,prospect.evidence,NOW)),summary:{criteria:{},linkedEvidenceIds:[],contextEvidenceIds:[]} as never,intent:null,back:{label:'Retour',onBack(){}},badge:null,note:null,statuses:STATUSES,
   onStatus(){},onAddEvidence(){},onAnalyze(){},onAddChannel(){},onVerify(){},onReview(){},observations:node('OBSERVATIONS'),signals:node('SIGNAUX'),publicContent:node('CONTENU'),contact:node('FICHE CONTACT'),whyCall:null,notices:null,
   outreach:{draft:'',status:null,description:'',angle:null,hint:null,note:null,error:'',ai:null,canSave:true,linkedin:'https://www.linkedin.com/company/x',style:null,onChange(){},onGenerate(){},onSave(){},onApprove(){},onCopy(){}},history:[]}} as never));
 const lost={...known,siren:null,channels:[{kind:'Téléphone',value:'04 00 00 00 00',source_url:null,verified:false}]} as unknown as Prospect,found={...known,siren:OK} as unknown as Prospect;
 const row=render(null,[lost]);assert.match(row,/data-testid="prospect-row-to-identify">Entreprise à identifier</);
 assert.ok(!render(null,[found]).includes('Entreprise à identifier'));
 const record=render(lost,[lost]);assert.match(record,/data-testid="record-unidentified"[^>]*>Entreprise à identifier</);
 for(const gone of ['FICHE CONTACT','Je l’ai contactée','Préparer le message','Ajouter un canal','04 00 00 00 00','linkedin.com'])assert.ok(!record.includes(gone),gone);
 // Neither the menu nor the server lets it be marked as contacted; an identified company still can be.
 const menu=(h:string)=>[...h.slice(h.indexOf('data-testid="record-status"'),h.indexOf('</select>',h.indexOf('data-testid="record-status"'))).matchAll(/<option value="([^"]+)"/g)].map(m=>m[1]);
 const {contactStatusRefusal}=await import('../src/server/opposition.ts');
 const refuse=(p:object,status:string)=>contactStatusRefusal(db({prospects:[{id:NONE,status:'À analyser',siren:null,registry_exclusion:null,registry_excluded_at:null,registry_opposition_at:null,...p}]}),NONE,status,readFacts);
 for(const s of ['À contacter','Contacté']){
  // Owner request (27 Dec. 2026): « Contacté » is the button « Je l'ai contactée »; « Plus » keeps the other states.
  const usual=render(found,[found]);if(lost.status!==s)assert.ok(!menu(record).includes(s),s);assert.ok(s==='Contacté'?usual.includes('Je l’ai contactée'):menu(usual).includes(s),s);
  assert.equal((await refuse({},s))?.code,'UNIDENTIFIED_COMPANY');assert.equal((await refuse({siren:OPP},s))?.error,SENTENCE);assert.equal(await refuse({siren:OK},s),null);
 }
 assert.equal(await refuse({},'Ignoré'),null);assert.equal(await refuse({status:'Contacté'},'Contacté'),null);
 assert.match(read('app/api/v1/[...path]/route.ts'),/const no=await contactStatusRefusal\(db,id,body\.status,readRegisterFacts\);if\(no\)return json\(no,409\);const updated=/);
 const usual=render(found,[found]);assert.ok(usual.includes('Je l’ai contactée')&&usual.includes('FICHE CONTACT'),'an identified company keeps its tools');
 const out=prospectsCsv([lost,{...found,id:'z',name:'Connue'} as Prospect],BENCH_CRITERIA,'fr',scoreProspect,csv).split('\n');
 assert.match(out[1]!,/Entreprise à identifier/);assert.doesNotMatch(out[2]!,/identifier/);
 assert.match(read('app/api/v1/[...path]/route.ts'),/p\.website,hasSiren\(p\)\?'':TO_IDENTIFY\.fr\]/);
 // The recap names it with its label; the activity list has one button, to its record.
 const mail=await digestProspectable(db({signals:[{id:'s',prospect_id:NONE}],prospects:[UNKNOWN]}),{read:readFacts,refresh:async()=>{},now})([{signal_id:'s',prospect_name:'SANS SIREN SARL'} as never]);
 assert.equal(mail[0]!.prospect_name,'SANS SIREN SARL (entreprise à identifier)');
 const {ActionsNative}=await import('../src/ui/v2/activity/ActivityV2.tsx');
 const todo=(siren:string|null)=>({id:'a',prospect_id:NONE,recommended_action:'CONTACT',rule:'r',state:'PENDING',opportunity_score:50,fit_score:null,fit_basis:'x',intent_score:1,timing_score:1,freshness_score:1,evidence_quality_score:1,primary_kind:'signal',primary_signal_type:null,primary_evidence_status:null,signal_age_days:1,
  primary_detail:null,target:{role:null,role_alternatives:[],person:null},explanation:{why_this_account:[],why_now:[],why_this_action:[],inferred:[],unknown:[]},prepared_content:{kind:'contact_draft',text:'BROUILLON'},expires_at:'2027-01-01',prospects:{name:'SANS SIREN SARL',siren,city:null,website:null}});
 const activity=(siren:string|null)=>renderToStaticMarkup(createElement(ActionsNative,{m:{locale:'fr',busy:false,note:'',error:'',filter:{signal_type:'',min_score:'',min_freshness:''},setFilter(){},compute(){},decide(){},onOpenProspect(){},today:[todo(siren)],queue:[]} as never}));
 const closed=activity(null);assert.ok(closed.includes('Entreprise à identifier')&&closed.includes('Identifier l’entreprise'));const card=closed.slice(closed.indexOf('<li class="pos-aitem"'),closed.indexOf('</li>'));assert.ok(card.includes('SANS SIREN SARL'));for(const gone of ['BROUILLON','Contacter','Je m’en occupe','C’est fait'])assert.ok(!card.includes(gone),gone);
 const kept=activity(OK);assert.ok(kept.includes('BROUILLON')&&kept.includes('Je m’en occupe')&&kept.includes('C’est fait'));
});
