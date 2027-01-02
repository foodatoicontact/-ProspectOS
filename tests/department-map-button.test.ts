// Owner request (28 Dec. 2026) — the department pages: « Tout en haut, un bouton [...] suivi du
// département. Il ouvre la carte de l'accueil, déjà réglée sur ce département. » No empty button where the map has
// no region; an anonymous count of the visits, the clicks and the trials; nothing Google reads of the page changes. Later the same day:
// « le bouton devient « Voir la carte » suivi du département » and « Un clic de client déjà connecté est compté à part ».
import test from 'node:test';
import {strict as assert} from 'node:assert';
import {readFileSync} from 'node:fs';
import {mapHref,mapPlace,mapPlaceFrom,MAP_ANCHOR} from '../src/home/map-link.ts';
import {MAP_REGIONS,regionOpen} from '../src/home/map-regions.ts';
import {CREATIONS_DEPARTMENTS,ofDepartment} from '../src/domain/company-creations.ts';
import {SALE_OPEN_REGIONS} from '../src/domain/sale-regions.ts';
import {sourceFrom,sourceQuery} from '../src/onboarding/home-source.ts';
import {confirmationRedirect} from '../src/domain/auth-ux.ts';
import {BROWSER_KINDS} from '../src/analytics/public-events.ts';
import {countTrialStarted,isRobot,recordPublicEvent,readPublicCounts,PublicEventBody,PUBLIC_DAILY_CAP} from '../src/server/public-events.ts';
import {departmentPageLines} from '../src/cockpit/department-pages.ts';
import {signedIn} from '../src/components/signed-in.ts';
import {handleCockpit} from '../src/cockpit/api.ts';
const read=(p:string)=>readFileSync(new URL('../'+p,import.meta.url),'utf8');

