// Collecte nationale (migration 045, src/collect): the BODACC of a day for all of France, legal persons only, mapped to
// four kinds; the company record once per SIREN, a sole trader's name never kept; the nightly job behind its flag.
import test from 'node:test';
import assert from 'node:assert/strict';
import {readFileSync} from 'node:fs';
import {exportUrl,parseBodacc,previousNoticeId} from '../src/collect/bodacc.ts';
import {parseCompany} from '../src/collect/enrich.ts';
import {runCollection,enrichCompanies,ENRICH_PRIORITY} from '../src/collect/run.ts';
import {collectConfigFrom,enrichConfigFrom,enrichDepartments,publicEventsEnabled} from '../src/collect/config.ts';
const read=(p:string)=>readFileSync(new URL(`../${p}`,import.meta.url),'utf8');
// Fictitious announcements, shaped like the BODACC open-data export.
const pm=(denomination:string,siren:string)=>JSON.stringify({personne:{typePersonne:'pm',denomination,numeroImmatriculation:{numeroIdentification:siren.replace(/(\d{3})(\d{3})(\d{3})/,'$1 $2 $3')}}});
const row=(o:Record<string,unknown>)=>({id:'A1',dateparution:'2026-11-06',registre:['900000001','900 000 001'],commercant:'EXEMPLE SAS',ville:'Meaux',cp:'77100',numerodepartement:'77',
 url_complete:'https://www.bodacc.fr/pages/annonces-commerciales-detail/?q.id=id:A1',listepersonnes:pm('EXEMPLE SAS','900000001'),...o});

