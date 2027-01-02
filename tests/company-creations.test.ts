// Company-creation barometer (src/domain/company-creations.ts, src/components/CompanyCreations.tsx, app/creations-entreprises),
// for every French department and region:
// totals only, a fixed register host, bounded answers, an error rather than a page of zeros, and pages that never
// depend on the network at build time.
import test from 'node:test';
import assert from 'node:assert/strict';
import {readFileSync} from 'node:fs';
import {
 BODACC_DATASET,CREATIONS_DEPARTMENTS,CREATIONS_HUB,CREATIONS_REGIONS,CreationsUnavailableError,EXPORT_FIELDS,MIN_COMMUNE_NOTICES,
 addMonths,aggregate,arrondissement,last12Months,classifyActivity,creationsPath,creationsSitemapEntries,departmentBySlug,fetchDepartmentCreations,fetchFranceCreations,fetchRegionCreations,
 creationsTitle,prospectingTitle,fetchRecent,recentCountsUrl,fetchPurchases,getBodaccJson,isPurchase,legalKind,purchasesExportUrl,monthExportUrl,monthlyCountsUrl,monthlySeries,noticeOf,percentChange,regionBySlug,regionOf,reportMonth,slugOf,zoneBySlug,zoneCountsUrl,
} from '../src/domain/company-creations.ts';

const read=(p:string)=>readFileSync(new URL(`../${p}`,import.meta.url),'utf8');
const NOW=new Date('2026-10-31T09:00:00Z');
const PERSON="Immatriculation d'une personne physique suite à création d'un établissement principal";
const COMPANY="Immatriculation d'une personne morale (B, C, D) suite à création d'un établissement principal";
const NO_ACTIVITY="Immatriculation d'une personne morale (B, D) sans activité";
const row=(category:string,activity:string|null,ville:string|null,extra:Record<string,unknown>={})=>({
 ville,acte:JSON.stringify({dateImmatriculation:'2026-09-10',creation:{categorieCreation:category}}),
 listeetablissements:activity===null?null:JSON.stringify({etablissement:{origineFonds:'Création',activite:activity,adresse:{nomVoie:'de Bayard',ville}}}),...extra});

test('zones — the 101 departments and the 13 regions of several departments, unique slugs, hand-written prepositions',()=>{
 assert.equal(CREATIONS_DEPARTMENTS.length,101);
 assert.equal(CREATIONS_REGIONS.length,13,'the five overseas regions have one department each: their department page is the page');
 const slugs=[...CREATIONS_DEPARTMENTS.map(d=>d.slug),...CREATIONS_REGIONS.map(r=>r.slug)];
 assert.equal(new Set(slugs).size,slugs.length,'a slug names one zone only');
 for(const d of CREATIONS_DEPARTMENTS){assert.match(d.slug,/^[a-z0-9]+(?:-[a-z0-9]+)*$/);assert.match(d.in,/^(?:en |à |dans (?:le |la |les |l’))/,d.name);assert.doesNotMatch(d.in,/département/,`${d.name}: preposition written by hand`)}
 for(const r of CREATIONS_REGIONS)assert.match(r.in,/^(?:en |dans (?:le |les ))/,r.name);
 assert.equal(CREATIONS_REGIONS.reduce((s,r)=>s+r.departments.length,0),96,'every metropolitan department belongs to exactly one region page');
 assert.equal(departmentBySlug('haute-garonne')?.in,'en Haute-Garonne');
 assert.equal(departmentBySlug('gers')?.in,'dans le Gers');
 assert.equal(departmentBySlug('paris')?.in,'à Paris');
 assert.equal(departmentBySlug('cote-d-or')?.code,'21');
 assert.equal(departmentBySlug('la-reunion')?.code,'974');
 assert.equal(regionBySlug('ile-de-france')?.departments.length,8);
 assert.equal(regionBySlug('ile-de-france')?.in,'en Île-de-France');
 assert.equal(regionBySlug('la-reunion'),null);
 assert.equal(regionOf(departmentBySlug('paris')!)?.slug,'ile-de-france');
 assert.equal(regionOf(departmentBySlug('mayotte')!),null);
 assert.equal(zoneBySlug('occitanie')?.kind,'region');
 assert.equal(zoneBySlug('tarn')?.kind,'department');
 assert.equal(zoneBySlug('aller'),null);
 assert.equal(zoneBySlug('atlantide'),null,'a zone outside the list is a 404, never a guess');
 assert.equal(slugOf('Provence-Alpes-Côte d’Azur'),'provence-alpes-cote-d-azur');
 assert.equal(creationsPath(departmentBySlug('tarn')!),'creations-entreprises/tarn');
});

test('months — the reported month is the last complete one, across a year boundary',()=>{
 assert.equal(reportMonth(NOW),'2026-09');
 assert.equal(reportMonth(new Date('2026-01-01T00:30:00Z')),'2025-12');
 assert.equal(addMonths('2026-01',-1),'2025-12');
 assert.equal(addMonths('2025-12',1),'2026-01');
 assert.equal(addMonths('2026-09',-12),'2025-09');
 assert.equal(percentChange(120,100),20);
 assert.equal(percentChange(80,100),-20);
 assert.equal(percentChange(5,0),null,'no base, no percentage');
 assert.equal(percentChange(5,null),null);
});

test('12 months — the last 12 complete months of the series, never a partial year',()=>{
 const trend=Array.from({length:13},(_,i)=>({month:addMonths('2025-09',i),count:i+1}));
 assert.deepEqual(last12Months(trend),{total:90,from:'2025-10',to:'2026-09'},'2+3+…+13: the oldest month (sept. 2025) is left out');
 assert.equal(last12Months(trend.slice(2)),null,'11 months are not a year');
 const src=read('src/components/CompanyCreations.tsx');
 assert.match(src,/<dt>Sur les 12 derniers mois<\/dt>/,'a tile on every zone page');
 assert.match(src,/=>\/\^\[aeiouyàâéèêëîïôûüœ\]\/i\.test\(label\)\?`d’\$\{label\}`:`de \$\{label\}`/,'« d’octobre », never « de octobre »');
 assert.match(src,/Combien d’entreprises sont créées chaque année \$\{where\} \?/,'the yearly question people search');
 assert.match(src,/les bilans annuels de l’INSEE et de Bpifrance, qui incluent les micro-entrepreneurs non commerçants, les artisans et les professions libérales, sont plus élevés/,'never presented as the official yearly total');
});

test('activities — deterministic first match, real wordings of the register',()=>{
 const cases:[string,string][]=[
  ['Livraison de repas à domicile à vélo électrique','DELIVERY'],
  ['Coursier à vélo : livraison de repas à vélo.','DELIVERY'],
  ['Livreur non motorisé','DELIVERY'],
  ['Acquisition, gestion, location et administration de biens immobiliers propres.','REAL_ESTATE'],
  ["L'acquisition, la propriété, l'échange, l'administration ou la gestion de tout placement, tel que les valeurs mobilières",'HOLDING'],
  ['Restauration rapide sur place et à emporter','FOOD'],
  ['Traiteur (sans local)','FOOD'],
  ['Travaux de terrassement courant et travaux préparatoires','CONSTRUCTION'],
  ['Achat vente et reprise de véhicules d’occasions','TRANSPORT'],
  ['Création, impression et vente en ligne de posters et d’affiches décoratives.','ONLINE_RETAIL'],
  ["Création, développement, maintenance et amélioration de sites internet et d'applications Web.",'DIGITAL'],
  ['Salon de coiffure. Achat vente des accessoires de coiffure.','BEAUTY'],
  ["La profession de pharmacien d'officine",'HEALTH'],
  ['Le courtage et intermédiaire en assurances.','SERVICES'],
  ['Brocante','RETAIL'],
  ['Élevage de chevaux','OTHER'],
  ['','OTHER'],
 ];
 for(const [text,key] of cases)assert.equal(classifyActivity(text),key,text);
 assert.equal(classifyActivity(null),'OTHER');
});

