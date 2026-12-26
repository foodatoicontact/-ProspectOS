// Guard — PR B1, « Joindre le décideur » (owner decisions, 5 Dec. 2026):
// - the executives and the head office are read LIVE from the register and never stored (no table, no cache, no log, no
//   browser storage); the « décideur » observation keeps its proof without any name;
// - only for a company that may be prospected: public data, active, a legal person, no opposition (unknown → nothing);
// - LinkedIn: a people-search address built in the browser and opened by the person — ProspectOS never calls LinkedIn;
// - the draft (a digital message) carries the STOP line and the source sentence; the letter carries the written objection
//   mention and NO STOP line (Owner decision, 5 Dec. 2026);
// - nothing is ever sent.
import test from 'node:test';
import assert from 'node:assert/strict';
import {readFileSync} from 'node:fs';
import {contactSheetOf,handleContactSheet,CONTACT_PEOPLE_MAX} from '../src/contact/contact-api.ts';
import {letterText,letterReady,linkedinSearchUrl,latestBodaccDate,LETTER_MENTION,SENDER_PLACEHOLDER,personName,type ContactSheet} from '../src/contact/contact-sheet.ts';
import {composeRuleBased,registrySourceSentence,withRegistrySource,OPT_OUT_LINE} from '../src/outreach/compose.ts';
import {DEFAULT_STYLE_PROFILE} from '../src/outreach/style.ts';
import {registryObservations,type SireneCompany} from '../src/discovery/public-records.ts';

const read=(p:string)=>readFileSync(new URL(p,import.meta.url),'utf8');
const ID='30000000-0000-4000-8000-000000000003';
const COMPANY={siren:'552100554',nom_complet:'GARAGE DU PORT',nom_raison_sociale:'GARAGE DU PORT',statut_diffusion:'O',opposition_diffusion_commerciale:false,etat_administratif:'A',
 nature_juridique:'5710',complements:{est_entrepreneur_individuel:false},siege:{adresse:'12 RUE DU PORT 33000 BORDEAUX',libelle_commune:'BORDEAUX',departement:'33'},
 dirigeants:[
  {type_dirigeant:'personne physique',nom:'MARTIN',prenoms:'JEAN PIERRE',qualite:'Directeur général',date_de_naissance:'1970-01'},
  {type_dirigeant:'personne morale',nom:null,prenoms:null,qualite:'Commissaire aux comptes titulaire'},
  {type_dirigeant:'personne physique',nom:'DUPONT-LEROY',prenoms:'ANNE',qualite:'Président',date_de_naissance:'1975-05'},
  {type_dirigeant:'personne physique',nom:'DURAND',prenoms:'PAUL',qualite:'Administrateur'},
  {type_dirigeant:'personne physique',nom:'BLANC',prenoms:'LUC',qualite:'Gérant'},
  {type_dirigeant:'personne physique',nom:'NOIR',prenoms:'EVE',qualite:'Directrice'},
 ]} as unknown as SireneCompany;
const variant=(o:Record<string,unknown>)=>({...COMPANY,...o}) as unknown as SireneCompany;

test('the sheet: natural persons in office, highest first, at most 3, never a date of birth; the head office address',()=>{
 const r=contactSheetOf(COMPANY);assert.ok(r.ok);
 assert.deepEqual(r.sheet.people,[{first_names:'ANNE',last_name:'DUPONT-LEROY',role:'Président'},{first_names:'LUC',last_name:'BLANC',role:'Gérant'},{first_names:'JEAN PIERRE',last_name:'MARTIN',role:'Directeur général'}]);
 assert.equal(r.sheet.people.length,CONTACT_PEOPLE_MAX);
 assert.doesNotMatch(JSON.stringify(r.sheet),/1970|1975|naissance|Commissaire|Administrateur/);
 assert.equal(r.sheet.address,'12 RUE DU PORT 33000 BORDEAUX');
 assert.equal(r.sheet.source_url,'https://annuaire-entreprises.data.gouv.fr/entreprise/552100554');
 assert.equal(personName(r.sheet.people[0]),'Anne Dupont-Leroy');
});

test('the sheet: refused for a company that may not be prospected — opposed, unknown, non-diffusible, closed, sole trader',()=>{
 const reason=(c:SireneCompany)=>{const r=contactSheetOf(c);return r.ok?'OK':r.reason};
 assert.equal(reason(variant({opposition_diffusion_commerciale:true})),'OPPOSED');
 assert.equal(reason(variant({statut_diffusion:'P'})),'OPPOSED');
 assert.equal(reason(variant({opposition_diffusion_commerciale:undefined})),'CONSENT_UNKNOWN');
 assert.equal(reason(variant({statut_diffusion:'N'})),'NOT_PROSPECTABLE');
 assert.equal(reason(variant({etat_administratif:'C'})),'NOT_PROSPECTABLE');
 assert.equal(reason(variant({nature_juridique:'1000'})),'NOT_PROSPECTABLE');
 assert.equal(reason(variant({complements:{est_entrepreneur_individuel:true}})),'NOT_PROSPECTABLE');
});

