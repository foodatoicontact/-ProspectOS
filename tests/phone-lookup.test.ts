// Guard — PR B2, « Afficher le téléphone » (owner decisions, 5 Dec. 2026):
// - on the person's click only (GET prospects/:id/phone), never when a record opens;
// - time 1: the company's OWN site only (its domain, 3 pages at most), `tel:` links and JSON-LD `telephone`;
// - same company and same place before any number is shown, else « aucun numéro sûr trouvé »;
// - a mobile published by the company on its own site is shown with « Numéro publié par l'entreprise sur son site »;
//   never for a sole trader nor an opposed company (refused before any reading);
// - only a number SHOWN is counted (20 a day on a trial, 100 for a subscriber, decided by the database — migration 064);
// - nothing stored (no table, no log, no browser storage) but Google's place ID; Google OFF without its key;
// - Google: a platform-wide daily ceiling (default 30), « téléphone indisponible pour aujourd'hui » beyond it;
// - measured as found (by source) or not found, never with the number.
import test from 'node:test';
import assert from 'node:assert/strict';
import {readFileSync} from 'node:fs';
import {normalizeFrenchPhone,phonesOf,companyPages,sameCompany,lookupSitePhone,displayPhone,type PageFetcher} from '../src/contact/phone.ts';
import {googlePlacesConfig,lookupGooglePhone,placeMatches,DEFAULT_DAILY_MAX,type GoogleDeps} from '../src/contact/google-places.ts';
import {handlePhone,type PhoneDeps} from '../src/contact/phone-api.ts';
import type {SireneCompany} from '../src/discovery/public-records.ts';

const read=(p:string)=>readFileSync(new URL(p,import.meta.url),'utf8');
const ID='30000000-0000-4000-8000-000000000003',PROJECT='20000000-0000-4000-8000-000000000002';
const COMPANY={siren:'552100554',nom_complet:'GARAGE DU PORT',nom_raison_sociale:'GARAGE DU PORT',statut_diffusion:'O',opposition_diffusion_commerciale:false,etat_administratif:'A',
 nature_juridique:'5710',complements:{est_entrepreneur_individuel:false},date_creation:'2010-03-01',
 siege:{adresse:'12 RUE DU PORT 33000 BORDEAUX',libelle_commune:'BORDEAUX',code_postal:'33000',departement:'33'}} as unknown as SireneCompany;
const variant=(o:Record<string,unknown>)=>({...COMPANY,...o}) as unknown as SireneCompany;

test('numbers: French only, normalized; premium 089x and foreign refused',()=>{
 for(const [raw,want] of [['01 23 45 67 89','0123456789'],['+33 (0)1 23 45 67 89','0123456789'],['0033123456789','0123456789'],['06.12.34.56.78','0612345678'],
  ['0899 123 456','null'],['08 90 12 34 56','null'],['+44 20 7946 0958','null'],['123','null']] as const)assert.equal(String(normalizeFrenchPhone(raw)),want,raw);
 assert.equal(displayPhone('0123456789'),'01 23 45 67 89');
});

test('numbers: JSON-LD telephone (never a Person\'s) and tel: links, counted',()=>{
 const html=`<script type="application/ld+json">{"@type":"LocalBusiness","telephone":"+33 5 56 00 00 01","founder":{"@type":"Person","telephone":"06 99 99 99 99"}}</script>
  <a href="tel:0556000002">x</a><a href="tel:05.56.00.00.02">y</a><a href="tel:+33556000003">z</a>`;
 const f=phonesOf(html);
 assert.deepEqual(f.structured,['0556000001']);assert.deepEqual([...f.links],[['0556000002',2],['0556000003',1]]);
});

test('pages: the contact and legal pages of the same host only; a privacy page is not the legal notice',()=>{
 const html=`<a href="/contact">Contactez-nous</a><a href="https://evil.example/contact">Contact</a><a href="/politique-de-confidentialite">Mentions légales</a><a href="/mentions-legales">Mentions légales</a>`;
 assert.deepEqual(companyPages(html,'https://www.garage.fr/'),['https://www.garage.fr/contact','https://www.garage.fr/mentions-legales']);
});

