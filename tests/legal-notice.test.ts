// Owner decision (6 Dec. 2026, D2): a prospect's SIREN is written automatically only when its own legal notice and the
// register agree (active company, equal name). Guards: label required, Luhn key, VAT key, hosting/agency numbers
// ignored (OVH's own SIRET identifies nothing), several matching numbers = a person chooses, homonym refused, the
// register wins (sole trader, objection, ceased → excluded), never an invented SIREN, polite reading.
// Fixture numbers are built with a valid key in this file (fx()); the register is faked. Only the hosting SIRENs are
// real (read from the register, see src/discovery/legal-notice.ts).
import test from 'node:test';
import {strict as assert} from 'node:assert';
import {readFileSync} from 'node:fs';
import {identifyFromLegalNotice,registryNumbers,pageText,legalNoticeLinks,luhn,vatKey,HOSTING_SIRENS,createPoliteRegistryFetch,exclusionOf,sameName,type Page} from '../src/discovery/legal-notice.ts';
import {SIRENE_SEARCH,type SireneCompany} from '../src/discovery/public-records.ts';

// A key-valid 9-digit fixture number from an 8-digit stem.
const fx=(stem:string)=>{for(let d=0;d<10;d++)if(luhn(stem+d))return stem+d;throw Error('no key')};
const S1=fx('81234567'),S2=fx('81234568'),S3=fx('81234569');
const siret=(siren:string)=>{for(let n=0;n<100000;n++){const s=siren+String(n).padStart(5,'0');if(luhn(s))return s}throw Error('no siret')};
const co=(siren:string,name:string,o:Record<string,unknown>={}):SireneCompany=>({siren,nom_raison_sociale:name,nom_complet:name,statut_diffusion:'O',etat_administratif:'A',
 opposition_diffusion_commerciale:false,activite_principale:'43.34Z',siege:{libelle_commune:'BORDEAUX',siret:siret(siren)},...o} as SireneCompany);
const OVH_SIRET='42476141900045';

function registry(companies:SireneCompany[]){
 const calls:string[]=[];
 const f=(async(input:RequestInfo|URL)=>{const u=new URL(String(input));calls.push(u.href);
  const q=u.searchParams.get('q')??'';
  const results=/^\d{9}$/.test(q)?companies.filter(c=>c.siren===q):companies.filter(c=>(c.nom_raison_sociale??'').toLowerCase().includes(q.toLowerCase().split(' ')[0]));
  return new Response(JSON.stringify({results,total_results:results.length}),{status:200,headers:{'content-type':'application/json'}})}) as typeof fetch;
 return {fetch:f,calls};
}
const site=(...html:string[])=>async():Promise<Page[]>=>html.map((h,i)=>({url:`https://cds.example/${i?'mentions-legales':''}`,html:h}));
const P={name:'CDS Rénovation',city:null,website:'https://cds.example'};
const legal=(body:string)=>`<html><body><h1>Mentions légales</h1>${body}</body></html>`;

test('label required: a bare 9- or 14-digit number is never read as a SIREN',()=>{
 const t=pageText(legal(`<p>Devis n° ${S1} — commande ${siret(S1)}</p><p>Réf. ${S2}</p>`));
 assert.deepEqual(registryNumbers(t).found,[]);
 const ok=registryNumbers(pageText(legal(`<p>SIRET : ${siret(S1).replace(/(\d{3})(\d{3})(\d{3})(\d{5})/,'$1 $2 $3 $4')}</p>`))).found;
 assert.deepEqual(ok.map(f=>[f.siren,f.label]),[[S1,'SIRET']]);
 for(const l of [`RCS Bordeaux B ${S1}`,`R.C.S. de Bordeaux : ${S1}`,`immatriculée au RCS de Bordeaux sous le numéro ${S1.slice(0,3)} ${S1.slice(3,6)} ${S1.slice(6)}`,`N° SIREN ${S1}`])
  assert.deepEqual(registryNumbers(pageText(legal(`<p>${l}</p>`))).found.map(f=>f.siren),[S1],l);
});