test('the button — on every department the map covers, and on no other',()=>{
 for(const d of CREATIONS_DEPARTMENTS){
  const open=SALE_OPEN_REGIONS.includes(d.region);
  assert.equal(mapHref(d.code),open?`/?departement=${d.code}#carte`:null,`${d.name} (${d.region})`);
 }
 // The two lists agree: a region open to sale has all its departments on the map, so none of its pages is left without a button.
 for(const r of MAP_REGIONS.filter(regionOpen))for(const [code] of r.departments)assert.equal(mapPlace(code)?.region.slug,r.slug);
 for(const code of ['971','974','00','','7','2a','__proto__'])assert.equal(mapHref(code),null,code);
});
test('the words — « Voir la carte de la Haute-Garonne »: the right form for every department',()=>{
 const said=Object.fromEntries(CREATIONS_DEPARTMENTS.map(d=>[d.code,ofDepartment(d)]));
 assert.deepEqual(['31','32','11','75','40','78','07','35','38','28','41','47','49','2B','974'].map(c=>said[c]),['de la Haute-Garonne','du Gers','de l’Aude','de Paris','des Landes','des Yvelines','de l’Ardèche',
  'de l’Ille-et-Vilaine','de l’Isère','de l’Eure-et-Loir','du Loir-et-Cher','du Lot-et-Garonne','du Maine-et-Loire','de la Haute-Corse','de La Réunion']);
 for(const d of CREATIONS_DEPARTMENTS){const s=said[d.code]!;assert.ok(s.endsWith(d.name),s);assert.doesNotMatch(s,/^(?:de la|du) [aeiouyéèêîœ]/i,s);assert.doesNotMatch(s,/de l’H(?!érault)/,s)}
});
test('the arrival — one department of the list, anything else leaves the map as it is',()=>{
 assert.deepEqual([mapPlaceFrom('?departement=66')?.region.name,mapPlaceFrom('?departement=66')?.zone],['Occitanie','66']);
 for(const bad of ['','?departement=','?departement=974','?departement=66&departement=31','?departement=66%20','?departement=%3Cscript%3E','?zone=66'])assert.equal(mapPlaceFrom(bad),null,bad);
 const home=read('src/ui/v2/home/HomeV2.tsx');
 assert.ok(home.includes('id={MAP_ANCHOR} ref={mapRef}'));assert.equal(MAP_ANCHOR,'carte');
 assert.match(home,/now\.hash='';window\.history\.replaceState/,'opened again, the page keeps the place the visitor had reached');
 assert.match(home,/const place=mapPlaceFrom\(window\.location\.search\);/);
 // Owner request (28 Dec. 2026): the zone chosen on the homepage is taken over by the trial; so is this department, unless another is chosen.
 assert.match(home,/if\(chosen\)setPlace\(chosen\);else if\(place\)choosePlace\(place\);/);
});
test('the page — the button right under the title, one main button, nothing changed for the search engines',()=>{
 const button=read('src/components/DepartmentMapButton.tsx'),block=read('src/components/CompanyCreations.tsx');
 assert.match(block,/label=\{`Voir la carte \$\{ofDepartment\(department\)\}`\}/);
 assert.match(button,/data-nosnippet=""/);assert.match(button,/rel="nofollow"/);
 assert.match(button,/<a className="pos-pbtn pos-pbtn--primary pos-pbtn--lg" href=\{href\}/,'a plain link: it works before anything is loaded');
 const hero=read('src/ui/v2/public/PublicSite.tsx');
 assert.match(hero,/<h1 className="pos-public__h1">\{title\}<\/h1>\n  \{first\}\n/);
 // The title, the description and the address of a page come from the same functions as before: none of them knows the button.
 for(const p of ['src/domain/company-creations.ts','src/domain/seo-content.ts','src/domain/seo.ts'])assert.doesNotMatch(read(p),/dernières annonces|departement=\$\{[^}]*\}#carte|map-link/,p);
});
test('the trial — the department follows in the confirmation link only, and nothing else does',()=>{
 assert.equal(sourceQuery('?departement=66'),'?source=dep-66');assert.equal(sourceQuery('?departement=2A'),'?source=dep-2A');
 assert.equal(sourceQuery('?source=dep-66'),'?source=dep-66','a second confirmation link keeps it');
 for(const bad of ['','?departement=','?departement=666','?departement=66&departement=31','?source=66','?source=dep-','?source=dep-66&source=dep-31','?source=https://evil.example'])assert.equal(sourceQuery(bad),'',bad);
 assert.equal(sourceFrom('?source=dep-66'),'66');assert.equal(sourceFrom('?departement=66'),null,'the button itself never counts a trial');
 assert.equal(confirmationRedirect('https://prospectos.fr','?departement=66&next=/x'),'https://prospectos.fr/?source=dep-66');
 assert.equal(confirmationRedirect('https://prospectos.fr','?metier=nettoyage&departement=66'),'https://prospectos.fr/?metier=nettoyage&source=dep-66');
});

