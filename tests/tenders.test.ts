// Open public tenders from the BOAMP (src/tenders/boamp.ts, src/tenders/api.ts): a read-only list of opportunities,
// behind TENDERS_ENABLED. The fixture is a real BOAMP answer (public notice fields only, fetched 2026-11-09).
import test from 'node:test';
import assert from 'node:assert/strict';
import {readFileSync} from 'node:fs';
import {parseTenderQuery,tendersUrl,toTender,searchOpenTenders,TendersError,BOAMP_RECORDS,TENDERS_LIMIT,CANDIDATES_LIMIT} from '../src/tenders/boamp.ts';
import {handleTenders,tendersEnabled,TENDERS_DISABLED,type TendersDeps} from '../src/tenders/api.ts';

const fixture=JSON.parse(readFileSync(new URL('./fixtures/tenders/boamp-open-gironde.json',import.meta.url),'utf8'));
const NOW=new Date('2026-11-09T09:00:00Z');
const json=(v:unknown,status=200)=>Response.json(v,{status});
const ok=(body:unknown)=>async()=>new Response(JSON.stringify(body),{status:200,headers:{'content-type':'application/json'}});
const refusal=(f:()=>unknown,code:string)=>assert.throws(f,(e:unknown)=>e instanceof TendersError&&e.message===code,code);

test('query — keywords and departments are cleaned, deduplicated and bounded',()=>{
 assert.deepEqual(parseTenderQuery(' graffiti ,  Façade  pierre, GRAFFITI ,','33, 2a,33 ,974'),{keywords:['graffiti','Façade pierre'],departments:['33','2A','974']});
 refusal(()=>parseTenderQuery('',''),'KEYWORDS_REQUIRED');
 refusal(()=>parseTenderQuery('a,b,c,d,e,f'.split(',').map(x=>x+'x').join(','),'33'),'TOO_MANY_KEYWORDS');
 refusal(()=>parseTenderQuery('graffiti','00'),'DEPARTMENT_INVALID');
 refusal(()=>parseTenderQuery('graffiti','75,99'),'DEPARTMENT_INVALID');
 refusal(()=>parseTenderQuery('graffiti',''),'DEPARTMENTS_REQUIRED');
 refusal(()=>parseTenderQuery('graffiti','01,02,03,04,05,06,07,08,09,10,11,12,13,14'),'TOO_MANY_DEPARTMENTS');
 refusal(()=>parseTenderQuery('x','33'),'KEYWORD_INVALID');
 refusal(()=>parseTenderQuery('a'.repeat(61),'33'),'KEYWORD_INVALID');
});

test('query — nothing typed can change the BOAMP query: quotes, parentheses, operators are refused',()=>{
 for(const bad of ['graffiti")) or (nature="ATTRIBUTION','pierre" or 1=1','façade\\','dallage;','x*','#tag','(test)','a"b','search(objet,"x")'])
  refusal(()=>parseTenderQuery(bad,'33'),'KEYWORD_INVALID');
 // and again where the text is built, even if a caller skips parseTenderQuery
 refusal(()=>tendersUrl({keywords:['a" or "1'],departments:['33']},NOW),'KEYWORD_INVALID');
 refusal(()=>tendersUrl({keywords:['graffiti'],departments:['33") or ("1']},NOW),'DEPARTMENT_INVALID');
});

test('query — fixed host and fields: open notices only, no contact block, deadline after today, 100 candidates',()=>{
 // 13 nov. 2026 (keyword fix): each keyword fetches the notices holding ALL its meaningful words, folded (« l’enduit »
 // → enduit); the BOAMP matches prefixes, so these are candidates and the exact expression is checked afterwards.
 const u=tendersUrl(parseTenderQuery('graffiti, l’enduit, techniques de vente','33,40'),NOW);
 assert.equal(`${u.origin}${u.pathname}`,BOAMP_RECORDS);
 assert.equal(u.searchParams.get('where'),`nature="APPEL_OFFRE" and datelimitereponse>date'2026-11-09' and ((search(objet,"graffiti")) or (search(objet,"enduit")) or (search(objet,"techniques") and search(objet,"vente"))) and (code_departement="33" or code_departement="40")`);
 assert.equal(u.searchParams.get('select'),'idweb,objet,code_departement,dateparution,datelimitereponse,nomacheteur,nature,type_marche,descripteur_libelle,procedure_libelle,url_avis');
 assert.ok(!/donnees|gestion|titulaire/.test(u.searchParams.get('select')!),'never the contact or award blocks');
 assert.equal(u.searchParams.get('order_by'),'datelimitereponse asc');
 assert.equal(u.searchParams.get('limit'),String(CANDIDATES_LIMIT));assert.equal(CANDIDATES_LIMIT,100);assert.equal(TENDERS_LIMIT,50);
});