test('notices — legal kind from the category, first establishment with an activity, malformed JSON tolerated',()=>{
 assert.equal(legalKind(PERSON),'INDIVIDUAL');
 assert.equal(legalKind(COMPANY),'COMPANY');
 assert.equal(legalKind(NO_ACTIVITY),'COMPANY_NO_ACTIVITY');
 assert.equal(legalKind('Autre chose'),'OTHER');
 assert.deepEqual(noticeOf(row(PERSON,'Livraison de repas à vélo','  Toulouse ')),{kind:'INDIVIDUAL',activity:'DELIVERY',commune:'Toulouse'});
 assert.deepEqual(noticeOf(row(NO_ACTIVITY,null,'Balma')),{kind:'COMPANY_NO_ACTIVITY',activity:'NO_ACTIVITY',commune:'Balma'});
 const two={ville:'Muret',acte:JSON.stringify({creation:{categorieCreation:COMPANY}}),listeetablissements:JSON.stringify({etablissement:[{activite:''},{activite:'Pizzeria'}]})};
 assert.equal(noticeOf(two).activity,'FOOD');
 assert.deepEqual(noticeOf({ville:42,acte:'{not json',listeetablissements:'['}),{kind:'OTHER',activity:'OTHER',commune:null});
});

test('arrondissements — Paris, Lyon, Marseille from the postal code of the notice, nothing guessed',()=>{
 assert.equal(arrondissement('Paris','75011'),'Paris 11e');
 assert.equal(arrondissement('Paris','75001'),'Paris 1er');
 assert.equal(arrondissement('Paris','75116'),'Paris 16e');
 assert.equal(arrondissement('Lyon','69003'),'Lyon 3e');
 assert.equal(arrondissement('Marseille','13008'),'Marseille 8e');
 assert.equal(arrondissement('Paris','75021'),null,'no 21st arrondissement');
 assert.equal(arrondissement('Paris',null),null);
 assert.equal(arrondissement('Toulouse','31000'),null);
 const withPostal=(ville:string,cp:string)=>({ville,acte:JSON.stringify({creation:{categorieCreation:COMPANY}}),listeetablissements:JSON.stringify({etablissement:{activite:'Conseil',adresse:{codePostal:cp}}})});
 assert.equal(noticeOf(withPostal('Paris','75018')).commune,'Paris 18e');
 assert.equal(noticeOf(withPostal('Paris','92100')).commune,'Paris','an unexpected postal code leaves the commune as written');
});

test('aggregation — totals only, small communes never shown, "other" always last',()=>{
 const notices=[
  ...Array.from({length:7},()=>noticeOf(row(PERSON,'Livraison de repas à vélo','Toulouse'))),
  ...Array.from({length:MIN_COMMUNE_NOTICES},()=>noticeOf(row(COMPANY,'Élevage','Muret'))),
  noticeOf(row(COMPANY,'Pizzeria','Saint-Lys')),
  noticeOf(row(NO_ACTIVITY,null,'Saint-Lys')),
  noticeOf(row(PERSON,'Coiffure','Le Fousseret')),
 ];
 const a=aggregate(notices);
 assert.equal(a.total,15);
 assert.deepEqual(a.kinds,{individual:8,company:6,companyNoActivity:1,other:0});
 assert.deepEqual(a.communes.map(c=>[c.label,c.count]),[['Toulouse',7],['Muret',MIN_COMMUNE_NOTICES]]);
 assert.equal(a.communesHidden,2,'Saint-Lys (2) and Le Fousseret (1) are counted, never listed');
 assert.deepEqual(a.activities.map(x=>x.key),['DELIVERY','BEAUTY','FOOD','OTHER','NO_ACTIVITY']);
 assert.equal(a.activities.reduce((s,x)=>s+x.count,0),15);
 assert.ok(!JSON.stringify(a).includes('Bayard'),'no address ever reaches the published figures');
 assert.deepEqual(aggregate([]),{total:0,kinds:{individual:0,company:0,companyNoActivity:0,other:0},activities:[],communes:[],communesHidden:0});
});

test('queries — one fixed host, creation notices only, never a name or a register number',()=>{
 for(const url of [monthlyCountsUrl('31','2025-09','2026-10'),zoneCountsUrl(['31','32'],'2026-08','2026-10'),zoneCountsUrl(null,'2026-08','2026-10'),monthExportUrl('31','2026-09')]){
  assert.ok(url.startsWith(`${BODACC_DATASET}/`),url);
  const where=new URL(url).searchParams.get('where')!;
  assert.match(where,/^familleavis="creation" and /);
 }
 const ex=new URL(monthExportUrl('31','2026-09'));
 assert.equal(ex.searchParams.get('select'),EXPORT_FIELDS);
 assert.doesNotMatch(EXPORT_FIELDS,/commercant|registre|listepersonnes/);
 assert.match(ex.searchParams.get('where')!,/numerodepartement="31" and dateparution>=date'2026-09-01' and dateparution<date'2026-10-01'$/);
 assert.equal(new URL(monthlyCountsUrl('2A','2026-01','2026-02')).searchParams.get('select'),'count(*) as n','group_by aliases are not redeclared');
 assert.match(new URL(zoneCountsUrl(['75','92'],'2026-08','2026-10')).searchParams.get('where')!,/^familleavis="creation" and \(numerodepartement="75" or numerodepartement="92"\) and /);
 assert.match(new URL(monthExportUrl('974','2026-09')).searchParams.get('where')!,/numerodepartement="974"/,'overseas codes are accepted');
 assert.throws(()=>zoneCountsUrl(['75','x'],'2026-08','2026-10'),CreationsUnavailableError);
 assert.throws(()=>monthExportUrl('31" or "1"="1','2026-09'),CreationsUnavailableError,'the department code is validated before entering the query');
});

// A fake register: answers by endpoint; records every call.
function register(o:{counts?:unknown;rows?:unknown;status?:number;region?:unknown;sales?:unknown;recent?:unknown}={}){
 const calls:{url:string;init:RequestInit|undefined}[]=[];
 const fetchImpl=(async(input:string|URL|Request,init?:RequestInit)=>{
  const url=String(input);calls.push({url,init});
  if(o.status)return new Response('{}',{status:o.status});
  // The 30-day figure (fetchRecent): optional, like the reprises; unanswered unless the test gives it.
  if(url.includes('max%28dateparution%29'))return o.recent===undefined?new Response('',{status:503}):new Response(JSON.stringify(o.recent),{status:200});
  if(url.includes('familleavis%3D%22vente%22'))return o.sales===undefined?new Response('',{status:503}):new Response(JSON.stringify(o.sales),{status:200});
  const body=url.includes('/exports/json')?o.rows:url.includes('dep%2C')||url.includes('dep,')?o.region:o.counts;
  return new Response(JSON.stringify(body),{status:200,headers:{'content-type':'application/json'}});
 }) as typeof fetch;
 return {fetchImpl,calls};
}
const trendRows=(last:number)=>[{mois:'2025-09',n:80},{mois:'2026-08',n:4},{mois:'2026-09',n:last}];
const hg=departmentBySlug('haute-garonne')!;

test('department figures — 13 months with zeros filled in, previous month and year over year',async()=>{
 const rows=[row(PERSON,'Livraison de repas à vélo','Toulouse'),row(PERSON,'Livraison à vélo','Toulouse'),row(COMPANY,'Pizzeria','Toulouse'),row(COMPANY,'Conseil','Toulouse'),row(COMPANY,'Brocante','Toulouse'),row(NO_ACTIVITY,null,'Muret')];
 const {fetchImpl,calls}=register({counts:{results:trendRows(6)},rows});
 const d=await fetchDepartmentCreations(hg,{fetchImpl,now:NOW});
 assert.equal(d.month,'2026-09');
 assert.equal(d.total,6);
 assert.equal(d.trend.length,13);
 assert.equal(d.trend[0]!.month,'2025-09');
 assert.equal(d.trend.filter(t=>t.count===0).length,10,'months without any row really had no notice');
 assert.deepEqual(d.previous,{month:'2026-08',count:4});
 assert.deepEqual(d.lastYear,{month:'2025-09',count:80});
 assert.deepEqual(d.communes.map(c=>c.label),['Toulouse']);
 assert.equal(d.purchases,null,'the reprise figure is optional: the register did not answer it, the page is still published');
 assert.equal(d.recent,null,'the 30-day figure is optional too: unanswered, it is left out, never shown as zero');
 assert.equal(calls.length,4);
 for(const c of calls){assert.equal(c.init?.redirect,'error');assert.ok(c.init?.signal,'bounded in time')}
});