test('Luhn: a number with a wrong key is rejected, never corrected',()=>{
 const bad=S1.slice(0,8)+String((Number(S1[8])+1)%10);
 assert.equal(luhn(bad),false);
 const r=registryNumbers(pageText(legal(`<p>SIREN ${bad}</p><p>SIRET ${siret(S1).slice(0,13)}${(Number(siret(S1)[13])+1)%10}</p>`)));
 assert.deepEqual(r.found,[]);assert.equal(r.rejected.filter(x=>x.reason==='INVALID_KEY').length,2);
});

test('VAT: the SIREN is taken from an FR number only when its key is valid',()=>{
 const good=`FR ${String(vatKey(S1)).padStart(2,'0')} ${S1}`,wrong=`FR ${String((vatKey(S1)+1)%97).padStart(2,'0')} ${S1}`;
 assert.deepEqual(registryNumbers(pageText(legal(`<p>N° TVA intracommunautaire : ${good}</p>`))).found.map(f=>[f.siren,f.label]),[[S1,'TVA']]);
 assert.deepEqual(registryNumbers(pageText(legal(`<p>TVA intracommunautaire : ${wrong}</p>`))).found,[]);
 assert.equal(vatKey('424761419'),22,"OVH's published VAT number is FR 22 424 761 419");
});

test('hosting and agency blocks: their numbers are ignored; OVH alone identifies nothing',async()=>{
 const ovh=legal(`<p>Hébergeur : OVH SAS, 2 rue Kellermann, 59100 Roubaix. RCS Lille Métropole 424 761 419. SIRET ${OVH_SIRET}. TVA FR 22 424 761 419</p>`);
 const r=registryNumbers(pageText(ovh));
 assert.deepEqual(r.found,[]);assert.ok(r.rejected.length>=3&&r.rejected.every(x=>x.reason==='HOSTING_SIREN'||x.reason==='PROVIDER_BLOCK'));
 // Even outside any hosting block, a hosting company's number is refused.
 assert.deepEqual(registryNumbers(pageText(legal(`<p>SIRET ${OVH_SIRET}</p>`))).found,[]);
 for(const s of Object.keys(HOSTING_SIRENS))assert.ok(luhn(s),s);
 const reg=registry([co('424761419','OVH')]);
 const id=await identifyFromLegalNotice({name:'OVH',city:null,website:'https://cds.example'},{readPages:site(`<p>SIRET ${OVH_SIRET}</p>`),fetch:reg.fetch});
 assert.notEqual(id.outcome,'IDENTIFIED');assert.equal(id.stats.hosting_rejected,1);
 for(const label of ['Hébergé par','Réalisation :','Conception et réalisation :','Création du site :','Webmaster :','Site réalisé par'])
  assert.deepEqual(registryNumbers(pageText(legal(`<p>Éditeur : CDS Rénovation, SIRET ${siret(S1)}</p><p>${label} Agence Pixel, SIRET ${siret(S2)}</p>`))).found.map(f=>f.siren),[S1],label);
 // A trade word alone (a hotel's « hébergement », a designer's « conception ») does not hide the publisher's number.
 assert.deepEqual(registryNumbers(pageText(legal(`<p>Hôtel, hébergement et séminaires. Conception de cuisines.</p><p>SIRET ${siret(S1)}</p>`))).found.map(f=>f.siren),[S1]);
});

test('IDENTIFIED only when the legal notice and the register agree (active, equal name after normalisation)',async()=>{
 const reg=registry([co(S1,'CDS RENOVATION SARL')]);
 const id=await identifyFromLegalNotice(P,{readPages:site('<p>Accueil</p>',legal(`<p>Éditeur : CDS Rénovation SARL — SIRET ${siret(S1)}</p>`)),fetch:reg.fetch});
 assert.equal(id.outcome,'IDENTIFIED');
 if(id.outcome==='IDENTIFIED'){assert.equal(id.company.siren,S1);assert.equal(id.source.url,'https://cds.example/mentions-legales');assert.match(id.source.excerpt,/SIRET/)}
 assert.ok(sameName('Cds  rénovation.',co(S1,'CDS RENOVATION')));
 assert.ok(sameName('CDS Rénovation',co(S1,'X',{sigle:'CDS RENOVATION'})));
 assert.ok(sameName('Les Bains de Lyon',co(S1,'SARL ABC',{siege:{nom_commercial:'LES BAINS DE LYON'}})));
});