function harness(o:{prospect?:Record<string,unknown>|null;company?:unknown;status?:number}={}){
 const fetched:string[]=[],rpcs:unknown[][]=[],cache:unknown[][]=[],logs:Record<string,unknown>[]=[],tables:string[]=[];
 const db:any={from:(t:string)=>{tables.push(t);const q:any={select:()=>q,eq:()=>q,maybeSingle:async()=>({data:o.prospect===undefined?{id:ID,siren:'552100554',registry_opposition_at:null}:o.prospect,error:null})};return q},
  rpc:async(...a:unknown[])=>{rpcs.push(a);return {data:{opposed:true},error:null}}};
 const fetch=(async(url:URL|string)=>{fetched.push(String(url));const body=JSON.stringify({results:o.company===undefined?[COMPANY]:o.company===null?[]:[o.company]});
  return new Response(body,{status:o.status??200,headers:{'content-type':'application/json'}})}) as typeof globalThis.fetch;
 const json=(v:unknown,status=200)=>Response.json(v,{status});
 const call=()=>handleContactSheet(new Request(`https://x/api/v1/prospects/${ID}/contact`),['prospects',ID,'contact'],db,json,{fetch,writeCompanyCache:async rows=>{cache.push(rows)},log:e=>logs.push(e)});
 return {call,fetched,rpcs,cache,logs,tables};
}

test('route: the register read live by the record\'s SIREN; nothing written; the log holds no name and no address',async()=>{
 const h=harness();const res=await h.call();assert.ok(res);assert.equal(res.status,200);
 const body=await res.json() as ContactSheet;assert.equal(body.people[0].last_name,'DUPONT-LEROY');
 assert.deepEqual(h.fetched.map(u=>new URL(u).host),['recherche-entreprises.api.gouv.fr']);
 assert.equal(new URL(h.fetched[0]).searchParams.get('q'),'552100554');
 assert.deepEqual(h.tables,['prospects']);assert.equal(h.rpcs.length,0);assert.equal(h.cache.length,0,'a readable company writes nothing, not even the cache');
 assert.deepEqual(h.logs,[{component:'contact_sheet',outcome:'OK',people:3}]);
 assert.doesNotMatch(JSON.stringify(h.logs),/DUPONT|MARTIN|BLANC|RUE|BORDEAUX/);
});

test('route: a record marked opposed, or without SIREN, is refused before any register call',async()=>{
 let h=harness({prospect:{id:ID,siren:'552100554',registry_opposition_at:'2026-12-05T10:00:00Z'}});let res=(await h.call())!;
 assert.equal(res.status,409);assert.equal((await res.json() as {code:string}).code,'REGISTRY_OPPOSITION');assert.equal(h.fetched.length,0);
 h=harness({prospect:{id:ID,siren:null,registry_opposition_at:null}});res=(await h.call())!;
 assert.equal(res.status,409);assert.equal((await res.json() as {code:string}).code,'REGISTRY_IDENTITY_REQUIRED');assert.equal(h.fetched.length,0);
 h=harness({prospect:null});assert.equal((await h.call())!.status,404);
});

test('route: found opposed live → refused, and the record is marked (server-written cache, member\'s own call)',async()=>{
 const h=harness({company:variant({opposition_diffusion_commerciale:true})});const res=(await h.call())!;
 assert.equal(res.status,409);const body=await res.json() as Record<string,unknown>;assert.equal(body.code,'REGISTRY_OPPOSITION');assert.equal(body.people,undefined);
 assert.equal(h.cache.length,1);assert.deepEqual(h.rpcs,[['sync_registry_opposition',{p_prospect_id:ID,p_siren:'552100554'}]]);
 assert.doesNotMatch(JSON.stringify(h.cache),/DUPONT|MARTIN|RUE DU PORT/,'the cache row holds no person and no address');
});

test('route: excluded, unknown, unavailable, not found → no sheet',async()=>{
 for(const [company,status,code] of [[variant({nature_juridique:'1000'}),409,'NOT_PROSPECTABLE'],[variant({opposition_diffusion_commerciale:undefined}),503,'CONSENT_UNKNOWN'],[null,404,'COMPANY_NOT_FOUND']] as const){
  const h=harness({company});const res=(await h.call())!;assert.equal(res.status,status);assert.equal((await res.json() as {code:string}).code,code);
 }
 const h=harness({status:500});const res=(await h.call())!;assert.equal(res.status,503);
});