test('same company: the SIREN, or the name AND the head office\'s town or postal code',()=>{
 assert.ok(sameCompany(['<p>RCS Bordeaux 552 100 554</p>'],COMPANY));
 assert.ok(sameCompany(['<h1>Garage du Port</h1><p>Bordeaux</p>'],COMPANY));
 assert.ok(sameCompany(['<h1>Garage du Port</h1><p>33000</p>'],COMPANY));
 assert.ok(!sameCompany(['<h1>Garage du Port</h1><p>Lyon</p>'],COMPANY),'a namesake elsewhere');
 assert.ok(!sameCompany(['<p>Bordeaux 33000</p>'],COMPANY),'the town alone');
});

const site=(pages:Record<string,string>):{fetch:PageFetcher;asked:string[];policies:unknown[]}=>{const asked:string[]=[],policies:unknown[]=[];
 return {asked,policies,fetch:async(url,policy)=>{asked.push(url);policies.push(policy);const html=pages[url];if(html===undefined)throw Error('unreadable');return {url,html}}}};
test('site lookup: the company\'s own domain, 3 pages at most, the identity checked before any number',async()=>{
 const s=site({'https://www.garage.fr/':'<h1>Garage du Port</h1><a href="/contact">Contact</a><a href="/mentions-legales">Mentions légales</a><a href="tel:0556000002">Appeler</a>',
  'https://www.garage.fr/contact':'<a href="tel:0612345678">Mobile</a>','https://www.garage.fr/mentions-legales':'<p>Siège : 33000 Bordeaux</p>'});
 const r=await lookupSitePhone('https://www.garage.fr/',COMPANY,s.fetch);
 assert.equal(r.status,'FOUND');assert.ok(r.status==='FOUND');
 assert.deepEqual(r.phones.map(p=>[p.number,p.mobile]),[['0556000002',false],['0612345678',true]]);
 assert.ok(s.asked.length<=3);assert.deepEqual(s.policies[0],{allowedHosts:['garage.fr','www.garage.fr'],registrableDomain:'garage.fr'});
 const nameless=site({'https://x.fr/':'<a href="tel:0556000002">x</a><p>Bordeaux</p>'});
 assert.deepEqual(await lookupSitePhone('https://x.fr/',COMPANY,nameless.fetch),{status:'NOT_FOUND',reason:'IDENTITY_UNCONFIRMED'});
 assert.deepEqual(await lookupSitePhone(null,COMPANY,nameless.fetch),{status:'NOT_FOUND',reason:'NO_WEBSITE'});
 assert.deepEqual(await lookupSitePhone('https://down.fr/',COMPANY,site({}).fetch),{status:'NOT_FOUND',reason:'UNREADABLE'});
 assert.deepEqual(await lookupSitePhone('https://x.fr/',COMPANY,site({'https://x.fr/':'<h1>Garage du Port</h1> 33000'}).fetch),{status:'NOT_FOUND',reason:'NO_NUMBER'});
});

test('Google: off without its key (no error); ceiling 30 by default, configurable',()=>{
 assert.equal(googlePlacesConfig({}),null);assert.equal(googlePlacesConfig({GOOGLE_PLACES_API_KEY:'  '}),null);
 assert.deepEqual(googlePlacesConfig({GOOGLE_PLACES_API_KEY:'k'}),{key:'k',dailyMax:DEFAULT_DAILY_MAX});assert.equal(DEFAULT_DAILY_MAX,30);
 assert.equal(googlePlacesConfig({GOOGLE_PLACES_API_KEY:'k',GOOGLE_PLACES_DAILY_MAX:'12'})!.dailyMax,12);
 assert.equal(googlePlacesConfig({GOOGLE_PLACES_API_KEY:'k',GOOGLE_PLACES_DAILY_MAX:'abc'})!.dailyMax,30);
});