test('homonym or a name that is only close: a candidate, never written',async()=>{
 for(const registered of ['CDS RENOVATION BORDEAUX','CDS RENOV','ABC BATIMENT']){
  const id=await identifyFromLegalNotice(P,{readPages:site(legal(`<p>SIRET ${siret(S1)}</p>`)),fetch:registry([co(S1,registered)]).fetch});
  assert.equal(id.outcome,'CANDIDATES',registered);if(id.outcome==='CANDIDATES'){assert.equal(id.reason,'NAME_MISMATCH');assert.ok(id.candidates.some(c=>c.siren===S1))}
 }
});

test('several different valid numbers matching the name: ambiguous, a person chooses',async()=>{
 const reg=registry([co(S1,'CDS RENOVATION'),co(S2,'CDS RENOVATION')]);
 const id=await identifyFromLegalNotice(P,{readPages:site(legal(`<p>SIRET ${siret(S1)}</p><p>RCS Bordeaux ${S2}</p>`)),fetch:reg.fetch});
 assert.equal(id.outcome,'CANDIDATES');if(id.outcome==='CANDIDATES'){assert.equal(id.reason,'AMBIGUOUS');assert.deepEqual(id.candidates.map(c=>c.siren).sort(),[S1,S2].sort())}
 // The same number repeated (SIRET, RCS, VAT) is one number.
 const one=await identifyFromLegalNotice(P,{readPages:site(legal(`<p>SIRET ${siret(S1)} — RCS Bordeaux ${S1} — TVA FR ${String(vatKey(S1)).padStart(2,'0')}${S1}</p>`)),fetch:reg.fetch});
 assert.equal(one.outcome,'IDENTIFIED');
});

test('the register wins: sole trader, objection, ceased, non-diffusible or unknown status → excluded, even when it agrees',async()=>{
 const cases:Array<[Record<string,unknown>,string]>=[[{nature_juridique:'1000'},'SOLE_TRADER'],[{complements:{est_entrepreneur_individuel:true}},'SOLE_TRADER'],
  [{opposition_diffusion_commerciale:true},'OPPOSED'],[{statut_diffusion:'P'},'OPPOSED'],[{etat_administratif:'C'},'CEASED'],[{statut_diffusion:'N'},'NOT_DIFFUSIBLE'],
  [{opposition_diffusion_commerciale:null},'UNKNOWN_STATUS']];
 for(const [o,reason] of cases){
  const id=await identifyFromLegalNotice(P,{readPages:site(legal(`<p>SIRET ${siret(S1)}</p>`)),fetch:registry([co(S1,'CDS RENOVATION',o)]).fetch});
  assert.equal(id.outcome,'EXCLUDED',reason);if(id.outcome==='EXCLUDED')assert.equal(id.reason,reason);
  assert.equal(exclusionOf(co(S1,'X',o)),reason);
 }
});

test('no SIREN is ever invented: an unknown number, no number, no site → never IDENTIFIED',async()=>{
 const empty=registry([]);
 assert.equal((await identifyFromLegalNotice(P,{readPages:site(legal(`<p>SIRET ${siret(S3)}</p>`)),fetch:empty.fetch})).outcome,'NOT_FOUND');
 assert.equal((await identifyFromLegalNotice(P,{readPages:site(legal('<p>Rien ici.</p>')),fetch:empty.fetch})).outcome,'NOT_FOUND');
 const noSite=await identifyFromLegalNotice({...P,website:null},{readPages:async()=>{throw Error('not called')},fetch:empty.fetch});
 assert.equal(noSite.outcome,'NOT_FOUND');if(noSite.outcome==='NOT_FOUND')assert.equal(noSite.reason,'NO_WEBSITE');
 const down=await identifyFromLegalNotice(P,{readPages:async()=>{throw Error('ECONNRESET')},fetch:empty.fetch});
 assert.equal(down.outcome,'NOT_FOUND');if(down.outcome==='NOT_FOUND')assert.equal(down.reason,'SITE_UNREADABLE');
 // An exact, unique name match without a legal-notice number is a candidate here, not an automatic identification.
 const byName=await identifyFromLegalNotice(P,{readPages:site(legal('<p>Rien.</p>')),fetch:registry([co(S1,'CDS RENOVATION')]).fetch});
 assert.equal(byName.outcome,'CANDIDATES');if(byName.outcome==='CANDIDATES')assert.equal(byName.reason,'NAME_ONLY');
});