test('department figures — an incomplete, failed or malformed answer is an error, never zeros',async()=>{
 const rows=[row(PERSON,'Livraison à vélo','Toulouse')];
 await assert.rejects(fetchDepartmentCreations(hg,{fetchImpl:register({counts:{results:trendRows(2)},rows}).fetchImpl,now:NOW}),/INCONSISTENT/);
 await assert.rejects(fetchDepartmentCreations(hg,{fetchImpl:register({status:503}).fetchImpl,now:NOW}),/HTTP_503/);
 await assert.rejects(fetchDepartmentCreations(hg,{fetchImpl:register({counts:{error:'x'},rows}).fetchImpl,now:NOW}),/MALFORMED/);
 await assert.rejects(fetchDepartmentCreations(hg,{fetchImpl:register({counts:{results:trendRows(1)},rows:{oops:1}}).fetchImpl,now:NOW}),/MALFORMED/);
 await assert.rejects(fetchDepartmentCreations(hg,{fetchImpl:register({counts:{results:[{mois:'2026-09',n:-1}]},rows}).fetchImpl,now:NOW}),/MALFORMED/);
 assert.throws(()=>monthlySeries([{mois:'septembre',n:1}],'2026-09','2026-10'),/MALFORMED/);
});

// A "Ventes et cessions" notice as the export returns it: the category inside the act, and a text full of names never read.
const sale=(category:string,dep='31',o:{siren?:string;cp?:string;origin?:string}={})=>({numerodepartement:dep,registre:o.siren?[o.siren]:undefined,
 acte:JSON.stringify({descriptif:'Société absorbante : EXEMPLE SAS, 1 rue X 31000 Toulouse.',vente:{categorieVente:category}}),
 listeetablissements:o.cp||o.origin?JSON.stringify({etablissement:{origineFonds:o.origin,adresse:{codePostal:o.cp}}}):undefined});

test('reprises — only purchases of a business are counted, from initial "vente" notices of the month, never names',async()=>{
 const u=new URL(purchasesExportUrl(['31'],'2026-09'));
 assert.equal(u.origin+u.pathname,`${BODACC_DATASET}/exports/json`);
 // 2 nov. 2026 (France map): the department of publication is exported too, for the per-department totals.
 // Owner decision (25 nov. 2026): the register number and the establishments are read too — the origin of the business tells
 // a purchase from a contribution, the register number and postal code count a purchase announced twice once. Still no
 // trader name and no people; nothing of them is kept (see the keys of the result below).
 // Owner decision (25 nov. 2026, second step): the publication date too — one buyer is one reprise within 30 days.
 // Owner decision (26 nov. 2026): the id, type and target too — a purchase cancelled by a notice of the month is not counted.
 assert.equal(u.searchParams.get('select'),'id,dateparution,typeavis,parutionavisprecedent,numerodepartement,registre,acte,listeetablissements','no trader name, no people');
 assert.equal(u.searchParams.get('where'),`familleavis="vente" and (numerodepartement="31") and dateparution>=date'2026-09-01' and dateparution<date'2026-10-01' and (typeavis="annonce" or typeavis="annulation")`);
 assert.match(new URL(purchasesExportUrl(null,'2026-09')).searchParams.get('where')!,/^familleavis="vente" and numerodepartement is not null and /);
 assert.throws(()=>purchasesExportUrl(['31" or "1"="1'],'2026-09'),CreationsUnavailableError);
 for(const c of ["Achat d'un fonds par une personne morale (insertion provisoire)","Achat d'un fonds par une personne physique (insertion provisoire)","Achat d’un établissement secondaire ou complémentaire par une personne morale","Achat d'un établissement principal par une personne physique (immatriculation)","Achat d'un fonds par le locataire-gérant personne morale"])
  assert.equal(isPurchase(sale(c).acte),true,c);
 // Owner decision (25 nov. 2026): « Mise en activité d'une société suite à achat » is the company created to take a business
 // over — a purchase (640 of its 684 notices, 26 Oct.–24 Nov. 2026, had no other notice); the catch-all counts when the
 // origin of the business says « achat » (src/domain/bodacc-purchase.ts).
 assert.equal(isPurchase(sale('Mise en activité d\'une société suite à achat').acte),true);
 assert.equal(isPurchase(sale("Autre achat, apport, attribution (immatriculation d'une personne morale, uniquement)").acte,JSON.stringify({etablissement:{origineFonds:'Fonds acquis par achat au prix stipulé de 60000,00 euros.'}})),true);
 for(const c of ["Autre achat, apport, attribution (immatriculation d'une personne morale, uniquement)","Apport d'un établissement principal (immatriculation d'une personne morale, uniquement)","Attribution d'un fonds suite à donation avec délai d'oppositions (Immatriculation d'une personne physique)"])
  assert.equal(isPurchase(sale(c).acte),false,c);
 assert.equal(isPurchase('{not json'),false);assert.equal(isPurchase(null),false);assert.equal(isPurchase(JSON.stringify({vente:{}})),false);
 const {fetchImpl}=register({sales:[sale("Achat d'un fonds par une personne morale (insertion provisoire)",'31',{siren:'900 000 001',cp:'31000'}),sale('Mise en activité d\'une société suite à achat','31',{siren:'900000001',cp:'31000'}),sale("Autre achat, apport, attribution (immatriculation d'une personne morale, uniquement)"),{acte:null}]});
 const p=await fetchPurchases(['31'],'2026-09',{fetchImpl});
 assert.deepEqual([p.month,p.count,p.notices],['2026-09',1,4],'the same buyer in the same postal code: one purchase announced twice, counted once');
 assert.deepEqual(Object.keys(p).sort(),['byDepartment','count','month','notices','query'],'nothing from the notice text is kept');
 assert.deepEqual(p.byDepartment,{'31':1},'per-department totals count purchases only');
 const fr=await fetchPurchases(null,'2026-09',{fetchImpl:register({sales:[sale("Achat d'un fonds par une personne morale (insertion provisoire)",'75'),sale("Achat d'un fonds par une personne morale (insertion provisoire)",'75'),sale("Achat d'un fonds par une personne morale (insertion provisoire)",'2A'),sale("Achat d'un fonds par une personne morale (insertion provisoire)",'x" or 1'),sale('Apport d\'un établissement principal (immatriculation d\'une personne morale, uniquement)','13')]}).fetchImpl});
 assert.deepEqual(fr.byDepartment,{'75':2,'2A':1},'an unknown department code is counted in the total, never as a department');
 assert.equal(fr.count,4);
 await assert.rejects(fetchPurchases(['31'],'2026-09',{fetchImpl:register({sales:{oops:1}}).fetchImpl}),/MALFORMED/);
 const d=await fetchDepartmentCreations(hg,{fetchImpl:register({counts:{results:trendRows(1)},rows:[row(PERSON,'Livraison à vélo','Toulouse')],sales:[sale("Achat d'un fonds par une personne physique (insertion provisoire)")]}).fetchImpl,now:NOW});
 assert.equal(d.purchases?.count,1);
 const src=read('src/components/CompanyCreations.tsx');
 assert.match(src,/if\(!p\)return null;/,'an absent figure is left out, never printed as zero');
 assert.match(src,/ce n’est pas un nombre exact d’entreprises reprises/,'the method says what the count is not');
});