function google(o:{take?:boolean;places?:unknown[];known?:string|null}={}){
 const calls:string[]=[],saved:string[][]=[];
 const d:GoogleDeps={config:{key:'k',dailyMax:30},take:async()=>o.take??true,placeId:{get:async()=>o.known??null,set:async(s,i)=>{saved.push([s,i])}},
  fetch:(async(url:string|URL)=>{calls.push(String(url));return Response.json({places:o.places??[]})}) as typeof fetch};
 return {d,calls,saved};
}
const PLACE={id:'ChIJ1',displayName:{text:'Garage du Port'},nationalPhoneNumber:'05 56 00 00 09',googleMapsUri:'https://maps.google.com/?cid=1',addressComponents:[{longText:'33000',types:['postal_code']}]};
test('Google: same name and same postal code; the place ID kept, never the number; no mobile; ceiling → CAPPED',async()=>{
 assert.ok(placeMatches(PLACE,COMPANY));assert.ok(!placeMatches({...PLACE,addressComponents:[{longText:'69001',types:['postal_code']}]},COMPANY));
 assert.ok(!placeMatches({...PLACE,displayName:{text:'Boulangerie'}},COMPANY));
 let g=google({places:[PLACE]});const r=await lookupGooglePhone(COMPANY,g.d);
 assert.deepEqual(r,{status:'FOUND',phone:{number:'0556000009',display:'05 56 00 00 09',mobile:false,source_url:'https://maps.google.com/?cid=1'}});
 assert.deepEqual(g.saved,[['552100554','ChIJ1']]);assert.equal(g.calls[0],'https://places.googleapis.com/v1/places:searchText');
 g=google({places:[{...PLACE,nationalPhoneNumber:'06 12 34 56 78'}]});assert.deepEqual(await lookupGooglePhone(COMPANY,g.d),{status:'NOT_FOUND'});
 g=google({take:false,places:[PLACE]});assert.deepEqual(await lookupGooglePhone(COMPANY,g.d),{status:'CAPPED'});assert.equal(g.calls.length,0,'no call over the ceiling');
});