test('LinkedIn: a people search, never a profile, never fetched — built from the first given name, the name and the company',()=>{
 const u=new URL(linkedinSearchUrl({first_names:'JEAN PIERRE',last_name:'MARTIN',role:'Gérant'},'GARAGE DU PORT'));
 assert.equal(u.origin+u.pathname,'https://www.linkedin.com/search/results/people/');
 assert.equal(u.searchParams.get('keywords'),'Jean Martin GARAGE DU PORT');
 for(const f of ['../src/contact/contact-api.ts','../src/discovery/public-records.ts','../src/discovery/public-records-api.ts'])assert.doesNotMatch(read(f),/linkedin/i,f);
});

const SHEET:ContactSheet={siren:'552100554',name:'GARAGE DU PORT',address:'12 RUE DU PORT 33000 BORDEAUX',people:[{first_names:'ANNE',last_name:'DUPONT-LEROY',role:'Président'}],source_url:'https://annuaire-entreprises.data.gouv.fr/entreprise/552100554'};
// Owner decision (5 Dec. 2026): the STOP line is for digital messages only (e-mail, LinkedIn); the letter keeps the written
// objection mention « Vous pouvez vous opposer à tout nouveau courrier en écrivant à [adresse de l'expéditeur] ».
test('letter: recipient from the register, the draft as body without its STOP line, always the written objection mention',()=>{
 const body=`Bonjour,\n\nJe vous écris au sujet de votre activité.\n\n${OPT_OUT_LINE.fr.vous}`;
 const sender='Kevin Exemple\n3 place du Marché\n31000 Toulouse';
 const t=letterText({sheet:SHEET,person:SHEET.people[0],sender,body,locale:'fr',date:new Date('2026-12-05T10:00:00Z')});
 assert.ok(t.startsWith('Kevin Exemple\n3 place du Marché\n31000 Toulouse\n\nGARAGE DU PORT\nÀ l’attention de Anne Dupont-Leroy, Président\n12 RUE DU PORT 33000 BORDEAUX\n\nLe 5 décembre 2026'),t);
 assert.ok(!/STOP/.test(t),'no STOP line in a letter');assert.ok(t.includes('Je vous écris au sujet de votre activité.\n\nVos coordonnées proviennent'),t);
 assert.ok(t.endsWith(LETTER_MENTION.fr('Kevin Exemple, 3 place du Marché, 31000 Toulouse')));
 assert.equal(LETTER_MENTION.fr('X'),'Vos coordonnées proviennent du registre public des entreprises. Vous pouvez vous opposer à tout nouveau courrier en écrivant à X.');
 const none=letterText({sheet:SHEET,person:null,sender:'',body,locale:'fr',date:new Date()});
 assert.ok(none.endsWith(LETTER_MENTION.fr(SENDER_PLACEHOLDER.fr)));assert.doesNotMatch(none,/Dupont/i,'no person chosen → the company only');
 assert.equal(letterReady('',body),false);assert.equal(letterReady('abc',body),false);assert.equal(letterReady(sender,''),false);assert.equal(letterReady(sender,body),true);
 const en=letterText({sheet:SHEET,person:null,sender,body:`Hello,\n\nText.\n\n${OPT_OUT_LINE.en.vous}`,locale:'en',date:new Date()});
 assert.ok(!/STOP/.test(en)&&en.endsWith(LETTER_MENTION.en('Kevin Exemple, 3 place du Marché, 31000 Toulouse')));
});

