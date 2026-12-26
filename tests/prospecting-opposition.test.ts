// Guard — Owner request (5 Dec. 2026), « Opposition à la prospection », a permanent rule everywhere (lists, records, monitoring,
// public magnet): a company the register marks as OPPOSED to prospecting is never proposed as a prospect. It may only enter
// the aggregate figures of the public pages. The lists say discreetly how many were left out:
// « N entreprises de votre zone ont refusé la prospection et ne sont pas affichées ».
// Never weaken: any change carries an « Owner decision/request (date) » comment (house rule).
import test from 'node:test';
import assert from 'node:assert/strict';
import {readFileSync,readdirSync} from 'node:fs';
import {consentOf,consentOfCached,isProspectable,opposedHiddenLine,SOLE_TRADERS_SHOWN} from '../src/domain/prospecting-consent.ts';
import {admitRegistryCompany} from '../src/discovery/registry/admission.ts';
import {resolveRegistryZone} from '../src/discovery/registry/zone.ts';
import {RegistryProvider} from '../src/discovery/providers/registry.ts';
import {BodaccSalesProvider} from '../src/discovery/providers/bodacc-sales.ts';
import {lookupConsent} from '../src/discovery/registry/consent-lookup.ts';
import {registryObservations} from '../src/discovery/public-records.ts';
import {summarizeRuns} from '../src/discovery/run-history.ts';
import {DiscoveryInputSchema} from '../src/discovery/types.ts';

const read=(p:string)=>readFileSync(new URL(`../${p}`,import.meta.url),'utf8');
const OPEN={siren:'552100554',statut_diffusion:'O',opposition_diffusion_commerciale:false,etat_administratif:'A',nature_juridique:'5710'};

test('the rule — opposed, partial diffusion, unknown answer, closed, sole trader: never prospectable',()=>{
 assert.equal(consentOf(OPEN),'PROSPECTABLE');assert.equal(isProspectable(OPEN),true);
 assert.equal(consentOf({...OPEN,opposition_diffusion_commerciale:true}),'OPPOSED');
 assert.equal(consentOf({...OPEN,statut_diffusion:'P'}),'OPPOSED','partial diffusion counts as an objection (src/collect/enrich.ts)');
 assert.equal(consentOf({...OPEN,opposition_diffusion_commerciale:undefined}),'UNKNOWN','a register answer without the field is never a yes');
 assert.equal(consentOf(null),'UNKNOWN');
 assert.equal(consentOf({...OPEN,etat_administratif:'C'}),'EXCLUDED');
 assert.equal(consentOf({...OPEN,statut_diffusion:'N'}),'EXCLUDED');
 assert.equal(consentOf({...OPEN,nature_juridique:'1000'}),'EXCLUDED');
 assert.equal(consentOf({...OPEN,complements:{est_entrepreneur_individuel:true}}),'EXCLUDED');
 // Owner decision (5 Dec. 2026, PR C point 4): the sole-trader switch exists and stays OFF until the owner's lawyer agrees.
 assert.equal(SOLE_TRADERS_SHOWN,false);
 assert.equal(consentOfCached({active:true,individual:false,opposition:true}),'OPPOSED');
 assert.equal(consentOfCached({active:true,individual:false,opposition:false}),'PROSPECTABLE');
 assert.equal(consentOfCached(null),'UNKNOWN');
});