type Row=Record<string,unknown>;
function base(o:{allowed?:boolean;owner?:boolean;count?:number;insertError?:boolean}={}){
 const inserted:Row[]=[],rpc:Row[]=[];
 const chain=(data:unknown)=>{const c:Row={};for(const k of ['select','eq','order','limit','gte'])c[k]=()=>c;c.maybeSingle=async()=>({data});return c};
 const admin={rpc:async(fn:string,args:Row)=>{rpc.push({fn,...args});return {data:{allowed:o.allowed??true,retry_after:0},error:null}},
  from:(t:string)=>t==='account_entitlements'?chain(o.owner===false?null:{user_id:'u'}):t==='memberships'?chain({organization_id:'org'}):
   {select:()=>{const c:Row={};for(const k of ['eq','gte'])c[k]=()=>c;c.then=(r:(v:unknown)=>void)=>r({count:o.count??0,error:null});return c},insert:async(row:Row)=>{inserted.push(row);return {error:o.insertError?{code:'x'}:null}}}};
 return {inserted,rpc,deps:{admin:()=>admin as never,now:()=>new Date('2026-12-28T09:00:00Z'),log:()=>{}}};
}
const PHONE='Mozilla/5.0 (iPhone; CPU iPhone OS 19_0 like Mac OS X) AppleWebKit/605.1.15 (KHTML, like Gecko) Version/19.0 Mobile/15E148 Safari/604.1';
const visitor={agent:PHONE,address:'203.0.113.7'};
test('the count — the kind and the department, nothing about the visitor',async()=>{
 for(const kind of BROWSER_KINDS){
  const b=base();assert.equal(await recordPublicEvent({kind,department:'66'},visitor,b.deps),'recorded');
  assert.deepEqual(b.inserted,[{organization_id:'org',prospect_id:null,actor_id:null,kind:`public.${kind}`,payload:{schema:1,department:'66'},created_at:'2026-12-28T00:00:00.000Z'}],'the day, never the hour');
  assert.ok(!JSON.stringify([b.inserted,b.rpc]).includes('203.0.113.7'),'the address is never written, not even for the limit');
  assert.ok(!JSON.stringify(b.inserted).includes('iPhone'));
 }
 const client=read('src/analytics/public-events.ts');
 assert.match(client,/credentials:'omit'/);assert.doesNotMatch(client.replace(/\/\/.*$/gm,''),/localStorage|sessionStorage|cookie|referrer|randomUUID/);
});
test('the click of a client already signed in is counted apart, without reading the session',()=>{
 const g=globalThis as {window?:unknown},before=g.window;let read=0;
 const store=(...keys:string[])=>{const o:Record<string,unknown>={};for(const k of keys)Object.defineProperty(o,k,{enumerable:true,get:()=>{read++;return 'x'}});return {localStorage:o}};
 try{
  g.window=store('sb-projet-auth-token','theme');assert.equal(signedIn(),true);
  for(const w of [store(),store('theme'),store('sb-projet-auth-token-code-verifier'),{get localStorage(){throw Error('refused')}}]){g.window=w;assert.equal(signedIn(),false)}
  assert.equal(read,0,'only the names of the entries are looked at');
 }finally{g.window=before}
 assert.match(readFileSync(new URL('../src/components/DepartmentMapButton.tsx',import.meta.url),'utf8'),/if\(now-last\.current<1000\)return;last\.current=now;countPublic\(signedIn\(\)\?'dep_map_clicked_client':'dep_map_clicked',code\)/,'a double click counts once');
});
test('the count — refused: other bodies, uncovered departments, robots, too many',async()=>{
 for(const bad of [null,{},{kind:'dep_page_viewed'},{kind:'autre',department:'66'},{kind:'dep_trial_started',department:'66'},{kind:'dep_page_viewed',department:'974'},{kind:'dep_page_viewed',department:'66',email:'a@b.fr'},{kind:'dep_page_viewed',department:66}])
  assert.equal(PublicEventBody.safeParse(bad).success,false,JSON.stringify(bad));
 assert.equal(isRobot(PHONE),false);
 assert.equal(isRobot('Mozilla/5.0 (Windows NT 10.0; Win64; x64) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/143.0.0.0 Safari/537.36 Edg/143.0.0.0'),false);
 for(const a of [null,'','Mozilla/5.0 (compatible; Googlebot/2.1; +http://www.google.com/bot.html)','Mozilla/5.0 (Linux; Android 11) Chrome-Lighthouse','Mozilla/5.0 HeadlessChrome/143.0','GPTBot/1.2','curl/8.5'])assert.equal(isRobot(a),true,String(a));
 const body={kind:'dep_map_clicked',department:'31'};
 for(const [o,want] of [[{allowed:false},'limited'],[{count:PUBLIC_DAILY_CAP},'capped'],[{owner:false},'no_writer']] as const){
  const b=base(o);assert.equal(await recordPublicEvent(body,visitor,b.deps),want);assert.deepEqual(b.inserted,[],want)}
 const r=base();assert.equal(await recordPublicEvent(body,{agent:'Googlebot/2.1',address:'x'},r.deps),'robot');assert.deepEqual([r.inserted,r.rpc],[[],[]]);
 assert.equal(await recordPublicEvent(body,visitor,base({insertError:true}).deps),'failed');
 assert.equal(await recordPublicEvent(body,visitor,{admin:()=>null,now:()=>new Date(),log:()=>{}}),'no_writer');
 const route=read('app/api/public/mesure/route.ts');
 assert.match(route,/new URL\(origin\)\.host!==host\)return done\(\)/,'our own pages only');assert.match(route,/raw\.length>100/);
});
test('the trial — counted once, when it opens; an existing client, a reload or an invented address count nothing',async()=>{
 const page='https://prospectos.fr/?source=dep-66',fresh='2027-01-04T09:00:00.120Z';
 const b=base();assert.equal(await countTrialStarted(page,fresh,b.deps),'recorded');
 assert.deepEqual(b.inserted,[{organization_id:'org',prospect_id:null,actor_id:null,kind:'public.dep_trial_started',payload:{schema:1,department:'66'},created_at:'2026-12-28T00:00:00.000Z'}],'nothing of the account');
 for(const [p,e] of [[null,fresh],['https://prospectos.fr/',fresh],['https://prospectos.fr/?departement=66',fresh],['https://prospectos.fr/?source=dep-974',fresh],['pas une adresse',fresh],
  [page,'2027-01-02T10:00:00Z'],[page,'2026-12-01T00:00:00Z'],[page,'2027-12-28T09:00:00Z'],[page,undefined],[page,'x']] as const){const o=base();assert.equal(await countTrialStarted(p,e,o.deps),'other',`${p} ${e}`);assert.deepEqual(o.inserted,[])}
 assert.equal(await countTrialStarted(page,fresh,{admin:()=>{throw Error('down')},now:()=>new Date('2026-12-28T09:00:00Z'),log:()=>{}}),'failed','the trial opens all the same');
 // Real case (second review, 28 Dec. 2026): the confirmation link makes the page ask twice at the same instant, with the same answer.
 const two=base(),seen=new Set<unknown>();const admin=two.deps.admin() as unknown as {rpc:(fn:string,a:Record<string,unknown>)=>Promise<unknown>};
 const once={...two.deps,admin:()=>({...admin,rpc:async(_:string,a:Record<string,unknown>)=>{const again=seen.has(a.p_key);seen.add(a.p_key);assert.equal(a.p_limit,1);assert.ok(!String(a.p_key).includes(fresh));return {data:{allowed:!again,retry_after:0},error:null}}}) as never};
 assert.deepEqual((await Promise.all([countTrialStarted(page,fresh,once),countTrialStarted(page,fresh,once)])).sort(),['limited','recorded']);assert.equal(two.inserted.length,1);
 assert.equal(await countTrialStarted(page,'2027-01-04T09:00:00.121Z',once),'recorded','another trial, a millisecond later');
 const route=read('app/api/v1/[...path]/route.ts'),at=route.indexOf("if(id==='activate-trial'"),count=route.indexOf('await countTrialStarted(',at);
 assert.ok(count>route.indexOf("throw Error('DATABASE_REQUEST_FAILED')",at)&&count<route.indexOf('return json(data,201)',at),'only after the database opened it');
 assert.match(read('next.config.ts'),/'Referrer-Policy',value:'strict-origin-when-cross-origin'/,'our own requests say the page they come from');
});
test('the cockpit — the administrator only',async()=>{
 const counted=(n:Record<string,number>)=>({from:()=>({select:()=>{let kind='';const c={eq:(_:string,v:string)=>{kind=v;return c},gte:()=>c,then:(r:(v:unknown)=>void)=>r({count:n[kind]??0,error:null})};return c}})});
 const n={'public.dep_page_viewed':80,'public.dep_map_clicked':20,'public.dep_map_clicked_client':3,'public.dep_trial_started':1};
 assert.deepEqual(await readPublicCounts(counted(n) as never,30,new Date()),{dep_page_viewed:80,dep_map_clicked:20,dep_map_clicked_client:3,dep_trial_started:1});
 let asked=0;const json=(v:unknown,status=200)=>new Response(JSON.stringify(v),{status}),ask=(db:unknown,days='30')=>handleCockpit(new Request(`https://x/api/v1/cockpit/department-pages?days=${days}`),['cockpit','department-pages'],db as never,json,
  {publicCounts:async d=>{asked++;return readPublicCounts(counted(n) as never,d,new Date())}});
 const ok=await ask({rpc:async()=>({data:[],error:null})});
 assert.deepEqual(await ok!.json(),{days:30,dep_page_viewed:80,dep_map_clicked:20,dep_map_clicked_client:3,dep_trial_started:1});
 assert.equal((await ask({rpc:async()=>({data:null,error:{message:'Admin access required',code:'42501'}})}))!.status,403);
 assert.equal(asked,1,'nothing is counted for anyone else');
 assert.equal((await ask({},'12'))!.status,422);
 assert.deepEqual(departmentPageLines({days:30,dep_page_viewed:80,dep_map_clicked:20,dep_map_clicked_client:3,dep_trial_started:1}).map(l=>[l.value,l.detail]),[['80','sur 30 jours'],['20','25 % des visites'],['3','comptés à part'],['1','5 % des clics']]);
 assert.deepEqual(departmentPageLines({days:7,dep_page_viewed:0,dep_map_clicked:0,dep_map_clicked_client:0,dep_trial_started:0}).map(l=>l.detail),['sur 7 jours','aucune visite sur la période','comptés à part','aucun clic sur la période']);
});
// Owner request (28 Dec. 2026): « confirme que ces comptes n'apparaissent jamais dans l'activité d'un projet ou d'un client ».
test('the counts are never the activity of a project or of a client',async()=>{
 // A project: the history of a company asks for the lines of that company only, and a count names none (prospect_id null, above).
 assert.match(read('app/api/v1/[...path]/route.ts'),/resource==='events'&&request\.method==='GET'\)\{const pid=[^;]+;return json\(await checked\(db\.from\('events'\)\.select\('\*'\)\.eq\('prospect_id',pid\?\?''\)/);
 // The cockpit: the administrator's own line and sheet are read again without them; a client's line is not touched.
 const own='00000000-0000-4000-8000-0000000000a1',client='00000000-0000-4000-8000-0000000000c1',json=(v:unknown,status=200)=>new Response(JSON.stringify(v),{status});const asked:unknown[][]=[];
 const db={rpc:async(fn:string,a:{p_org?:string})=>({error:null,data:fn==='admin_clients'?{total:2,clients:[{id:own,plan:'INTERNAL',last_activity:'2026-12-28T00:00:00Z'},{id:client,plan:'PRO',last_activity:'2026-12-20T08:00:00Z'}]}
   :{organization:{id:a.p_org},billing:null,entitlement:{plan:a.p_org===own?'INTERNAL':'PRO'},usage:{last_activity:'2026-12-28T00:00:00Z'}}}),
  from:(t:string)=>{const c:Record<string,unknown>={};for(const k of ['select','eq','not','order','limit'])c[k]=(...x:unknown[])=>{asked.push([t,k,...x]);return c};c.maybeSingle=async()=>({data:{created_at:'2026-12-22T07:00:00Z'}});return c}};
 const get=async(...path:string[])=>(await handleCockpit(new Request(`https://x/api/v1/cockpit/${path.join('/')}`),['cockpit',...path],db as never,json,{}))!.json() as Promise<any>;
 assert.deepEqual((await get('clients')).clients.map((c:{last_activity:string})=>c.last_activity),['2026-12-22T07:00:00Z','2026-12-20T08:00:00Z']);
 assert.ok(asked.some(a=>a.join()==='events,not,kind,like,public.%')&&asked.some(a=>a.join()===`events,eq,organization_id,${own}`)&&!asked.some(a=>a.includes(client)));
 assert.equal((await get('clients',own)).usage.last_activity,'2026-12-22T07:00:00Z');assert.equal((await get('clients',client)).usage.last_activity,'2026-12-28T00:00:00Z');
 // The other figures of the cockpit count named kinds or an account (actor): a count has neither.
 for(const f of ['071_measure_test_accounts','077_target_total_demo_audit'])for(const m of read(`db/migrations/${f}.sql`).matchAll(/from public\.events e where ([^;)]+)/g))assert.match(m[1]!,/e\.kind='product\.|e\.kind in \('product\.|e\.actor_id=/,f);
});