test('BODACC export: one request per family and day, transfers filtered at the source',()=>{
 const u=new URL(exportUrl('2026-11-06','modification'));
 assert.equal(u.origin+u.pathname,'https://bodacc-datadila.opendatasoft.com/api/explore/v2.1/catalog/datasets/annonces-commerciales/exports/json');
 // Owner decision (26 nov. 2026): the cancellations and corrections of the modifications are read too — a cancellation of
 // a move need not repeat its words.
 assert.equal(u.searchParams.get('where'),`familleavis="modification" and dateparution=date'2026-11-06' and ((search("transfert du siège") or search("nouveau siège") or search("adresse du siège")) or typeavis="annulation" or typeavis="rectificatif")`);
 assert.doesNotMatch(new URL(exportUrl('2026-11-06','creation')).searchParams.get('where')!,/search/);
 assert.throws(()=>exportUrl('06/11/2026','creation'));
});
test('BODACC parsing: legal persons only (a natural person is dropped and counted), four kinds, SIREN from the register',()=>{
 const r=parseBodacc([
  row({}),
  row({id:'A2',registre:'900 000 002',listepersonnes:pm('ENTREPOT EXEMPLE','900000002'),listeetablissements:JSON.stringify({etablissement:{qualiteEtablissement:'établissement secondaire',activite:'Entreposage  et   stockage'}})}),
  row({id:'A3',listepersonnes:JSON.stringify({personne:{typePersonne:'pp',nom:'DUPONT',prenom:'Jean'}})}),
  row({id:'A4',registre:'pas de numéro'}),
 ],'creation');
 assert.equal(r.skippedPersons,1);
 assert.deepEqual(r.events.map(e=>[e.source_id,e.kind,e.siren]),[['A1','CREATION','900000001'],['A2','ETABLISSEMENT','900000002']]);
 assert.equal(r.events[1]!.activity,'Entreposage et stockage');
 assert.equal(r.events[0]!.name,'EXEMPLE SAS');assert.equal(r.events[0]!.department,'77');assert.equal(r.events[0]!.postal_code,'77100');
 assert.ok(!JSON.stringify(r.events).includes('DUPONT'),'no natural person is kept');
 const t=parseBodacc([row({modificationsgenerales:JSON.stringify({descriptif:'Modification survenue sur l’activité, transfert du siège social.'})}),
  row({id:'A9',modificationsgenerales:JSON.stringify({descriptif:'Modification du capital.'})})],'modification');
 assert.deepEqual(t.events.map(e=>e.kind),['TRANSFERT_SIEGE'],'only stated transfers');
 // Owner decision (25 nov. 2026): only a purchase by the shared rule (src/domain/bodacc-purchase.ts) is a VENTE_FONDS.
 const buy=row({acte:JSON.stringify({vente:{categorieVente:"Achat d'un fonds par une personne morale (insertion provisoire)"}})});
 const merger=row({id:'A5',acte:JSON.stringify({vente:{categorieVente:"Autre achat, apport, attribution (immatriculation d'une personne morale, uniquement)"}}),listeetablissements:JSON.stringify({etablissement:{origineFonds:'Apport fusion'}})});
 const v=parseBodacc([buy,merger,row({id:'A6'})],'vente');
 // Owner decision (25 nov. 2026, migration 055): every sale notice is stored with its category and rule — only VENTE_FONDS
 // is ever proposed to a client; FUSION, APPORT, VENTE_JUDICIAIRE and INDETERMINE stay in the base (INDETERMINE: to read).
 assert.deepEqual(v.events.map(e=>[e.source_id,e.kind,e.sale_rule]),[['A1','VENTE_FONDS','category_purchase'],['A5','FUSION','origin_merger'],['A6','INDETERMINE','no_rule']]);
 assert.equal(v.skippedNotPurchase,2,'the sale notices stored under another kind than VENTE_FONDS');
 // Migration 054: each vente batch carries how many notices each rule decided — ids and counts only.
 assert.deepEqual(v.saleRules,{category_purchase:1,origin_merger:1,no_rule:1});
 assert.deepEqual(parseBodacc([row({})],'creation').saleRules,{},'other families count no sale rule');
});
test('company record: activity, size, legal form, active, objection; a sole trader keeps no name',()=>{
 const body=(o:Record<string,unknown>)=>({results:[{siren:'900000001',nom_complet:'EXEMPLE SAS',nom_raison_sociale:'EXEMPLE SAS',nature_juridique:'5710',activite_principale:'52.10B',
  tranche_effectif_salarie:'12',etat_administratif:'A',opposition_diffusion_commerciale:false,complements:{est_entrepreneur_individuel:false},
  siege:{departement:'77',libelle_commune:'MEAUX'},dirigeants:[{nom:'DUPONT'}],...o}]});
 assert.deepEqual(parseCompany('900000001',body({})),{siren:'900000001',name:'EXEMPLE SAS',naf:'52.10B',legal_form:'5710',employee_band:'12',active:true,individual:false,
  opposition:false,department:'77',commune:'MEAUX',
  // Owner decision (20 Dec. 2026, migration 093): the two raw register fields are kept as read (null when absent).
  statut_diffusion:null,opposition_diffusion_commerciale:false});
 const ei=parseCompany('900000001',body({nature_juridique:'1000',nom_complet:'Jean DUPONT',complements:{est_entrepreneur_individuel:true}}))!;
 assert.deepEqual([ei.individual,ei.name],[true,null]);
 assert.equal(parseCompany('900000001',body({opposition_diffusion_commerciale:true}))!.opposition,true);
 assert.equal(parseCompany('900000001',body({etat_administratif:'C'}))!.active,false);
 assert.equal(parseCompany('900000009',body({})),null,'another SIREN is never taken');
 assert.ok(!JSON.stringify(parseCompany('900000001',body({}))).includes('DUPONT'),'no executive');
});
test('nightly job: two days × three families, then the records asked, within the time budget; a failure is reported, not fatal',async()=>{
 const calls:[string,Record<string,unknown>][]=[];let t=0;
 // Owner decision (20 Dec. 2026): the night pass asks the common register limit (094) before each read; 0 = read granted now.
 const rpc=async(name:string,args:Record<string,unknown>)=>{calls.push([name,args]);return name==='ingest_public_events'?{inserted:(args.p_events as unknown[]).length}:name==='sirens_to_enrich'?['900000001','900000002']:name==='take_register_read'?0:2};
 const fetchJson=async(url:string)=>{t+=100;if(url.includes('recherche-entreprises'))return {results:[{siren:new URL(url).searchParams.get('q'),etat_administratif:'A',nature_juridique:'5710'}]};
  if(url.includes('%22vente%22')&&url.includes('2026-11-14'))throw Error('HTTP_503');return [row({})]};
 const r=await runCollection(rpc,fetchJson,{days:['2026-11-14','2026-11-13'],enrich:{departments:['77'],kinds:['CREATION'],since:'2026-10-15',limit:400},deadline:1e9,now:()=>t,sleep:async()=>{}});
 assert.equal(r.days.length,6);assert.equal(r.days.find(d=>d.error)!.error,'HTTP_503');
 assert.equal(calls.filter(c=>c[0]==='ingest_public_events').length,5);
 assert.deepEqual([r.enriched,r.enrichFailed],[2,0]);
 assert.equal(calls.filter(c=>c[0]==='upsert_company_cache').length,1);
 // Past the deadline nothing more is fetched.
 const late=await runCollection(rpc,fetchJson,{days:['2026-11-14'],enrich:null,deadline:0,now:()=>1000,sleep:async()=>{}});
 assert.deepEqual(late.days,[]);
});
test('enrichment: several requests at once, never more than 7 starts in any second (API limit), stops before the deadline',async()=>{
 // Real timers, time scaled ×20: each answer takes 700 ms, the budget is 55 s (≈ 2.8 s of test). 400 SIRENs to enrich.
 const K=20;const t0=performance.now();const now=()=>(performance.now()-t0)*K;const starts:number[]=[];let upserted=0;
 const sirens=Array.from({length:400},(_,i)=>String(900000000+i));
 const rpc=async(name:string,args:Record<string,unknown>)=>{if(name==='sirens_to_enrich')return sirens;if(name==='upsert_company_cache')upserted+=(args.p_rows as unknown[]).length;return 0};
 const fetchJson=async(url:string)=>{starts.push(now());await new Promise(r=>setTimeout(r,700/K));
  return {results:[{siren:new URL(url).searchParams.get('q'),etat_administratif:'A',nature_juridique:'5710'}]}};
 const r=await runCollection(rpc,fetchJson,{days:[],enrich:{departments:['75'],kinds:['CREATION'],since:'2026-10-15',limit:400},deadline:55000,now,
  sleep:ms=>new Promise(res=>setTimeout(res,ms/K))});
 const s=[...starts].sort((a,b)=>a-b);
 for(let i=7;i<s.length;i++)assert.ok(s[i]-s[i-7]>=1000,`8 starts within ${Math.round(s[i]-s[i-7])} ms`);
 assert.ok(r.enriched>200,`only ${r.enriched} enriched (one at a time gave ~70)`);
 assert.ok(s[s.length-1]<=55000,'nothing starts after the deadline');
 assert.equal(upserted,r.enriched,'every record fetched is stored');
});
test('configuration and wiring: off by default; the two previous Paris days; enrichment only for the departments listed',()=>{
 assert.equal(publicEventsEnabled({}),false);assert.equal(publicEventsEnabled({PUBLIC_EVENTS_COLLECT_ENABLED:'true'}),true);
 assert.deepEqual(enrichDepartments({PUBLIC_EVENTS_ENRICH_DEPARTMENTS:' 75,77 ,2a,999x,75'}),['75','77','2A']);
 const c=collectConfigFrom({},new Date('2026-11-15T02:13:00Z'),{deadline:0,now:()=>0,sleep:async()=>{}});
 assert.deepEqual(c.days,['2026-11-14','2026-11-13']);assert.equal(c.enrich,null);
 const route=read('app/api/cron/collect/route.ts');
 assert.match(route,/if\(!publicEventsEnabled\(process\.env\)\)return json\(\{skipped:'PUBLIC_EVENTS_COLLECT_DISABLED'\}\)/);
 assert.match(route,/cronAuthorized\(request\.headers\.get\('authorization'\),process\.env\.CRON_SECRET\)/);
 assert.match(route,/redirect:'error'/);
 assert.equal(JSON.parse(read('vercel.json')).crons.filter((x:{path:string})=>x.path==='/api/cron/collect').length,1);
});