test('the mention — the exact sentence, a count only, nothing when no company was left out',()=>{
 assert.equal(opposedHiddenLine(12,'fr'),'12 entreprises de votre zone ont refusé la prospection et ne sont pas affichées.');
 assert.equal(opposedHiddenLine(1,'fr'),'1 entreprise de votre zone a refusé la prospection et n’est pas affichée.');
 assert.equal(opposedHiddenLine(0,'fr'),null);assert.equal(opposedHiddenLine(-1,'fr'),null);
 assert.match(read('src/ui/v2/search/SearchNative.tsx'),/opposedHiddenLine\(c\?\.opposed_hidden\?\?0,locale\)/,'the search results show it');
 assert.match(read('src/ui/v2/dedicated/LeadBase.tsx'),/opposedHiddenLine\(pool\.opposed_hidden\?\?0,'fr'\)/,'the lead base shows it');
 const [run]=summarizeRuns([{id:'r',query:'q',location:'l',categories:[],provider:'registry',status:'completed',started_at:'2026-12-05T10:00:00Z',completed_at:null,result_count:3,metrics:{search_opposed_hidden:7}}]);
 assert.equal(run!.opposed_hidden,7,'the run keeps the count');
 assert.match(read('src/discovery/services.ts'),/search_opposed_hidden:report\.opposed_hidden/);
});

const AURA=resolveRegistryZone('Auvergne-Rhône-Alpes')!;
const company=(o:Record<string,unknown>={})=>({...OPEN,siren:'000000001',nom_raison_sociale:'ACME',activite_principale:'25.62B',tranche_effectif_salarie:'32',
 siege:{region:'84',commune:'69123',libelle_commune:'LYON',etat_administratif:'A',statut_diffusion_etablissement:'O'},matching_etablissements:[],...o});

test('register search — an opposed company is never a candidate, an unknown answer neither; the opposed ones are counted',async()=>{
 assert.equal(admitRegistryCompany(company() as never,AURA).admitted,true,'control');
 const opposed=admitRegistryCompany(company({opposition_diffusion_commerciale:true}) as never,AURA);
 assert.equal(opposed.admitted,false);assert.equal(!opposed.admitted&&opposed.reason,'OPPOSED_TO_PROSPECTING');
 const unknown=admitRegistryCompany(company({opposition_diffusion_commerciale:undefined}) as never,AURA);
 assert.equal(!unknown.admitted&&unknown.reason,'CONSENT_UNKNOWN');
 const sole=admitRegistryCompany(company({nature_juridique:'1000'}) as never,AURA);
 assert.equal(!sole.admitted&&sole.reason,'SOLE_TRADER');
 const results=[company({siren:'000000001'}),company({siren:'000000002',opposition_diffusion_commerciale:true}),company({siren:'000000003',opposition_diffusion_commerciale:true})];
 const fetchImpl=(async()=>new Response(JSON.stringify({results,total_results:3,page:1,per_page:25,total_pages:1}),{status:200})) as typeof fetch;
 const p=new RegistryProvider({fetch:fetchImpl,wait:async()=>{},now:()=>0});
 const hits=await p.searchCompanies(DiscoveryInputSchema.parse({project_id:'p',query:'industriel',location:'Auvergne-Rhône-Alpes',categories:['industriel'],max_results:20,optional_filters:{provider:'registry'}}));
 assert.ok(hits.length>=1&&hits.every(h=>h.siren==='000000001'),'only the open company');
 assert.ok((p.lastSearch?.opposed_hidden??0)>=2,'the opposed ones are counted');
});

const NOW=new Date('2026-11-01T08:00:00Z');
const PURCHASE="Achat d'un fonds par une personne morale (insertion provisoire)";
const fmt=(s:string)=>s.replace(/(\d{3})(\d{3})(\d{3})/,'$1 $2 $3');
const notice=(id:string,siren:string)=>({id,dateparution:'2026-10-29',url_complete:`https://www.bodacc.fr/pages/annonces-commerciales-detail/?q.id=id:${id}`,registre:[siren,fmt(siren)],
 acte:JSON.stringify({vente:{categorieVente:PURCHASE}}),
 listeetablissements:JSON.stringify({etablissement:{origineFonds:'Achat au prix stipulé.',qualiteEtablissement:'Etablissement principal',activite:'Restauration traditionnelle',adresse:{codePostal:'31000',ville:'Toulouse'}}}),
 listepersonnes:JSON.stringify({personne:{typePersonne:'pm',numeroImmatriculation:{numeroIdentification:fmt(siren)},denomination:'SOC '+id}})});