// Owner decision (6 Dec. 2026): the excerpt kept as the source is the label and the number only — never the rest of
// the line, which often names a person (publisher, director of publication).
test('excerpt: label + number only, never a person\'s name or the rest of the line',()=>{
 const sp=(s:string)=>`${s.slice(0,3)} ${s.slice(3,6)} ${s.slice(6)}`;
 const page=pageText(legal(`<p>Éditeur : SAS Jean Dupont – MG ELEC, SIREN : ${sp(S1)}, directeur de la publication : Jean Dupont</p>`+
  `<p>Marie Martin, gérante — SIRET ${siret(S2)} — RCS Créteil Marie Martin ${S2}</p><p>Paul Durand, TVA intracommunautaire FR ${String(vatKey(S3)).padStart(2,'0')} ${S3} (Paul Durand)</p>`));
 const found=registryNumbers(page).found;
 assert.deepEqual(found.map(f=>f.siren).sort(),[S1,S2,S2,S3].sort());
 for(const f of found){
  assert.match(f.excerpt,/^(SIREN|SIRET|RCS|TVA) (FR ?)?[0-9][0-9 .]*$/,f.excerpt);
  assert.doesNotMatch(f.excerpt,/Dupont|Jean|Marie|Martin|Paul|Durand|SAS|MG ELEC|gérant|directeur|Créteil/i,f.excerpt);
  assert.ok(f.excerpt.length<=40);
 }
 assert.deepEqual(found.find(f=>f.label==='SIREN')!.excerpt,`SIREN ${sp(S1)}`);
 assert.deepEqual(found.find(f=>f.label==='TVA')!.excerpt,`TVA FR ${String(vatKey(S3)).padStart(2,'0')} ${S3}`);
 // The source code keeps no whole-line excerpt helper.
 assert.doesNotMatch(readFileSync(new URL('../src/discovery/legal-notice.ts',import.meta.url),'utf8'),/lineOf|lastIndexOf\('\\n'/);
});

test('legal-notice links: on the site itself only',()=>{
 const html='<a href="/mentions-legales">Mentions légales</a><a href="https://cds.example/infos">Informations légales</a><a href="https://agence.example/mentions">Mentions légales</a><a href="/contact">Contact</a>';
 assert.deepEqual(legalNoticeLinks(html,'https://www.cds.example/'),['https://www.cds.example/mentions-legales','https://cds.example/infos']);
});

test('polite reading: one request per second per host, robots.txt respected, identifying user agent; register retried on 429',async()=>{
 const src=readFileSync(new URL('../src/discovery/legal-notice.ts',import.meta.url),'utf8');
 assert.match(src,/export function createPoliteSafeFetch\(minIntervalMs=1000/);
 assert.match(src,/respectRobots:true/);assert.match(src,/registrableDomain:domain/);
 assert.match(readFileSync(new URL('../src/discovery/safe-fetch.ts',import.meta.url),'utf8'),/'user-agent': USER_AGENT/);
 let n=0;const base=(async()=>{n++;return n<3?new Response('',{status:429,headers:{'retry-after':'0'}}):new Response('{"results":[]}',{status:200})}) as typeof fetch;
 const f=createPoliteRegistryFetch(base,1,4);
 assert.equal((await f(`${SIRENE_SEARCH}?q=x`)).status,200);assert.equal(n,3);
 await assert.rejects(()=>f('https://example.com/'),/Registry host only/);
});

test('no personal data: no executive is read, an excluded company is reported by its reason only',()=>{
 const src=readFileSync(new URL('../src/discovery/legal-notice.ts',import.meta.url),'utf8');
 assert.doesNotMatch(src,/dirigeants|executivesOf|date_de_naissance/);
});

// ——— « Registres publics » (the app's button, also for the client accounts) ———
import {enrichFromPublicRecords,PublicRecordsError as PRE,type PublicRecordsRepository} from '../src/discovery/public-records.ts';
function repo(o:{website?:string|null;siren?:string|null}={}){
 const saved:Array<{observation_type:string;source_url:string}>=[];let consumed=0;const sirens:string[]=[];
 const r:PublicRecordsRepository={prospectIdentity:async()=>({id:'p1',project_id:'pr1',name:'CDS Rénovation',city:null,website:o.website===undefined?'https://cds.example':o.website,siren:o.siren??null}),
  storedObservations:async()=>[],projectCriteria:async()=>[],consumeAnalysis:async()=>{consumed++},saveObservations:async(_id,obs)=>{saved.push(...obs);return obs},
  fillProspectSiren:async(_id,s)=>{sirens.push(s)}};
 return {r,saved,consumed:()=>consumed,sirens};
}
test('Registres publics: the legal notice identifies before any name search, and its source is kept',async()=>{
 const reg=registry([co(S1,'CDS RENOVATION')]);const x=repo();
 const step=(p:{name:string;city:string|null;website:string|null})=>identifyFromLegalNotice(p,{readPages:site(legal(`<p>SIRET ${siret(S1)}</p>`)),fetch:reg.fetch});
 const res=await enrichFromPublicRecords({repo:x.r,prospectId:'p1',fetch:reg.fetch,legalNotice:step});
 assert.equal(res.company.siren,S1);assert.deepEqual(x.sirens,[S1]);
 const ln=x.saved.find(o=>o.observation_type==='LEGAL_NOTICE_SIREN');assert.ok(ln);assert.equal(ln.source_url,'https://cds.example/');
 assert.ok(reg.calls.filter(c=>c.startsWith(SIRENE_SEARCH)).every(c=>/^\d{9}$/.test(new URL(c).searchParams.get('q')??'')),'no name search');
});
test('Registres publics: ambiguous or another name → the person chooses, nothing consumed nor saved',async()=>{
 const reg=registry([co(S1,'CDS RENOVATION'),co(S2,'CDS RENOVATION')]);const x=repo();
 const step=(p:{name:string;city:string|null;website:string|null})=>identifyFromLegalNotice(p,{readPages:site(legal(`<p>SIRET ${siret(S1)}</p><p>SIREN ${S2}</p>`)),fetch:reg.fetch});
 await assert.rejects(()=>enrichFromPublicRecords({repo:x.r,prospectId:'p1',fetch:reg.fetch,legalNotice:step}),(e:unknown)=>e instanceof PRE&&e.message==='REGISTRY_IDENTITY_REQUIRED'&&e.candidates.length===2);
 assert.equal(x.consumed(),0);assert.equal(x.saved.length,0);assert.deepEqual(x.sirens,[]);
});
test('Registres publics: a SIREN already on the record is reused, the site is not read again',async()=>{
 const reg=registry([co(S1,'CDS RENOVATION')]);const x=repo({siren:S1});
 const res=await enrichFromPublicRecords({repo:x.r,prospectId:'p1',fetch:reg.fetch,legalNotice:async()=>{throw Error('not called')}});
 assert.equal(res.company.siren,S1);
});
test('Registres publics: wiring — the router injects the polite legal-notice step; the record\'s website and SIREN are read',()=>{
 const api=readFileSync(new URL('../src/discovery/public-records-api.ts',import.meta.url),'utf8');
 assert.match(api,/select\('id,project_id,name,city,website,siren'\)/);assert.match(api,/legalNotice:deps\.legalNotice\}/);
 assert.match(readFileSync(new URL('../app/api/v1/[...path]/route.ts',import.meta.url),'utf8'),/legalNotice:legalNoticeStep\(\)\}\);if\(publicRecordsResponse\)/);
});
test('a register or directory page is never read as the company\'s own legal notice (one source only)',async()=>{
 const reg=registry([co(S1,'CDS RENOVATION')]);let read=0;
 for(const w of [`https://annuaire-entreprises.data.gouv.fr/entreprise/${S1}`,'https://www.societe.com/societe/cds','https://www.pappers.fr/entreprise/cds','https://www.facebook.com/cds']){
  const id=await identifyFromLegalNotice({...P,website:w},{readPages:async()=>{read++;return []},fetch:reg.fetch});
  assert.notEqual(id.outcome,'IDENTIFIED',w);assert.equal(id.stats.site,'directory',w);
 }
 assert.equal(read,0,'no directory page is read');
});