test('enrichment order: business sales, then head-office moves, then establishments, then creations — the limit applies to the whole',async()=>{
 const asked:unknown[][]=[];const fetched:string[]=[];
 const byKind:Record<string,string[]>={VENTE_FONDS:['900000001','900000002'],TRANSFERT_SIEGE:['900000002','900000003'],ETABLISSEMENT:[],CREATION:['900000004','900000005','900000006']};
 const rpc=async(name:string,args:Record<string,unknown>)=>{if(name==='sirens_to_enrich'){asked.push([args.p_kinds,args.p_limit]);return byKind[(args.p_kinds as string[])[0]!]!.slice(0,args.p_limit as number)}return 0};
 const fetchJson=async(url:string)=>{const q=new URL(url).searchParams.get('q')!;fetched.push(q);return {results:[{siren:q,etat_administratif:'A',nature_juridique:'5710'}]}};
 const report={enriched:0,enrichFailed:0};
 await enrichCompanies(rpc,fetchJson,{enrich:{departments:['75'],kinds:['CREATION','ETABLISSEMENT','TRANSFERT_SIEGE','VENTE_FONDS'],since:'2026-10-18',limit:4},deadline:1e12,now:()=>0,sleep:async()=>{}},report);
 assert.deepEqual(ENRICH_PRIORITY,['VENTE_FONDS','TRANSFERT_SIEGE','ETABLISSEMENT','CREATION']);
 assert.deepEqual(asked,[[['VENTE_FONDS'],4],[['TRANSFERT_SIEGE'],2],[['ETABLISSEMENT'],1],[['CREATION'],1]]);
 assert.deepEqual(fetched.sort(),['900000001','900000002','900000003','900000004'],'a SIREN seen twice is fetched once; the limit is shared');
 assert.equal(report.enriched,4);
});
test('enrichment job: off unless the collection is on and departments are listed; three daily runs after the collection',()=>{
 const rt={deadline:0,now:()=>0,sleep:async()=>{}};
 assert.equal(enrichConfigFrom({PUBLIC_EVENTS_ENRICH_DEPARTMENTS:'75'},new Date('2026-11-18T04:07:00Z'),rt),null);
 assert.equal(enrichConfigFrom({PUBLIC_EVENTS_COLLECT_ENABLED:'true'},new Date('2026-11-18T04:07:00Z'),rt),null);
 const c=enrichConfigFrom({PUBLIC_EVENTS_COLLECT_ENABLED:'true',PUBLIC_EVENTS_ENRICH_DEPARTMENTS:'75,93'},new Date('2026-11-18T04:07:00Z'),rt)!;
 // Owner decision (19 Dec. 2026): ~290 s runs, so up to 1 800 companies a run (was 400 in a minute).
 assert.deepEqual([c.enrich.departments,c.enrich.since,c.enrich.limit],[['75','93'],'2026-10-19',1800]);
 const crons=JSON.parse(read('vercel.json')).crons.filter((x:{path:string})=>x.path.startsWith('/api/cron/enrich/'));
 assert.deepEqual(crons,[{path:'/api/cron/enrich/1',schedule:'7 4 * * *'},{path:'/api/cron/enrich/2',schedule:'7 5 * * *'},{path:'/api/cron/enrich/3',schedule:'7 6 * * *'}]);
 const route=read('app/api/cron/enrich/[slot]/route.ts');
 assert.match(route,/cronAuthorized\(request\.headers\.get\('authorization'\),process\.env\.CRON_SECRET\)/);
 assert.match(route,/new Set\(\['1','2','3'\]\)/);
 // Owner decision (19 Dec. 2026): 300 s functions on Hobby + Fluid compute, the run stops starting reads at ~290 s.
 assert.match(route,/export const maxDuration=300;/);
 assert.match(route,/deadline:started\+290000/);
 assert.doesNotMatch(route,/export async function (POST|PUT|PATCH|DELETE)|request\.(json|text)\(/);
});

test('head-office moves: the three wordings of the registries are read; other changes are not moves',async()=>{
 const {parseBodacc}=await import('../src/collect/bodacc.ts');
 const mk=(d:string,id:string)=>({id,dateparution:'2026-11-17',registre:['910928480'],url_complete:`https://www.bodacc.fr/x/${id}`,numerodepartement:'69',ville:'Limas',cp:'69400',
  listepersonnes:JSON.stringify({personne:{typePersonne:'pm',denomination:'EXEMPLE SAS'}}),modificationsgenerales:JSON.stringify({descriptif:d})});
 const r=parseBodacc([mk('Nouveau siège.','a'),mk('modification survenue sur l\'adresse du siège et l\'adresse de l\'établissement','b'),mk('Modification survenue sur l\'activité, transfert du siège social.','c'),
  mk('Modification de l\'activité.','d'),mk('modification survenue sur l\'adresse de l\'établissement','e')] as any,'modification');
 assert.deepEqual(r.events.map(e=>[e.source_id,e.kind]),[['a','TRANSFERT_SIEGE'],['b','TRANSFERT_SIEGE'],['c','TRANSFERT_SIEGE']]);
});

test('signals of a followed company: « Nouveau siège » and a head-office address change are moves too',async()=>{
 const {classifyAnnouncement}=await import('../src/signals/providers/bodacc.ts');
 for(const d of ['Nouveau siège.','modification survenue sur l\'adresse du siège','Modification survenue sur l\'activité, transfert du siège social.'])
  assert.equal((classifyAnnouncement({familleavis:'modification',familleavis_lib:'Modifications diverses',modificationsgenerales:JSON.stringify({descriptif:d})} as any) as any).type,'new_site',d);
});

test('cancellations and corrections (migration 055): a cancellation is never stored and marks its notice; a correction marks it and is stored',()=>{
 const prev=(issue:string,num:string,pub='BODACC A')=>JSON.stringify({nomPublication:pub,numeroParution:issue,dateParution:'2026-11-17',numeroAnnonce:num});
 const sale=JSON.stringify({vente:{categorieVente:"Achat d'un fonds par une personne morale (insertion provisoire)"}});
 const r=parseBodacc([
  row({id:'A20260223148',typeavis:'annulation',parutionavisprecedent:prev('20260220','4824'),url_complete:'https://www.bodacc.fr/pages/annonces-commerciales-detail/?q.id=id:A20260223148'}),
  row({id:'A20260223200',typeavis:'rectificatif',acte:sale,parutionavisprecedent:prev('20260219','77'),url_complete:'https://www.bodacc.fr/pages/annonces-commerciales-detail/?q.id=id:A20260223200'}),
  row({id:'A20260223300',typeavis:'annulation',parutionavisprecedent:'{oops'}),
  row({id:'A20260223400',typeavis:'annulation',parutionavisprecedent:prev('20260219','78'),listepersonnes:JSON.stringify({personne:{typePersonne:'pp',nom:'DUPONT'}}),url_complete:'https://www.bodacc.fr/x'}),
 ],'vente');
 assert.deepEqual(r.events.map(e=>[e.source_id,e.kind]),[['A20260223200','VENTE_FONDS']],'the correction is the event to use; no cancellation is ever an event');
 assert.deepEqual(r.supersessions,[
  {target_source_id:'A202602204824',status:'ANNULEE',by_source_id:'A20260223148',by_url:'https://www.bodacc.fr/pages/annonces-commerciales-detail/?q.id=id:A20260223148'},
  {target_source_id:'A2026021977',status:'RECTIFIEE',by_source_id:'A20260223200',by_url:'https://www.bodacc.fr/pages/annonces-commerciales-detail/?q.id=id:A20260223200'},
  {target_source_id:'A2026021978',status:'ANNULEE',by_source_id:'A20260223400',by_url:'https://www.bodacc.fr/x'}],
  'an unreadable target marks nothing; the cancellation of a sole trader\'s notice still applies (its target may be a company)');
 assert.equal(previousNoticeId(prev('20260205','362','BODACC B')),'B20260205362');
 assert.equal(previousNoticeId(prev('2026','1')),null);assert.equal(previousNoticeId(null),null);
 assert.match(exportUrl('2026-11-20','vente'),/typeavis%2Cparutionavisprecedent/,'the export asks for the type and the target');
 assert.doesNotMatch(exportUrl('2026-11-20','vente'),/where=[^&]*typeavis/,'every type is read: the cancellations and corrections are needed');
});

test('a cancellation of a head-office move is read even without the words of a move (owner decision, 26 nov. 2026)',()=>{
 const r=parseBodacc([row({id:'B20260226100',typeavis:'annulation',modificationsgenerales:JSON.stringify({descriptif:'Avis d’annulation de l’annonce précédente.'}),
  parutionavisprecedent:JSON.stringify({nomPublication:'BODACC B',numeroParution:'20260220',numeroAnnonce:'4111'}),url_complete:'https://www.bodacc.fr/pages/annonces-commerciales-detail/?q.id=id:B20260226100'})],'modification');
 assert.deepEqual(r.events,[]);
 assert.deepEqual(r.supersessions.map(s=>[s.target_source_id,s.status]),[['B202602204111','ANNULEE']]);
});

// Owner decision (19 Dec. 2026): the enrichment job reads up to 1 800 companies a run (≈ 6 reads/s × 290 s) and counts
// the API's refusals (HTTP 429) apart; the pace stays one start every 170 ms at least.
test('enrichment job: 1 800 a run, 429 counted apart, same pace',async()=>{
 const {enrichConfigFrom}=await import('../src/collect/config.ts');
 const c=enrichConfigFrom({PUBLIC_EVENTS_COLLECT_ENABLED:'true',PUBLIC_EVENTS_ENRICH_DEPARTMENTS:'75'},new Date('2026-12-19T03:00:00Z'),{deadline:0,now:()=>0,sleep:async()=>{}})!;
 assert.equal(c.enrich.limit,1800);
 const {enrichCompanies}=await import('../src/collect/run.ts');
 let t=0;const rpc=async(name:string)=>name==='sirens_to_enrich'?['111111111','222222222']:null;
 const fetchJson=async()=>{throw Error('HTTP_429')};
 const report={enriched:0,enrichFailed:0,rateLimited:0};
 await enrichCompanies(rpc as never,fetchJson as never,{enrich:{departments:['75'],kinds:['CREATION'],since:'2026-12-01',limit:1800},deadline:1e9,now:()=>t,sleep:async(ms:number)=>{t+=ms}},report);
 assert.deepEqual(report,{enriched:0,enrichFailed:2,rateLimited:2});
 assert.match(read('src/collect/run.ts'),/const wait=last\+170-c\.now\(\)/,'pace unchanged');
});

// Owner decision (23 Dec. 2026): the ask to the common limit leaves the queue (each reader asks on its own), the limit
// itself is unchanged, and the night reads by tiers of regions.
test('common limit outside the queue: two night passes at once are never granted more than 6 reads in a second, and no read goes without a grant',async()=>{
 const clock={t:0};const used=new Map<number,number>();const reads:number[]=[];
 const take=async(max:number)=>{clock.t+=120;const w=Math.floor(clock.t/1000);const n=used.get(w)??0;if(n<Math.min(max,6)){used.set(w,n+1);return 0}return 1000-(clock.t%1000)||1};
 const sleep=async(ms:number)=>{clock.t+=ms};
 const pass=(base:number)=>{const sirens=Array.from({length:60},(_,i)=>String(base+i));
  const rpc=async(name:string,args:any)=>name==='take_register_read'?take(args.p_max):name==='sirens_to_enrich'?(args.p_kinds[0]==='CREATION'?sirens:[]):null;
  const fetchJson=async()=>{reads.push(clock.t);clock.t+=30;return {results:[]}};
  return enrichCompanies(rpc as never,fetchJson as never,{enrich:{departments:['75'],kinds:['CREATION'],since:'2026-11-20',limit:60},deadline:1e9,now:()=>clock.t,sleep},{enriched:0,enrichFailed:0});
 };
 await Promise.all([pass(100000000),pass(200000000)]);
 assert.equal(reads.length,120,'both passes read everything');
 for(const [s,n] of used)assert.ok(n<=6,`${n} reads granted in second ${s}`);
 assert.ok([...used.values()].reduce((a,n)=>a+n,0)>=reads.length,'every read was granted first');
});
test('common limit outside the queue: a slow answer from the database no longer slows the pace (real timers)',async()=>{
 const K=20;const t0=performance.now();const now=()=>(performance.now()-t0)*K;const starts:number[]=[];
 const sirens=Array.from({length:200},(_,i)=>String(900000000+i));
 // The database takes 300 ms to answer (round trip), the register 700 ms: the queue used to wait for the first one.
 const rpc=async(name:string)=>{if(name==='take_register_read'){await new Promise(r=>setTimeout(r,300/K));return 0}if(name==='sirens_to_enrich')return sirens;return 0};
 const fetchJson=async(url:string)=>{starts.push(now());await new Promise(r=>setTimeout(r,700/K));return {results:[{siren:new URL(url).searchParams.get('q'),etat_administratif:'A',nature_juridique:'5710'}]}};
 const report={enriched:0,enrichFailed:0};
 await enrichCompanies(rpc as never,fetchJson as never,{enrich:{departments:['75'],kinds:['CREATION'],since:'2026-10-15',limit:200},deadline:20000,now,sleep:ms=>new Promise(r=>setTimeout(r,ms/K))},report);
 const s=[...starts].sort((a,b)=>a-b);
 for(let i=6;i<s.length;i++)assert.ok(s[i]-s[i-6]>=950,`7 starts within ${Math.round(s[i]-s[i-6])} ms`);
 assert.ok(report.enriched>=80,`only ${report.enriched} in 20 s: the ask still waits in the queue (~3 a second)`);
});
test('night order by tiers: regions open to sale (14 days, then 30), then the next regions named by the owner, then the rest',async()=>{
 const {enrichTiers,enrichConfigFrom}=await import('../src/collect/config.ts');
 const {SALE_OPEN_REGIONS}=await import('../src/domain/company-creations.ts');
 // Owner decision (24 Dec. 2026): Auvergne-Rhône-Alpes and Occitanie are open, so they are read with the first ones.
 assert.deepEqual([...SALE_OPEN_REGIONS],['Île-de-France','Normandie','Nouvelle-Aquitaine','Bourgogne-Franche-Comté','Auvergne-Rhône-Alpes','Occitanie','Grand Est','Provence-Alpes-Côte d’Azur','Centre-Val de Loire','Bretagne','Pays de la Loire','Hauts-de-France','Corse']);
 assert.deepEqual(enrichTiers(['31','75','69','974'],'2026-12-23'),[{departments:['31','75','69'],since:'2026-12-09'},{departments:['31','75','69'],since:'2026-11-23'},{departments:['974'],since:'2026-11-23'}]);
 // The middle tier stays, for the next regions the owner names; a region already open never appears twice.
 const next=['Guadeloupe','Occitanie'];
 const t=enrichTiers(['31','50','75','971','974','976'],'2026-12-23',next);
 assert.deepEqual(t,[{departments:['31','50','75'],since:'2026-12-09'},{departments:['31','50','75'],since:'2026-11-23'},
  {departments:['971'],since:'2026-11-23'},{departments:['974','976'],since:'2026-11-23'}]);
 assert.deepEqual(enrichTiers(['974'],'2026-12-23'),[{departments:['974'],since:'2026-11-23'}],'an empty tier is skipped');
 const c=enrichConfigFrom({PUBLIC_EVENTS_COLLECT_ENABLED:'true',PUBLIC_EVENTS_ENRICH_DEPARTMENTS:'75,31,974'},new Date('2026-12-23T04:07:00Z'),{deadline:0,now:()=>0,sleep:async()=>{}})!;
 assert.deepEqual(c.enrich.tiers!.map(x=>x.departments),[['75','31'],['75','31'],['974']]);
 // The run follows the tiers; a SIREN of the 14-day tier met again in the 30-day tier is read once, the room still filled.
 const asked:[string[],string,number][]=[];const fetched:string[]=[];
 const data:Record<string,string[]>={'75,31|2026-12-09':['1','2'],'75,31|2026-11-23':['1','2','3','4'],'974|2026-11-23':['5','6']};
 const rpc=async(name:string,args:any)=>{if(name==='sirens_to_enrich'){asked.push([args.p_departments,args.p_since,args.p_limit]);
  return args.p_kinds[0]==='CREATION'?(data[`${args.p_departments.join()}|${args.p_since}`]??[]).slice(0,args.p_limit):[]}return 0};
 const fetchJson=async(url:string)=>{const q=new URL(url).searchParams.get('q')!;fetched.push(q);return {results:[]}};
 await enrichCompanies(rpc as never,fetchJson as never,{enrich:{...c.enrich,kinds:['CREATION'],limit:5},deadline:1e12,now:()=>0,sleep:async()=>{}},{enriched:0,enrichFailed:0});
 assert.deepEqual(asked.map(a=>a[0].join()),['75,31','75,31','974']);
 assert.deepEqual(fetched.sort(),['1','2','3','4','5'],'tiers in order, no SIREN twice, the limit applies to the whole night');
});