const salesInput=DiscoveryInputSchema.parse({project_id:'p',query:'restauration',location:'Haute-Garonne (31)',categories:[],max_results:20,optional_filters:{provider:'bodacc_sales'}});
const bodaccFetch=(async(u:string|URL)=>String(u).startsWith('https://bodacc-datadila.opendatasoft.com/')
 ?new Response(JSON.stringify({results:[notice('A1','111111111'),notice('A2','222222222'),notice('A3','333333333')]}),{status:200})
 :new Response('down',{status:503})) as typeof fetch;

test('BODACC buyers — the register is asked first: opposed and unknown buyers are never candidates; the opposed are counted',async()=>{
 const verdicts:Record<string,'PROSPECTABLE'|'OPPOSED'|'UNKNOWN'>={'111111111':'PROSPECTABLE','222222222':'OPPOSED','333333333':'UNKNOWN'};
 const p=new BodaccSalesProvider({fetch:bodaccFetch,now:()=>NOW,consent:async s=>new Map(s.map(x=>[x,verdicts[x]??'UNKNOWN']))});
 const out=await p.searchCompanies(salesInput);
 assert.deepEqual(out.map(n=>n.siren),['111111111']);
 assert.equal(p.lastSearch?.opposed_hidden,1);
 assert.equal(p.lastSales?.rejected.OPPOSED_TO_PROSPECTING,1);assert.equal(p.lastSales?.rejected.CONSENT_UNKNOWN,1);
 // With no verdict available at all (no cache, the register down): nobody is proposed.
 const blind=new BodaccSalesProvider({fetch:bodaccFetch,now:()=>NOW});
 assert.deepEqual(await blind.searchCompanies(salesInput),[]);
});

test('consent lookup — the cache first, then a bounded number of register requests; unanswered stays UNKNOWN',async()=>{
 const asked:string[]=[];
 const fetchImpl=(async(u:string|URL)=>{const s=new URL(String(u)).searchParams.get('q')!;asked.push(s);
  return new Response(JSON.stringify({results:[{...OPEN,siren:s,opposition_diffusion_commerciale:s==='000000004'}]}),{status:200})}) as typeof fetch;
 const v=await lookupConsent(['000000001','000000002','000000003','000000004','bad'],{cache:async()=>({'000000001':'OPPOSED','000000002':'PROSPECTABLE'}),fetch:fetchImpl,wait:async()=>{},liveMax:1});
 assert.equal(v.get('000000001'),'OPPOSED');assert.equal(v.get('000000002'),'PROSPECTABLE');
 assert.equal(asked.length,1,'bounded');assert.equal(v.get(asked[0]!),asked[0]==='000000004'?'OPPOSED':'PROSPECTABLE');
 assert.equal([...v.values()].filter(x=>x==='UNKNOWN').length,1,'the rest is UNKNOWN, never a yes');
 assert.ok(!v.has('bad'));
});

test('record — an opposed company keeps its identity facts, never its address nor its executives',()=>{
 const base={siren:'552100554',nom_raison_sociale:'ACME',statut_diffusion:'O',etat_administratif:'A',siege:{adresse:'1 RUE X 75001 PARIS',departement:'75'},
  dirigeants:[{type_dirigeant:'personne physique',nom:'DUPONT',prenoms:'Jean',qualite:'Président'}]};
 const types=(c:object)=>registryObservations(c as never,{rows:[],url:'https://tabular-api.data.gouv.fr/x'},[]).map(o=>o.observation_type.split(':')[0]);
 assert.ok(types({...base,opposition_diffusion_commerciale:false}).includes('REGISTRY_HEADQUARTERS'),'control');
 const opposed=types({...base,opposition_diffusion_commerciale:true});
 assert.ok(opposed.includes('REGISTRY_IDENTITY'));
 assert.ok(!opposed.includes('REGISTRY_HEADQUARTERS')&&!opposed.includes('REGISTRY_EXECUTIVE'),String(opposed));
});