test('notices — the real answer: every open notice is kept, with its official link and deadline',()=>{
 const t=fixture.results.map((r:unknown)=>toTender(r,NOW)).filter(Boolean);
 assert.equal(t.length,6);
 const g=t.find((x:{id:string})=>x.id==='26-102913');
 assert.deepEqual(g,{id:'26-102913',subject:'Fourniture de produits et matériels spécifiques pour enlèvement des graffitis et protection des supports - Bordeaux Métropole',
  buyer:'Bordeaux Métropole',departments:['33'],publishedOn:'2026-10-24',deadline:'2026-11-24T15:00:00.000Z',contractTypes:['FOURNITURES'],
  descriptors:['Produits chimiques',"Produits d'entretien"],procedure:'Procédure Ouverte',url:'https://www.boamp.fr/pages/avis/?q=idweb:26-102913',matched:[]});
 assert.deepEqual(toTender(fixture.results[2],NOW,['graffiti','nettoyage'])!.matched,['graffiti'],'the keyword that made it come out');
 assert.ok(t.every((x:{subject:string})=>!/\n/.test(x.subject)),'subjects on one line');
});

test('notices — anything not an open, official, well-formed notice is dropped',()=>{
 const base=fixture.results[2];
 const drop=(over:Record<string,unknown>)=>assert.equal(toTender({...base,...over},NOW),null,JSON.stringify(over));
 drop({nature:'ATTRIBUTION'});
 drop({datelimitereponse:'2026-11-09T08:59:00+00:00'});
 drop({datelimitereponse:'demain'});
 drop({url_avis:'https://evil.example/pages/avis/?q=idweb:26-102913'});
 drop({url_avis:'https://www.boamp.fr/pages/avis/?q=idweb:26-999999'});
 drop({idweb:'26_102913'});
 drop({objet:'   '});
 drop({nomacheteur:null});
 drop({dateparution:'24/10/2026'});
 assert.equal(toTender(null,NOW),null);assert.equal(toTender('x',NOW),null);
 const long=toTender({...base,objet:'a'.repeat(1000)},NOW)!;assert.equal(long.subject.length,400);
});

test('search — redirects refused, a timeout set, results matched, deduplicated and sorted by deadline',async()=>{
 const calls:{url:string;init:RequestInit}[]=[];
 const doubled={total_count:7,results:[...fixture.results].reverse().concat(fixture.results[2])};
 const r=await searchOpenTenders(parseTenderQuery('graffiti, nettoyage, maintenance','33'),{now:NOW,fetch:(async(url:string,init:RequestInit)=>{calls.push({url,init});return ok(doubled)()}) as typeof fetch});
 assert.equal(calls.length,1);assert.equal(calls[0]!.init.redirect,'error');assert.ok(calls[0]!.init.signal);
 // total: the matching notices among those read (6 distinct), no longer the BOAMP's candidate count (7 with the double).
 assert.equal(r.tenders.length,6);assert.equal(r.total,6);assert.equal(r.truncated,false);
 assert.ok(r.tenders.every(t=>t.matched.length>0));
 const d=r.tenders.map(t=>t.deadline);assert.deepEqual(d,[...d].sort());
});

test('search — an unreachable, failing, oversized or malformed source is TENDERS_UNAVAILABLE',async()=>{
 const q=parseTenderQuery('graffiti','33');
 const unavailable=(p:Promise<unknown>)=>assert.rejects(p,(e:unknown)=>e instanceof TendersError&&e.message==='TENDERS_UNAVAILABLE');
 await unavailable(searchOpenTenders(q,{now:NOW,fetch:(async()=>{throw new TypeError('network')}) as typeof fetch}));
 await unavailable(searchOpenTenders(q,{now:NOW,fetch:(async()=>new Response('{}',{status:500})) as typeof fetch}));
 await unavailable(searchOpenTenders(q,{now:NOW,fetch:(async()=>new Response('not json')) as typeof fetch}));
 await unavailable(searchOpenTenders(q,{now:NOW,fetch:(async()=>new Response('{"results":"x"}')) as typeof fetch}));
 await unavailable(searchOpenTenders(q,{now:NOW,fetch:(async()=>new Response('x'.repeat(2_000_001))) as typeof fetch}));
});