function harness(o:{prospect?:Record<string,unknown>|null;company?:unknown;used?:number;limit?:number;allowed?:boolean;pages?:Record<string,string>;google?:GoogleDeps|null}={}){
 const rpcs:string[]=[],logs:Record<string,unknown>[]=[],events:string[]=[],registry:string[]=[];
 const db:any={from:()=>{const q:any={select:()=>q,eq:()=>q,maybeSingle:async()=>({data:o.prospect===undefined?{id:ID,project_id:PROJECT,siren:'552100554',website:'https://www.garage.fr/',registry_opposition_at:null}:o.prospect,error:null})};return q},
  rpc:async(fn:string)=>{rpcs.push(fn);if(fn==='phone_quota_status')return {data:{limit:o.limit??20,used:o.used??0},error:null};
   if(fn==='phone_quota_consume')return {data:{allowed:o.allowed??true,limit:o.limit??20,used:(o.used??0)+1},error:null};return {data:{opposed:true},error:null}}};
 const fetch=(async(url:URL|string)=>{registry.push(String(url));return Response.json({results:[o.company===undefined?COMPANY:o.company]})}) as typeof globalThis.fetch;
 const pages=site(o.pages??{'https://www.garage.fr/':'<h1>Garage du Port</h1><p>33000 Bordeaux</p><a href="tel:0556000002">x</a>'});
 const deps:PhoneDeps={fetchPage:pages.fetch,fetch,google:o.google??null,writeCompanyCache:async()=>{},event:async k=>{events.push(k)},log:e=>logs.push(e),now:()=>new Date('2026-12-05T10:00:00Z')};
 const call=()=>handlePhone(new Request(`https://x/api/v1/prospects/${ID}/phone`),['prospects',ID,'phone'],db,(v:unknown,status=200)=>Response.json(v,{status}),deps);
 return {call,rpcs,logs,events,registry,pages};
}
test('route: a number shown is counted and measured; the log and the event never carry it',async()=>{
 const h=harness();const res=(await h.call())!;assert.equal(res.status,200);
 const body=await res.json() as {status:string;source:string;phones:{number:string}[];quota:unknown};
 assert.equal(body.status,'FOUND');assert.equal(body.source,'site');assert.equal(body.phones[0].number,'0556000002');assert.deepEqual(body.quota,{limit:20,used:1});
 assert.deepEqual(h.rpcs,['phone_quota_status','phone_quota_consume']);assert.deepEqual(h.events,['phone_found_site']);
 assert.doesNotMatch(JSON.stringify(h.logs),/0556|05 56/);
});
test('route: no number → nothing counted, the reason and the other ways (address, creation age)',async()=>{
 const h=harness({pages:{'https://www.garage.fr/':'<h1>Garage du Port</h1><p>33000 Bordeaux</p>'},company:variant({date_creation:'2026-11-25'})});
 const body=await (await h.call())!.json() as Record<string,unknown>;
 assert.deepEqual(body,{status:'NOT_FOUND',reason:'NO_NUMBER',created_days:10,address:'12 RUE DU PORT 33000 BORDEAUX'});
 assert.ok(!h.rpcs.includes('phone_quota_consume'),'a click without a number costs nothing');assert.deepEqual(h.events,['phone_not_found']);
});
test('route: refused before any reading — opposed record, no SIREN, quota reached; sole trader / opposed live → no site read',async()=>{
 let h=harness({prospect:{id:ID,project_id:PROJECT,siren:'552100554',website:'https://www.garage.fr/',registry_opposition_at:'2026-12-05T09:00:00Z'}});
 assert.equal((await h.call())!.status,409);assert.equal(h.registry.length+h.pages.asked.length+h.rpcs.length,0);
 h=harness({prospect:{id:ID,project_id:PROJECT,siren:null,website:'https://www.garage.fr/',registry_opposition_at:null}});assert.equal((await h.call())!.status,409);assert.equal(h.registry.length,0);
 h=harness({used:20,limit:20});const capped=(await h.call())!;assert.equal(capped.status,429);assert.equal((await capped.json() as {code:string}).code,'PHONE_QUOTA_REACHED');assert.equal(h.registry.length,0);
 for(const c of [variant({nature_juridique:'1000'}),variant({complements:{est_entrepreneur_individuel:true}}),variant({opposition_diffusion_commerciale:true}),variant({statut_diffusion:'P'})]){
  h=harness({company:c});const r=(await h.call())!;assert.equal(r.status,409);assert.equal(h.pages.asked.length,0,'no site read');assert.ok(!h.rpcs.includes('phone_quota_consume'));
 }
 h=harness({allowed:false});assert.equal((await h.call())!.status,429,'the last number of the day is not shown past the limit');
});
test('route: Google only when configured, after the site; its ceiling → « indisponible pour aujourd\'hui »',async()=>{
 const empty={'https://www.garage.fr/':'<h1>Garage du Port</h1>'};
 let h=harness({pages:empty,google:google({places:[PLACE]}).d});let body=await (await h.call())!.json() as {status:string;source?:string};
 assert.equal(body.status,'FOUND');assert.equal(body.source,'google');assert.deepEqual(h.events,['phone_found_google']);
 h=harness({pages:empty,google:google({take:false}).d});body=await (await h.call())!.json() as {status:string};assert.equal(body.status,'GOOGLE_CAPPED');
 assert.match(read('../src/ui/v2/prospects/PhoneBlock.tsx'),/capped:'Téléphone indisponible pour aujourd’hui\.'/);
});

test('wiring: GET on click, nothing stored, Google from its key only; the mobile mention; never on open',()=>{
 const api=read('../src/contact/phone-api.ts');assert.match(api,/request\.method!=='GET'/);
 for(const f of ['../src/contact/phone-api.ts','../src/contact/phone.ts','../src/contact/google-places.ts'])assert.doesNotMatch(read(f),/\.(insert|update|delete)\(|localStorage/,f);
 const ui=read('../src/ui/v2/prospects/PhoneBlock.tsx');
 assert.match(ui,/mobile:'Numéro publié par l’entreprise sur son site'/);assert.match(ui,/onClick=\{load\}/);assert.doesNotMatch(ui,/useEffect|localStorage|sessionStorage/,'never on open, never kept');
 const route=read('../app/api/v1/[...path]/route.ts');
 assert.match(route,/const google=googlePlacesConfig\(process\.env\);/);assert.match(route,/google:google\?\{config:google,/);
 assert.match(route,/fetchPage:\(url,policy\)=>safeFetch\(url,\{\.\.\.policy,respectRobots:true,/);
});