test('record and contact tools — apart, no message, refused by the API and the database',()=>{
 const ui=read('src/ui/v2/prospects/ProspectsV2.tsx');
 // Owner request (25 Dec. 2026): it is in no list any more; its record is apart, with the history and nothing to contact it with
 // (rendered in tests/opposed-never-listed.test.ts).
 assert.match(ui,/isRegistryOpposed\(p\.record\.prospect\)\?<ApartRecord /);
 const apart=ui.slice(ui.indexOf('function ApartRecord('),ui.indexOf('export function ProspectsV2('));
 assert.doesNotMatch(apart,/onGenerate|onApprove|onCopy|onAddChannel|r\.contact|r\.whyCall|onStatus\('Contacté'\)|website/,'no prepare / approve / copy / phone / site / « Marquer contacté »');
 assert.doesNotMatch(ui,/prospect-row-opposed/,'no marked row in the list: the company is not in it');
 const route=read('app/api/v1/[...path]/route.ts');
 assert.match(route,/if\(p\.registry_opposition_at\)return json\(\{error:REGISTRY_OPPOSITION\.error,code:REGISTRY_OPPOSITION\.code\},409\);/,'nothing is generated');
 assert.equal((route.match(/isRegistryOpposition\((insertError|updateError)\)/g)??[]).length,2,'create and approve/copy refusals are answered');
 assert.match(read('src/discovery/public-records-api.ts'),/db\.rpc\('sync_registry_opposition'/);
});

// The latest definition of each SQL list function, across the migrations.
function latest(name:string):string{
 const files=readdirSync(new URL('../db/migrations/',import.meta.url)).filter(f=>f.endsWith('.sql')).sort();
 let body='';
 for(const f of files){const s=read(`db/migrations/${f}`);const i=s.lastIndexOf(`create or replace function public.${name}(`);if(i>=0)body=s.slice(i,s.indexOf('$$;',s.indexOf('$$',i)+2)+3)}
 assert.ok(body,name);return body;
}
test('SQL lists — every list read from the company cache leaves the opposed companies out; the monitoring and the public copies too',()=>{
 for(const f of ['admin_lead_pool','sale_sellers'])assert.match(latest(f),/not c\.opposition/,f);
 assert.match(latest('import_prospect_list'),/coalesce\(\(c->>'opposition'\)::boolean,true\)/,'an imported list without the verdict is skipped');
 assert.match(latest('sale_sellers'),/c\.active/,'only active sellers');
 // Owner decision (6 Dec. 2026, migration 068): the marker is the register's exclusion (any reason, opposition included);
 // the recap and the demo page leave every excluded record out; the demo copy keeps each record's exclusion (it never
 // turns an excluded record into an open one) — tests/registry-exclusion-db.mjs proves it on PostgreSQL.
 assert.match(latest('morning_digest_signals'),/p\.registry_excluded_at is null/);
 assert.match(latest('read_demo_share'),/q\.registry_excluded_at is null/);
 assert.match(latest('claim_demo_share'),/registry_exclusion,registry_excluded_at\)\s*values\([^)]*p\.registry_exclusion,p\.registry_excluded_at\)/);
 assert.match(latest('claim_demo_share'),/set_config\('prospectos\.registry_sync','on',true\)/);
 const m063=read('db/migrations/063_prospecting_opposition.sql');
 assert.match(m063,/create trigger prospects_registry_opposition_lock before insert or update on public\.prospects/);
 assert.match(m063,/create trigger outreach_registry_opposition before insert or update on public\.outreach/);
 assert.match(m063,/create trigger monitored_prospects_registry_opposition before insert or update on public\.monitored_prospects/);
});

test('public pages — aggregate figures only: never a company name or SIREN from the register',()=>{
 for(const f of ['src/components/CompanyCreations.tsx','app/creations-entreprises/[zone]/page.tsx','src/collect/creation-figures.ts'])
  assert.doesNotMatch(read(f),/company_cache|\bsiren\b|nom_raison_sociale/,f);
});