test('register client — fixed host, one retry on a network failure, bounded size',async()=>{
 await assert.rejects(getBodaccJson('https://example.org/x',fetch,{timeoutMs:1000,maxBytes:10}),/HOST_NOT_ALLOWED/);
 let attempts=0;
 const flaky=(async()=>{attempts++;if(attempts===1)throw new TypeError('fetch failed');return new Response('{"results":[]}')}) as typeof fetch;
 assert.deepEqual(await getBodaccJson(`${BODACC_DATASET}/records`,flaky,{timeoutMs:1000,maxBytes:1000}),{results:[]});
 assert.equal(attempts,2);
 const down=(async()=>{throw new TypeError('fetch failed')}) as typeof fetch;
 await assert.rejects(getBodaccJson(`${BODACC_DATASET}/records`,down,{timeoutMs:1000,maxBytes:1000}),/UNREACHABLE/);
 const big=(async()=>new Response('x'.repeat(5000))) as typeof fetch;
 await assert.rejects(getBodaccJson(`${BODACC_DATASET}/records`,big,{timeoutMs:1000,maxBytes:1000}),/TOO_LARGE/);
});

test('region and France figures — one grouped query, every department, 13-month trend, an empty month is an error',async()=>{
 const region={results:[{dep:'31',mois:'2026-09',n:1236},{dep:'31',mois:'2026-08',n:953},{dep:'31',mois:'2025-09',n:853},{dep:'32',mois:'2026-09',n:182},{dep:'34',mois:'2026-09',n:1054},{dep:'99',mois:'2026-09',n:7}]};
 const {fetchImpl,calls}=register({region,sales:[sale('Achat d\'un fonds par une personne morale (insertion provisoire)')]});
 const r=await fetchRegionCreations(regionBySlug('occitanie')!,{fetchImpl,now:NOW});
 assert.equal(calls.length,3);
 assert.equal(r.recent,null);
 assert.deepEqual(r.purchases&&[r.purchases.month,r.purchases.count],['2026-09',1]);
 assert.equal(r.month,'2026-09');
 assert.equal(r.total,2472,'a code outside the zone (99) never enters the total');
 assert.equal(r.rows.length,13);
 assert.deepEqual(r.rows.slice(0,3).map(x=>[x.department.code,x.count,x.previous,x.lastYear]),[['31',1236,953,853],['34',1054,0,0],['32',182,0,0]]);
 assert.equal(r.trend.length,13);
 assert.deepEqual(r.previous,{month:'2026-08',count:953});
 assert.deepEqual(r.lastYear,{month:'2025-09',count:853});
 const f=await fetchFranceCreations({fetchImpl:register({region}).fetchImpl,now:NOW});
 assert.equal(f.rows.length,101);
 assert.equal(f.total,2472);
 await assert.rejects(fetchRegionCreations(regionBySlug('occitanie')!,{fetchImpl:register({region:{results:[]}}).fetchImpl,now:NOW}),/EMPTY/);
 await assert.rejects(fetchFranceCreations({fetchImpl:register({region:{results:[{dep:3,mois:'2026-09',n:1}]}}).fetchImpl,now:NOW}),/MALFORMED/);
});