const BASE={name:'GARAGE DU PORT',offer:'Nous entretenons les flottes de véhicules des entreprises.',criteria:[{key:'icp',label:'Cible',weight:100}],evidence:[],signals:[],profile:null,publicContent:[],now:new Date('2026-12-05T10:00:00Z')};
test('draft: a company identified in the register is told the source (with the BODACC date), right before the STOP line',()=>{
 const t=composeRuleBased({...BASE,locale:'fr',optOut:true,registrySource:{bodacc_date:'2026-11-20'}}).text;
 const src='J’ai trouvé votre entreprise au registre public des entreprises (annonce BODACC du 20 novembre 2026).';
 assert.ok(t.endsWith(`${src}\n\n${OPT_OUT_LINE.fr.vous}`),t);
 assert.ok(composeRuleBased({...BASE,locale:'fr',optOut:true,registrySource:{bodacc_date:null}}).text.includes('J’ai trouvé votre entreprise au registre public des entreprises.\n\n'));
 assert.ok(composeRuleBased({...BASE,locale:'fr',optOut:true,registrySource:{bodacc_date:null},style:{...DEFAULT_STYLE_PROFILE,address_mode:'tu'}}).text.includes('J’ai trouvé ton entreprise'));
 assert.ok(composeRuleBased({...BASE,locale:'en',optOut:true,registrySource:{bodacc_date:'2026-11-20'}}).text.endsWith(`I found your company in the public business register (BODACC notice of 20 November 2026).\n\n${OPT_OUT_LINE.en.vous}`));
 assert.doesNotMatch(composeRuleBased({...BASE,locale:'fr',optOut:true}).text,/registre public/,'a company found elsewhere: no register sentence');
 for(const max of [300,500])assert.ok(composeRuleBased({...BASE,locale:'fr',optOut:true,registrySource:{bodacc_date:'2026-11-20'},style:{...DEFAULT_STYLE_PROFILE,max_chars:max}}).text.length<=max,String(max));
 const ai='Bonjour,\n\nTexte.\n\n'+OPT_OUT_LINE.fr.vous;const line=registrySourceSentence('fr','vous',null);
 assert.equal(withRegistrySource(ai,line),`Bonjour,\n\nTexte.\n\n${line}\n\n${OPT_OUT_LINE.fr.vous}`);assert.equal(withRegistrySource(withRegistrySource(ai,line),line),withRegistrySource(ai,line));
});

test('draft: the latest official BODACC notice among the signals; other hosts ignored',()=>{
 assert.equal(latestBodaccDate([{source_url:'https://www.bodacc.fr/a',event_date:'2026-10-01'},{source_url:'https://www.bodacc.fr/b',event_date:null,published_at:'2026-11-03T08:00:00Z'},{source_url:'https://evil.example/bodacc.fr',event_date:'2026-12-01'}]),'2026-11-03');
 assert.equal(latestBodaccDate([]),null);
});

test('observations: the « décideur » proof without any name',()=>{
 const obs=registryObservations(COMPANY,{rows:[],url:'https://x'},[{key:'dm',label:'Dirigeant joignable (décideur)',weight:10}],new Date('2026-12-05T10:00:00Z'));
 const dm=obs.filter(o=>o.observation_type.startsWith('REGISTRY_EXECUTIVE'));
 assert.equal(dm.length,1);assert.equal(dm[0].source_excerpt,'Dirigeant personne physique inscrit au registre (Président)');
 assert.doesNotMatch(JSON.stringify(obs),/DUPONT|MARTIN|BLANC|ANNE|JEAN/);
});

test('wiring: no storage, no sending; GET only; the record hides the block when opposed; the route passes the source',()=>{
 const api=read('../src/contact/contact-api.ts');
 assert.doesNotMatch(api,/\.(insert|update|upsert|delete)\(/,'the sheet is never written');
 assert.match(api,/request\.method!=='GET'/);
 const ui=read('../src/ui/v2/prospects/ContactSheet.tsx');
 assert.doesNotMatch(ui,/localStorage|sessionStorage|indexedDB|document\.cookie|mailto:|fetch\(/,'nothing kept in the browser, nothing sent from it');
 for(const k of ['contact_sheet_viewed','linkedin_search_opened','letter_copied','letter_printed'])assert.match(ui,new RegExp(`data-product-event="${k}"`),k);
 // Owner decision (5 Dec. 2026, PR D1): hidden too while the company is not identified (no SIREN).
 // Owner request (25 Dec. 2026): a company that refused has its own record, without any contact tool (tests/opposed-never-listed.test.ts renders it).
 assert.match(read('../src/ui/v2/prospects/ProspectsV2.tsx'),/\{!unidentified&&r\.contact\}/);
 assert.match(read('../src/ui/v2/prospects/ProspectsV2.tsx'),/isRegistryOpposed\(p\.record\.prospect\)\?<ApartRecord /);
 const route=read('../app/api/v1/[...path]/route.ts');
 assert.match(route,/const contactResponse=await handleContactSheet\(request,path,db,json,/);
 assert.match(route,/const registrySource=typeof p\.siren==='string'&&\/\^\\d\{9\}\$\/\.test\(p\.siren\)\?/,'only for a company identified in the register');
 assert.match(route,/if\(ai&&registrySource\)ai=\{\.\.\.ai,text:withRegistrySource\(ai\.text,/,'an AI text gets the same source line');
 assert.match(read('../app/page.tsx'),/contact:mode==='live'&&\(current as \{siren\?:string\|null\}\)\.siren\?<v2\.ContactSheet /);
});