test('switch — TENDERS_ENABLED off by default; off, the route answers 404 before reading anything',async()=>{
 for(const v of [undefined,'','false','0','on'])assert.equal(tendersEnabled({TENDERS_ENABLED:v}),false,String(v));
 for(const v of ['true','1',' TRUE '])assert.equal(tendersEnabled({TENDERS_ENABLED:v}),true,v);
 let touched=0;
 const deps=(enabled:boolean):TendersDeps=>({enabled,now:()=>NOW,requireEntitlement:async()=>{touched++},fetch:(async()=>{touched++;return ok(fixture)()}) as typeof fetch});
 const off=await handleTenders(new Request('https://x.test/api/v1/tenders?keywords=graffiti&departments=33'),['tenders'],json,deps(false));
 assert.equal(off!.status,404);assert.deepEqual(await off!.json(),{error:'Route ou action non disponible',code:TENDERS_DISABLED});
 assert.equal(touched,0,'off: no entitlement check, no call to the BOAMP');
 assert.equal(await handleTenders(new Request('https://x.test/api/v1/projects'),['projects'],json,deps(false)),null,'other routes untouched');
});

test('route — on: entitlement first, GET only, refusals in French, the list with its provenance',async()=>{
 const seen:string[]=[];const logs:Record<string,unknown>[]=[];
 const deps:TendersDeps={enabled:true,now:()=>NOW,requireEntitlement:async()=>{seen.push('entitlement')},log:e=>{logs.push(e)},
  fetch:(async(u:string)=>{seen.push('fetch');assert.ok(u.startsWith(BOAMP_RECORDS));return ok(fixture)()}) as typeof fetch};
 const res=await handleTenders(new Request('https://x.test/api/v1/tenders?keywords=graffiti,fa%C3%A7ade&departments=33'),['tenders'],json,deps);
 assert.equal(res!.status,200);assert.deepEqual(seen,['entitlement','fetch']);
 const body=await res!.json();
 // 13 nov. 2026 (keyword fix): of the 6 candidates, only the graffiti notice holds one of the keywords; the 5 others came
 // out because the BOAMP matches any word or prefix. It now says which keyword brought it up.
 assert.equal(body.tenders.length,1);assert.deepEqual(body.tenders[0].matched,['graffiti']);assert.equal(body.total,1);assert.equal(body.truncated,false);
 assert.deepEqual(body.query,{keywords:['graffiti','façade'],departments:['33']});
 assert.match(body.provenance.source,/BOAMP/);
 assert.deepEqual(logs,[{component:'tenders',event:'search',keywords:2,departments:1,results:1}],'the log carries counts, never the words typed');
 const bad=await handleTenders(new Request('https://x.test/api/v1/tenders?keywords=a%22b&departments=33'),['tenders'],json,deps);
 assert.equal(bad!.status,400);assert.equal((await bad!.json()).code,'KEYWORD_INVALID');
 const generic=await handleTenders(new Request('https://x.test/api/v1/tenders?keywords=de%20la&departments=33'),['tenders'],json,deps);
 assert.equal(generic!.status,400);const g=await generic!.json();assert.equal(g.code,'KEYWORD_TOO_GENERIC');assert.match(g.error,/petits mots/);
 const post=await handleTenders(new Request('https://x.test/api/v1/tenders',{method:'POST'}),['tenders'],json,deps);assert.equal(post!.status,404);
 const sub=await handleTenders(new Request('https://x.test/api/v1/tenders/x'),['tenders','x'],json,deps);assert.equal(sub!.status,404);
 const down=await handleTenders(new Request('https://x.test/api/v1/tenders?keywords=graffiti&departments=33'),['tenders'],json,{...deps,fetch:(async()=>{throw new TypeError('x')}) as typeof fetch});
 assert.equal(down!.status,503);assert.equal((await down!.json()).code,'TENDERS_UNAVAILABLE');
});