test('pages — titles, descriptions and wording stay within the SEO rules, no name ever printed',async()=>{
 // The component module is TSX: its pure page builders are checked through their source contract here, and the
 // rendered HTML is checked on the built site (tests/seo-html.mjs pattern) by the person on the Preview.
 const src=read('src/components/CompanyCreations.tsx');
 // 11 nov. 2026 (owner decision): department and region pages are written for B2B prospectors; France keeps the barometer title.
 // Owner decision (19 Dec. 2026): the department title and H1 carry « BODACC <code> ».
 assert.match(src,/title:prospectingTitle\(dep\.in,dep\.code\)/);
 assert.match(src,/title:france\?creationsTitle\(place\.in,null,month\):prospectingTitle\(place\.in\)/);
 assert.match(src,/h1:`Nouvelles entreprises \$\{dep\.in\} \(BODACC \$\{dep\.code\}\)`/);
 for(const d of CREATIONS_DEPARTMENTS)assert.ok(prospectingTitle(d.in).length<=75,d.name);
 // Owner decision (19 Dec. 2026, Search Console): every department page title names « BODACC NN », within 75 characters.
 for(const d of CREATIONS_DEPARTMENTS){const t=prospectingTitle(d.in,d.code);assert.ok(t.length<=75,d.name);assert.ok(t.includes(`(BODACC ${d.code})`),d.name)}
 assert.equal(prospectingTitle('dans l’Hérault','34'),'Nouvelles entreprises dans l’Hérault (BODACC 34) | ProspectOS');
 for(const r of CREATIONS_REGIONS)assert.ok(prospectingTitle(r.in).length<=75,r.name);
 assert.equal(prospectingTitle('à Paris'),'Nouvelles entreprises à Paris : créations récentes (BODACC) | ProspectOS','the brand when it fits in 75 characters');
 assert.equal(prospectingTitle('dans le Rhône'),'Nouvelles entreprises dans le Rhône : créations récentes (BODACC)');
 assert.equal(prospectingTitle('dans les Alpes-de-Haute-Provence'),'Nouvelles entreprises dans les Alpes-de-Haute-Provence : créations récentes','the longest name drops « (BODACC) » too');
 // The call to action opens the trial sign-up and never promises a weekly e-mail ProspectOS does not send.
 assert.match(src,/href:TRIAL_SIGNUP_HREF,label:'Démarrer mon essai gratuit'/);
 assert.doesNotMatch(src,/chaque semaine/i);
 assert.match(src,/La répartition par activité est indicative/);
 assert.match(src,/Ce n’est pas le code NAF officiel/);
 assert.match(src,/Aucune entreprise n’est nommée ici/);
 assert.doesNotMatch(src,/\.(?:commercant|registre|listepersonnes|siren|siret)\b/,'the pages never read a name, a register number or people');
 assert.doesNotMatch(src,/#[0-9a-f]{3,8}\b|rgba?\(/i,'design tokens only');
 // Longest department name + longest month: still a valid title.
 // Every zone, the longest French month name: always within 75 characters, the code dropped only when needed.
 for(const d of CREATIONS_DEPARTMENTS)assert.ok(creationsTitle(d.in,d.code,'septembre 2026').length<=75,d.name);
 for(const r of CREATIONS_REGIONS)assert.ok(creationsTitle(r.in,null,'septembre 2026').length<=75,r.name);
 assert.equal(creationsTitle('en Haute-Garonne','31','septembre 2026'),'Créations d’entreprises en Haute-Garonne (31)\u202f: septembre 2026 | ProspectOS');
 assert.equal(creationsTitle('dans les Alpes-de-Haute-Provence','04','septembre 2026'),'Créations d’entreprises dans les Alpes-de-Haute-Provence\u202f: septembre 2026');
 assert.equal(creationsTitle('en France',null,null),'Créations d’entreprises en France par département | ProspectOS');
});

test('routes — on-demand ISR, no register call at build for zones, a build-only fallback for France, a closed picker',()=>{
 const zone=read('app/creations-entreprises/[zone]/page.tsx');
 assert.match(zone,/export const revalidate=86400;/);
 assert.match(zone,/export async function generateStaticParams\(\)\{return \[\]\}/);
 assert.match(zone,/if\(!zone\)notFound\(\);/);
 // Owner request (28 Dec. 2026): the button to the map comes first on a department page, never on a region's.
 assert.match(zone,/<PublicSeoPage page=\{z\.page\} first=\{z\.kind==='department'&&<DepartmentMapFirst department=\{z\.data\.department\}\/>\}>/);
 assert.doesNotMatch(zone,/catch/,'a zone page never renders a fallback of zeros');
 const hub=read('app/creations-entreprises/page.tsx');
 assert.match(hub,/export const revalidate=86400;/);
 assert.match(hub,/catch\(e\)\{if\(process\.env\.NEXT_PHASE!=='phase-production-build'\)throw e\}/,'at run time an error keeps the last good page');
 assert.match(hub,/<PublicSeoPage page=\{page\}>/);
 const go=read('app/creations-entreprises/aller/route.ts');
 assert.match(go,/const zone=zoneBySlug\(slug\);/,'only a slug of the closed list is followed');
 assert.match(go,/new URL\(path,request\.nextUrl\.origin\)/,'same-origin redirect');
 assert.match(read('src/components/CompanyCreations.tsx'),/action=\{`\/\$\{CREATIONS_HUB\}\/aller`\} method="get"/,'the picker works without JavaScript');
 assert.match(read('src/ui/v2/public/PublicSite.tsx'),/<li><Link href="\/creations-entreprises">Créations d’entreprises<\/Link><\/li>/,'linked from every public page');
 const shell=read('src/ui/v2/public/PublicSite.tsx');
 assert.match(shell,/const creations=<Link className="pos-public__navlink" href="\/creations-entreprises">/);
 assert.equal((shell.match(/\{creations\}/g)??[]).length,2,'in the header bar (desktop) and in the menu (phones)');
 assert.match(read('src/ui/v2/home/HomeV2.tsx'),/creations:locale==='en'\?'New businesses \(FR\)':'Créations d’entreprises'/,'the homepage header too, in its language');
 // The homepage says who it is for, and its first screen links the public proof (the barometer) under its calls to action.
 const home=read('src/ui/v2/home/HomeV2.tsx');
 assert.match(home,/<p className="pos-home__lead">\{copy\.hero\.audience\} \{copy\.pricing\.body\}<\/p>/,'who it is for, with the prices (owner decision, 21 Dec. 2026)');
 assert.match(home,/<a className="pos-home__textlink pos-home__barometer" href="\/creations-entreprises">\{copy\.hero\.barometer\}/);
 assert.ok(home.indexOf('pos-home__barometer')>home.indexOf('data-testid="home-cta"'),'below the trial call to action, never above it');
});

test('app — the logged-in space links the barometer from the account menu, opened beside the app',()=>{
 // Owner decision (6 Dec. 2026, after #144): the empty « Aujourd’hui » no longer links the barometer — an internal count
 // replaces it (tests/today-empty-state.test.ts). The account menu keeps its link.
 const today=read('src/ui/v2/today/TodayV2.tsx');
 assert.doesNotMatch(today,/creations-entreprises/);
 const menu=read('src/ui/v2/shell/UserMenu.tsx');
 assert.match(menu,/<a className="pos-menu__item" href="\/creations-entreprises" target="_blank" rel="noopener" onClick=\{p\.onDone\}>/,'the menu closes, the app stays open');
 assert.match(menu,/creations:'Créations d’entreprises'/);
});

test('sitemap — France, 13 regions and 101 departments, dated by their newest notice (or the month that closed), never the build',async()=>{
 const fallback=creationsSitemapEntries('https://prospectos.fr',NOW);
 assert.equal(fallback.length,115);
 assert.equal(fallback[0]!.url,`https://prospectos.fr/${CREATIONS_HUB}`);
 assert.ok(fallback.every(e=>e.lastModified==='2026-10-01'),'register unanswered: the first day of the current month');
 assert.equal(new Set(fallback.map(e=>e.url)).size,115);
 const {fetchImpl}=register({recent:{results:[{dep:'31',n:1100,last:'2026-10-14'},{dep:'32',n:150,last:'2026-10-12'},{dep:'69',n:2400,last:'2026-10-15'}]}});
 const recent=await fetchRecent(null,{fetchImpl,now:NOW});
 assert.deepEqual([recent.count,recent.lastPublished,recent.since],[3650,'2026-10-15',new Date(NOW.getTime()-30*86400000).toISOString().slice(0,10)]);
 const dated=creationsSitemapEntries('https://prospectos.fr',NOW,recent);
 const at=(slug:string)=>dated.find(e=>e.url===`https://prospectos.fr/${slug}`)!.lastModified;
 assert.equal(at(CREATIONS_HUB),'2026-10-15');
 assert.equal(at('creations-entreprises/haute-garonne'),'2026-10-14');
 assert.equal(at('creations-entreprises/occitanie'),'2026-10-14','a region: its newest department');
 assert.equal(at('creations-entreprises/rhone'),'2026-10-15');
 assert.equal(at('creations-entreprises/ain'),'2026-10-01','no notice answered for the department: the month fallback');
 assert.match(recentCountsUrl(['69'],'2026-10-12'),/max%28dateparution%29/);
 assert.doesNotMatch(recentCountsUrl(null,'2026-10-12'),/commercant|registre|listepersonnes/,'counts only, never a name');
 assert.throws(()=>recentCountsUrl(['69'],"2026-10-12' or 1=1"),/INVALID_DATE/);
 const sitemap=read('app/sitemap.ts');
 // Owner decision (30 nov. 2026, plan BODACC step 3): the dates come from the figures stored in our database, never the
 // register; an unanswered database never fails the sitemap either.
 assert.match(sitemap,/const recent=await readCreationFigures\(FRANCE_ZONE\)\.then\(f=>\(f\?\.data as ZoneCreations\|undefined\)\?\.recent\?\?null\)\.catch\(\(\)=>null\);/,'an unanswered database never fails the sitemap');
 assert.match(sitemap,/\.\.\.sitemapEntries,offer,quote,install,\.\.\.creationsSitemapEntries\(SITE_URL,now,recent\)/);
 assert.match(sitemap,/url:`\$\{SITE_URL\}\/prospects-de-votre-zone`,lastModified:'2026-11-01'/,'the offer page, dated by its own last edit');
 assert.match(sitemap,/export const revalidate=86400;/);
});

test('France map — quantile classes, real links to every department page, IGN outlines under Licence Ouverte',async()=>{
 const {quantileBreaks}=await import('../src/components/creations-map.ts');
 assert.deepEqual(quantileBreaks([0,1,2,3,4,5,6,7,8,9,10,11]),[2,4,6,8,10]);
 const src=read('src/components/CreationsMap.tsx');
 assert.match(src,/<Link key=\{p\.code\} href=\{`\/creations-entreprises\/\$\{d\.slug\}`\}/,'each department is a real link, never a script-only click');
 assert.match(src,/const GEO_URL='\/geo\/departements-metropole\.json';/);
 assert.match(src,/if\(failed\)return null;/,'no outlines: the page keeps its tables, no broken map');
 const geo=JSON.parse(read('public/geo/departements-metropole.json')) as {c:string}[];
 assert.equal(geo.length,96,'the 96 metropolitan departments');
 const known=new Set(CREATIONS_DEPARTMENTS.map(d=>d.code));
 for(const f of geo)assert.ok(known.has(f.c),`outline ${f.c} is a known department`);
 const block=read('src/components/CompanyCreations.tsx');
 assert.match(block,/Fond de carte : IGN Admin Express \(Licence Ouverte\)/,'the outlines are credited');
 assert.match(block,/\{z&&!region&&<section className="pos-creations__card" aria-labelledby="creations-map">/,'France page only');
});

test('structured data — the nested BODACC source is a valid Dataset (description, Organization publisher)',()=>{
 const src=read('src/components/CompanyCreations.tsx');
 const based=src.slice(src.indexOf("isBasedOn:{'@type':'Dataset'"),src.indexOf(".replace(/</g",src.indexOf("isBasedOn:{'@type':'Dataset'")));
 assert.match(based,/description:'[^']{50,}'/,'Google requires a description of at least 50 characters on every Dataset');
 assert.match(based,/publisher:\{'@type':'Organization'/);
 assert.doesNotMatch(src.split('\n').filter(l=>!l.trim().startsWith('//')).join('\n'),/'GovernmentOrganization'/,'refused by Google for publisher');
});

test('reprises — a purchase cancelled by a notice of cancellation of the month is not counted (owner decision, 26 nov. 2026)',async()=>{
 const buy=(id:string,siren:string)=>({...sale("Achat d'un fonds par une personne morale (insertion provisoire)",'31',{siren}),id,typeavis:'annonce',dateparution:'2026-09-10'});
 const cancel={id:'A202601903000',typeavis:'annulation',numerodepartement:'31',parutionavisprecedent:JSON.stringify({nomPublication:'BODACC A',numeroParution:'20260180',numeroAnnonce:'12'})};
 const p=await fetchPurchases(['31'],'2026-09',{fetchImpl:register({sales:[buy('A2026018012','900000001'),buy('A2026018013','900000002'),cancel]}).fetchImpl});
 assert.deepEqual([p.count,p.notices],[1,2],'the cancelled purchase is not counted; the notice of cancellation is not a notice of the month');
});

// Owner decision (30 nov. 2026): the BODACC portal's domain quota ran out and 114 pages answered 500. Plan BODACC step 3:
// the pages, the proxy and the sitemap read the figures stored in public.creation_figures (migration 061) and nothing
// else — no external source at build or at render; a zone with no stored figures is answered 503 + Retry-After.
test('creations pages — database only; 503 with Retry-After, never 500, when no figures are stored',()=>{
 const rd=(p:string)=>readFileSync(new URL(`../${p}`,import.meta.url),'utf8');
 const proxySrc=rd('proxy.ts');
 assert.match(proxySrc,/status:503,headers:\{'Retry-After':String\(RETRY_AFTER_SECONDS\),'Cache-Control':'no-store'/);
 assert.match(proxySrc,/matcher:\['\/creations-entreprises\/:zone'\]/,'only the zone pages');
 assert.match(proxySrc,/<meta name="robots" content="noindex">/);
 for(const p of ['app/creations-entreprises/[zone]/page.tsx','app/creations-entreprises/page.tsx','app/sitemap.ts','proxy.ts']){
  const src=rd(p);
  assert.doesNotMatch(src,/fetch(Department|Region|France)Creations|fetchRecent|getBodaccJson|bodacc-datadila|unstable_cache|collect\/creation-figures/,`${p} reads the database only`);
  assert.match(src,/readCreationFigures/,p);
 }
 assert.match(rd('src/server/creation-figures.ts'),/NEXT_PUBLIC_SUPABASE_PUBLISHABLE_KEY/,'read with the public key: the table holds public aggregates');
});

import {dueZones,runCreationFigures,FIGURE_ZONES,type FigureZone} from '../src/collect/creation-figures.ts';
test('creation figures job — every zone once a day, oldest first; a failure never overwrites; stops when the source is down',async()=>{
 assert.equal(FIGURE_ZONES.length,1+new Set(FIGURE_ZONES.filter(z=>z.kind==='region').map(z=>z.slug)).size+FIGURE_ZONES.filter(z=>z.kind==='department').length);
 assert.equal(new Set(FIGURE_ZONES.map(z=>z.slug)).size,FIGURE_ZONES.length,'unique slugs');
 const zones:FigureZone[]=[{slug:'a',kind:'department'},{slug:'b',kind:'department'},{slug:'c',kind:'department'}];
 const existing=new Map([['a','2026-11-29T21:30:00Z'],['b','2026-11-30T05:00:00Z']]);
 assert.deepEqual(dueZones(existing,'2026-11-30',zones).map(z=>z.slug),['c','a'],'never computed first, then the oldest; b is done today (Paris)');
 let t=0;const saved:string[]=[];
 const ok=await runCreationFigures({existing:new Map(),today:'2026-11-30',now:()=>t,deadline:100000,
  load:async z=>{t+=10;if(z.slug==='occitanie')throw Error('HTTP_429');return {month:'2026-10',data:{}}},save:async z=>{saved.push(z.slug)}});
 assert.equal(ok.done.length,FIGURE_ZONES.length-1);assert.deepEqual(ok.failed.map(f=>f.zone),['occitanie']);assert.ok(!saved.includes('occitanie'),'a failure is never saved');
 const down=await runCreationFigures({existing:new Map(),today:'2026-11-30',now:()=>0,deadline:1,load:async()=>{throw Error('HTTP_429')},save:async()=>{throw Error('never')}});
 assert.equal(down.failed.length,3);assert.equal(down.stoppedEarly,true,'three failures in a row: stop');
 const late=await runCreationFigures({existing:new Map(),today:'2026-11-30',now:()=>5,deadline:5,load:async()=>({month:'2026-10',data:{}}),save:async()=>{}});
 assert.equal(late.done.length,0);assert.equal(late.stoppedEarly,true,'never past the deadline');
});

// Owner decision (1 déc. 2026): « noindex » only on the 503 answer, never on a page served 200 — whether it is rendered
// now or served from the last good version (the stored figures / the page cache). The only noindex of these routes is
// the proxy's 503 body; the pages, their metadata, the layout and the headers of next.config never set one.
test('creations pages — noindex only on the 503 answer, never on a 200 page (rendered or served from the cache)',()=>{
 const rd=(p:string)=>readFileSync(new URL(`../${p}`,import.meta.url),'utf8');
 const proxySrc=rd('proxy.ts');
 assert.equal((proxySrc.match(/noindex/g)??[]).length,1,'one noindex in the proxy');
 const unavailable=proxySrc.slice(proxySrc.indexOf('const UNAVAILABLE='),proxySrc.indexOf('const unavailable='));
 assert.match(unavailable,/noindex/,'it is inside the 503 page');
 assert.match(proxySrc,/const unavailable=\(\)=>new NextResponse\(UNAVAILABLE,\{status:503,/,'and that page is only ever answered with 503');
 assert.equal((proxySrc.match(/UNAVAILABLE/g)??[]).length,2,'used once, by the 503 answer only');
 assert.doesNotMatch(proxySrc,/X-Robots-Tag/i,'never a robots header on the way to a 200 page');
 for(const p of ['app/creations-entreprises/[zone]/page.tsx','app/creations-entreprises/page.tsx','src/components/CompanyCreations.tsx','src/components/PublicSeoPage.tsx','app/layout.tsx'])
  assert.doesNotMatch(rd(p).replace(/\/\/.*$/gm,''),/noindex|index:\s*false|X-Robots-Tag/i,`${p} never marks a creations page noindex`);
 // Owner decision (12 Dec. 2026, cockpit option 3): next.config.ts may carry X-Robots-Tag, but only for /cockpit and its
 // sub-pages — checked on the evaluated rules below, so a creations page can still never be made noindex there.
 const conf=rd('next.config.ts').replace(/\/\/.*$/gm,'');
 assert.equal((conf.match(/X-Robots-Tag/g)??[]).length,1,'one robots header in next.config.ts');
 assert.match(conf,/COCKPIT_NOINDEX=\[\{key:'X-Robots-Tag',value:'noindex, nofollow'\}\]/);
 assert.equal((conf.match(/COCKPIT_NOINDEX/g)??[]).length,3,'declared once, used by the two /cockpit rules only');
 assert.match(conf,/\{source:'\/cockpit',headers:COCKPIT_NOINDEX\},\{source:'\/cockpit\/:path\*',headers:COCKPIT_NOINDEX\}/);
});

// Owner request (27 Dec. 2026): « Le style de l'accueil devient le seul style de ProspectOS. » It replaces the green palette of
// these pages (3 Dec. 2026): paper, ink, one pink mark (the companies just created) and the homepage map's scale, on night.
test('creations pages: the homepage’s palette, one pink mark, the map on night with nothing over it', async () => {
 const src=(p:string)=>readFileSync(new URL(`../${p}`,import.meta.url),'utf8');
 const page=src('src/components/CompanyCreations.tsx'),map=src('src/components/CreationsMap.tsx');
 assert.doesNotMatch(src('src/ui/v2/tokens.ts'),/creationsBrandCss|CREATIONS_SCOPE/,'no palette of their own');
 assert.match(page,/<style href="pos-creations" precedence="default">\{CSS\}<\/style>/);
 assert.equal(page.match(/var\(--pos-hot\)/g)!.length,1);assert.match(page,/dd\.pos-creations__big\{[^}]*background:var\(--pos-hot\);color:var\(--pos-on-hot\)/);
 assert.equal(page.match(/className="pos-creations__big"/g)!.length,1,'one figure in pink: the creations of the last 30 days');
 // The scale: as many classes as colours, lightness strictly increasing on night (the busiest department is the brightest).
 const {MAP_RAMP}=await import('../src/ui/v2/home/palette.ts');
 assert.equal(MAP_RAMP.length,5);assert.match(map,/const STEPS=\[MAP_RAMP\[0\],MAP_RAMP\[2\],MAP_RAMP\[3\],MAP_RAMP\[4\]\];/);assert.match(map,/quantileBreaks\(metro\.map\(value\),STEPS\.length\)/);
 const lum=(h:string)=>{const [r,g,b]=[1,3,5].map(i=>parseInt(h.slice(i,i+2),16)/255).map(c=>c<=0.03928?c/12.92:((c+0.055)/1.055)**2.4);return 0.2126*r!+0.7152*g!+0.0722*b!};
 for(let i=1;i<MAP_RAMP.length;i++)assert.ok(lum(MAP_RAMP[i]!)>lum(MAP_RAMP[i-1]!),`${MAP_RAMP[i]} plus clair que ${MAP_RAMP[i-1]}`);
 assert.match(map,/className="pos-map pos-public__night"/);
 // « plus aucune bulle sur la carte »: the figures of the department pointed at are said above the map.
 assert.doesNotMatch(map,/tooltip|pos-map__tip|clientX/);assert.ok(map.indexOf('<p className="pos-map__now">')>0&&map.indexOf('<p className="pos-map__now">')<map.indexOf('<div className="pos-map__frame">'));
 // Said once to a screen reader, by the link itself (both figures); the department pointed at is outlined last, whole.
 assert.doesNotMatch(map,/role="status"|aria-live/);assert.match(map,/aria-label=\{`\$\{d\.name\} \(\$\{d\.code\}\) : \$\{figures\(d\)\}`\}/);assert.match(map,/\{at&&<path className="pos-map__at"/);
});

// Owner decision (19 Dec. 2026): every department page offers the weekly watch with the validated wording, towards the
// quote form with its department preselected; the form ignores an unknown code.
// Owner decision (19 Dec. 2026, 2nd pass): place first, capitalised.
test('department pages: weekly watch button to /demande-veille with the department preselected',async()=>{
 const {watchCtaText,watchCtaHref}=await import('../src/domain/company-creations.ts');
 for(const d of CREATIONS_DEPARTMENTS){
  assert.equal(watchCtaHref(d),`/demande-veille?departement=${d.code}`);
  const text=watchCtaText(d);
  assert.ok(text.startsWith(d.in.charAt(0).toUpperCase()+d.in.slice(1)+', recevez chaque lundi les entreprises qui viennent d’être créées, de transférer leur siège ou d’être reprises.'),text);
  assert.match(text,/^[A-ZÀÂÉÈ]/,'capital first letter');
 }
 const block=readFileSync(new URL('../src/components/CompanyCreations.tsx',import.meta.url),'utf8');
 // Owner decision (19 Dec. 2026, SEO PR 1): the block now also receives the region's sale state.
 assert.ok(block.includes('<WatchCta department={d.department} state={departmentSaleState(d.department,enrichDepartments(process.env))}/>'));
 assert.equal(watchCtaText({in:'dans l’Hérault'}),'Dans l’Hérault, recevez chaque lundi les entreprises qui viennent d’être créées, de transférer leur siège ou d’être reprises.');
 assert.equal(watchCtaText({in:'à Paris'}).slice(0,8),'À Paris,');
 const form=readFileSync(new URL('../src/components/WatchRequestForm.tsx',import.meta.url),'utf8');
 assert.ok(form.includes(".get('departement')")&&form.includes('CREATIONS_DEPARTMENTS.some(d=>d.code===c)'));
 assert.ok(!/localStorage|sessionStorage|document\.cookie/.test(form),'nothing stored in the browser');
});

// Owner decision (19 Dec. 2026, SEO PR 1, 2nd pass): three states. The price shows ONLY for the regions of the explicit
// sale list (Île-de-France today, changed by PR after 80 % measured over 14 days); a region read each night but not on
// sale is « Ouverture en cours » (demo, no price); the rest is « Région pas encore couverte » + « Être prévenu ».
test('department offer: price only for the regions on sale, « Ouverture en cours », « Être prévenu »',async()=>{
 const m=await import('../src/domain/company-creations.ts');
 // Owner decision (22 Dec. 2026): Normandie, Nouvelle-Aquitaine and Bourgogne-Franche-Comté open after three
 // consecutive measures above the threshold; every name must be a real region of the list.
 // Owner decision (24 Dec. 2026): Auvergne-Rhône-Alpes and Occitanie join them (rule: region ≥ 80 %, no department under 75 %, 3 days).
 // Owner decision (25 Dec. 2026): then Grand Est and Provence-Alpes-Côte d’Azur, same rule.
 // Owner request (27 Dec. 2026): then Centre-Val de Loire, Bretagne and Pays de la Loire, same rule; Hauts-de-France is now the example of a closed region.
 // Owner request (28 Dec. 2026): then Hauts-de-France, same rule. Owner decision (2 Jan. 2027): Corse stays closed, for lack of volume;
 // it is the closed region below, with the overseas departments.
 assert.deepEqual([...m.SALE_OPEN_REGIONS],['Île-de-France','Normandie','Nouvelle-Aquitaine','Bourgogne-Franche-Comté','Auvergne-Rhône-Alpes','Occitanie','Grand Est','Provence-Alpes-Côte d’Azur','Centre-Val de Loire','Bretagne','Pays de la Loire','Hauts-de-France']);
 for(const name of m.SALE_OPEN_REGIONS)assert.ok(m.CREATIONS_REGIONS.some(r=>r.name===name),name);
 assert.deepEqual(m.CREATIONS_REGIONS.filter(r=>!m.SALE_OPEN_REGIONS.includes(r.name)).map(r=>r.name),['Corse']);
 for(const code of ['971','972','973','974','976'])assert.equal(m.departmentSaleState(m.CREATIONS_DEPARTMENTS.find(d=>d.code===code)!,['971','972','973','974','976']),'SOON',code);
 const out=m.CREATIONS_REGIONS.find(r=>r.name==='Corse')!;
 const idf=m.CREATIONS_REGIONS.find(r=>r.name==='Île-de-France')!;
 const read=[...out.departments,...idf.departments].map(d=>d.code);
 assert.equal(m.regionSaleState(idf,[]),'OPEN','on sale whatever is read');
 // Owner decision (2 Jan. 2027): Corse is read but sold on quote only, whatever is read; the two other states stay for a region to come.
 assert.equal(m.regionSaleState(out,read),'QUOTE');assert.equal(m.regionSaleState(out,[]),'QUOTE');
 const coming={...out,name:'Région fictive'};assert.equal(m.regionSaleState(coming,read),'OPENING');
 assert.equal(m.regionSaleState(coming,read.slice(1)),'SOON','a region missing one department is not read');
 assert.equal(m.regionQuoteText('Corse'),'En Corse, la veille se fait sur devis. Dites-nous qui vous cherchez : vous recevez une réponse avant tout engagement.');
 assert.doesNotMatch(m.regionQuoteText('Corse'),/€|essai|bientôt|—/i);
 for(const d of m.CREATIONS_DEPARTMENTS)if(!m.SALE_OPEN_REGIONS.includes(d.region))assert.notEqual(m.departmentSaleState(d,m.CREATIONS_DEPARTMENTS.map(x=>x.code)),'OPEN',d.code);
 for(const code of ['01','03','07','15','26','38','42','43','63','69','73','74','09','11','12','30','31','32','34','46','48','65','66','81','82','08','10','51','52','54','55','57','67','68','88','04','05','06','13','83','84','18','28','36','37','41','45','22','29','35','56','44','49','53','72','85','02','59','60','62','80'])
  assert.equal(m.departmentSaleState(m.CREATIONS_DEPARTMENTS.find(d=>d.code===code)!,[]),'OPEN',code);
 assert.equal(m.watchPriceText('Île-de-France'),'179 € par mois pour la région Île-de-France, sans engagement.');
 const src=readFileSync(new URL('../src/components/CompanyCreations.tsx',import.meta.url),'utf8');
 // Owner decision (20 Dec. 2026): the sale state lives in ONE component, RegionSaleOffer, used by the department pages
 // and /alerte-bodacc, so the two can never show different texts.
 const block=src.slice(src.indexOf('export function RegionSaleOffer('),src.indexOf('// /alerte-bodacc: one card per region'));
 const [beforeOpening,rest]=block.split(":state==='OPENING'?<>");
 const [open,quote]=beforeOpening.split(":state==='QUOTE'?<>");
 const [opening,soon]=rest.split('</>:<>');
 assert.ok(open.includes("state==='OPEN'")&&open.includes('watchPriceText(region)')&&open.includes('Recevoir une démo de ma zone')&&open.includes('Voir un exemple'));
 // Owner decision (20 Dec. 2026): the state texts name the region; the two main actions use the site's primary button.
 assert.ok(opening.includes('regionOpeningText(region)')&&opening.includes('Recevoir une démo de ma zone'));
 assert.ok(soon.includes('regionSoonText(region)')&&soon.includes('Être prévenu'));
 // Owner request (27 Dec. 2026, one main button per screen): the button is the main one unless the page says otherwise.
 // Owner decision (2 Jan. 2027): on quote, one button and no demo, no trial, no example.
 assert.ok(quote.includes('regionQuoteText(region)')&&quote.includes('{QUOTE_LABEL}</a>')&&!/démo|essai|WATCH_EXAMPLE_HREF/i.test(quote));
 for(const part of [open,opening,soon,quote])assert.ok(part.includes('<a className={button} href={href}>'),'the site’s button style');
 assert.ok(src.includes("action=true,main=true}")&&open.includes("const button=main?'pos-pbtn pos-pbtn--primary':'pos-pbtn pos-pbtn--secondary';"));
 assert.ok(!src.includes('<a className="primary"'),'no bare primary link left');
 for(const part of [opening,soon,quote])assert.ok(!/179|watchPriceText|€/.test(part),'no price outside the sale list');
 const cta=src.slice(src.indexOf('function WatchCta('),src.indexOf('export function DepartmentCreationsBlock('));
 // Owner request (28 Dec. 2026): under the button to the map, the main one of the screen, the one of the watch is secondary.
 assert.ok(cta.includes('<RegionSaleOffer region={department.region} state={state} href={watchCtaHref(department)} main={!mapHref(department.code)}/>'),'department pages use the shared component');
 assert.ok(!/179|watchPriceText|€/.test(cta),'the department card holds no price of its own');
 assert.ok(src.includes('state={departmentSaleState(d.department,enrichDepartments(process.env))}'),'reading state from the nightly departments');
 const list=src.slice(src.indexOf('export function RegionSaleList('),src.indexOf('function WatchCta('));
 assert.ok(list.includes('regionSaleState(r,read)')&&list.includes('<RegionSaleOffer region={r.name} state="OPEN"'),'/alerte-bodacc uses the shared component');
 assert.ok(!/179|watchPriceText|€/.test(list),'the region list holds no price of its own');
 // Owner decision (20 Dec. 2026): three parts by state; one button for the opening regions, one for the others.
 // Owner request (27 Dec. 2026): one button for the open regions too (their prices are lines), and a single main button.
 assert.ok(list.includes('<RegionSaleOffer region={r.name} state="OPEN" href="/demande-veille" action={false}/>')&&list.includes('<RegionSaleOffer state="OPEN" href="/demande-veille" example={false}/>'));
 assert.ok(list.includes('<RegionSaleOffer state="OPENING" href="/demande-veille" example={false} main={open.length===0}/>')&&list.includes('<RegionSaleOffer state="SOON" href="/demande-veille" example={false} main={false}/>'));
 assert.equal((list.match(/<RegionSaleOffer /g)??[]).length,5,'one price per open region, one button per part');
 assert.ok(list.includes('<RegionSaleOffer state="QUOTE" href="/demande-veille" example={false} main={false}/>'));
 // The bottom of a page on quote offers the quote alone: neither the demo nor the trial.
 assert.ok(src.includes("cta:regionOnQuote(dep.region)?quoteCta(dep.region,dep.in,watchCtaHref(dep)):prospectingCta(dep.in),")&&src.includes("regionOnQuote(place.name)?quoteCta(place.name,place.in,'/demande-veille'):prospectingCta(place.in)"));
 const shell=readFileSync(new URL('../src/ui/v2/public/PublicSite.tsx',import.meta.url),'utf8');
 assert.ok(shell.includes('const only=label===QUOTE_LABEL;')&&shell.includes('{only?label:DEMO_CTA.label}</Link>')&&shell.includes('{!only&&<p className="pos-public__cta-links">'));
 // Owner decision (20 Dec. 2026): one primary colour on the public site, the V2 indigo; no local green override here.
 assert.ok(!src.includes('.pos-creations__regions{--pos-accent:'),'the region cards keep the site primary colour (indigo V2)');
 const alert=readFileSync(new URL('../app/alerte-bodacc/page.tsx',import.meta.url),'utf8');
 assert.ok(alert.includes('<RegionSaleList read={enrichDepartments(process.env)}/>'));
 assert.ok(!/179|watchPriceText|€|pas encore couverte|Ouverture en cours/.test(alert),'no second version of the texts on /alerte-bodacc');
});

// Owner decision (20 Dec. 2026): region names with their correct French form, on the 13 metropolitan regions.
test('department offer: state texts name the region correctly',async()=>{
 const m=await import('../src/domain/company-creations.ts');
 const want:Record<string,[string,string]>={
  'Auvergne-Rhône-Alpes':['en Auvergne-Rhône-Alpes','L’Auvergne-Rhône-Alpes n’est pas encore couverte'],
  'Bourgogne-Franche-Comté':['en Bourgogne-Franche-Comté','La Bourgogne-Franche-Comté n’est pas encore couverte'],
  'Bretagne':['en Bretagne','La Bretagne n’est pas encore couverte'],
  'Centre-Val de Loire':['en Centre-Val de Loire','Le Centre-Val de Loire n’est pas encore couvert'],
  'Corse':['en Corse','La Corse n’est pas encore couverte'],
  'Grand Est':['dans le Grand Est','Le Grand Est n’est pas encore couvert'],
  'Hauts-de-France':['dans les Hauts-de-France','Les Hauts-de-France ne sont pas encore couverts'],
  'Île-de-France':['en Île-de-France','L’Île-de-France n’est pas encore couverte'],
  'Normandie':['en Normandie','La Normandie n’est pas encore couverte'],
  'Nouvelle-Aquitaine':['en Nouvelle-Aquitaine','La Nouvelle-Aquitaine n’est pas encore couverte'],
  'Occitanie':['en Occitanie','L’Occitanie n’est pas encore couverte'],
  'Pays de la Loire':['dans les Pays de la Loire','Les Pays de la Loire ne sont pas encore couverts'],
  'Provence-Alpes-Côte d’Azur':['en Provence-Alpes-Côte d’Azur','La Provence-Alpes-Côte d’Azur n’est pas encore couverte'],
 };
 const metro=m.CREATIONS_REGIONS.map(r=>r.name).filter(n=>n in want);
 assert.equal(metro.length,13);
 for(const [name,[inForm,subject]] of Object.entries(want)){
  assert.equal(m.regionOpeningText(name),`La veille ouvre bientôt ${inForm}. Demandez une démo sur votre zone en attendant.`,name);
  assert.equal(m.regionSoonText(name),`${subject}. Laissez votre demande, vous serez prévenu à l’ouverture.`,name);
 }
});