test('route — wired in the API router with the switch from the server environment',()=>{
 const route=readFileSync(new URL('../app/api/v1/[...path]/route.ts',import.meta.url),'utf8');
 assert.match(route,/import \{handleTenders,tendersEnabled\} from '\.\.\/\.\.\/\.\.\/\.\.\/src\/tenders\/api';/);
 assert.match(route,/handleTenders\(request,path,json,\{enabled:tendersEnabled\(process\.env\),requireEntitlement:\(\)=>requireActiveEntitlement\(db,user\.id\),/);
 assert.ok(route.indexOf('handleTenders(')<route.indexOf("const raw=await request.text()"),'answered before the generic body read');
});

// =============================================================== the panel (src/tenders/view.ts, TendersPanel.tsx)
test('panel — shown only when the server says the feature is on; the probe never calls the BOAMP',async()=>{
 const {tendersClient,panelEnabled}=await import('../src/tenders/view.ts');
 const urls:string[]=[];const answer=(status:number,body:unknown)=>async(u:string)=>{urls.push(u);return new Response(JSON.stringify(body),{status})};
 assert.equal(panelEnabled(await tendersClient('tok',answer(404,{code:'TENDERS_DISABLED'})).probe()),false,'switched off');
 assert.equal(panelEnabled(await tendersClient('tok',answer(400,{code:'KEYWORDS_REQUIRED'})).probe()),true,'switched on: the empty query is refused');
 assert.equal(panelEnabled(await tendersClient('tok',async()=>{throw new TypeError('x')}).probe()),false,'unreachable: hidden');
 assert.equal(panelEnabled(await tendersClient('tok',answer(401,{})).probe()),false);
 assert.deepEqual(urls,['/api/v1/tenders','/api/v1/tenders','/api/v1/tenders'],'the probe has no keyword, so the server never reaches the BOAMP');
 // the empty probe really stops before the BOAMP on the server side
 let fetched=0;
 const res=await handleTenders(new Request('https://x.test/api/v1/tenders'),['tenders'],json,{enabled:true,requireEntitlement:async()=>{},fetch:(async()=>{fetched++;return ok(fixture)()}) as typeof fetch});
 assert.equal(res!.status,400);assert.equal(fetched,0);
 const s=await tendersClient('tok',answer(200,{tenders:[],total:0,query:{keywords:['a b'],departments:['33']}})).search('graffiti, façade','33,40');
 assert.ok(s.ok);assert.equal(urls.at(-1),'/api/v1/tenders?keywords=graffiti%2C+fa%C3%A7ade&departments=33%2C40');
});

test('panel — deadlines in Paris time with the days left; the last week stands out',async()=>{
 const {deadlineText,daysLeft,urgent,tendersText,TENDERS_TEXT}=await import('../src/tenders/view.ts');
 const now=Date.parse('2026-11-09T09:00:00Z');
 assert.equal(deadlineText('fr','2026-11-24T15:00:00.000Z',now),'24 novembre à 16:00 · J-16');
 assert.equal(deadlineText('fr','2026-11-09T11:00:00.000Z',now),'9 novembre à 12:00 · dernier jour');
 assert.equal(daysLeft('2026-11-01T00:00:00Z',now),0);
 assert.equal(urgent('2026-11-13T11:00:00Z',now),true);assert.equal(urgent('2026-11-24T15:00:00Z',now),false);
 assert.deepEqual(Object.keys(TENDERS_TEXT.fr).sort(),Object.keys(TENDERS_TEXT.en).sort(),'both languages carry the same keys');
 assert.equal(tendersText('fr','count',{n:6}),'6 appel(s) d’offres ouvert(s)');
 assert.match(tendersText('fr','keywordsHint'),/en entier[\s\S]*mots entiers[\s\S]*même ordre[\s\S]*« pierre » ne trouve pas « Saint-Pierre »/,'the panel says how a keyword is matched');
 assert.match(tendersText('fr','keywordsHint'),/le mot-clé qui l’a fait ressortir/);
});

test('panel — mounted in the v2 shell on « Recherche » only, for a live project; read-only, official links in a new tab',()=>{
 const page=readFileSync(new URL('../app/page.tsx',import.meta.url),'utf8');
 // v2 "Recherche" is a screen of its own (SearchV2 replaces the shell's children): the panel lives in its top slot, under the
 // same banners. Placed among the children it would never render (production, 2026-11-09).
 assert.match(page,/:view==='discovery'&&project\?<v2\.SearchV2 locale=\{locale\} top=\{<>\{banners\}\{mode==='live'&&<v2\.TendersPanel key=\{`tenders-\$\{project\.id\}`\} locale=\{locale\} projectId=\{project\.id\} token=\{token\} onUnauthorized=\{\(\)=>\{work\(logout\)\}\}\/>\}<\/>\} /);
 assert.match(readFileSync(new URL('../src/ui/v2/search/SearchV2.tsx',import.meta.url),'utf8'),/<div className="pos-search__main">\s*\{p\.top\}/,'the top slot is rendered first');
 assert.equal((page.match(/<v2\.TendersPanel /g)??[]).length,1);
 assert.ok(page.indexOf('<v2.TendersPanel ')>page.indexOf(' if(v2){'),'v2 branch only: the legacy screens are unchanged');
 // Owner request (27 Dec. 2026: the homepage at 95 at least on a phone): the screens are in screens.tsx, loaded with the shell's first drawing.
 assert.match(readFileSync(new URL('../src/ui/v2/shell/screens.tsx',import.meta.url),'utf8'),/export \{TendersPanel\} from '\.\.\/\.\.\/\.\.\/components\/TendersPanel\.tsx';/);
 const ui=readFileSync(new URL('../src/components/TendersPanel.tsx',import.meta.url),'utf8');
 assert.match(ui,/if\(!enabled\)return null;/);
 assert.match(ui,/<a href=\{x\.url\} target="_blank" rel="noopener noreferrer">/);
 assert.ok(!/method:'POST'|fetch\(/.test(ui),'the panel only reads, through tendersClient');
 assert.match(ui,/unauthorized\.current=onUnauthorized/,'the probe does not loop on a new callback');
});
