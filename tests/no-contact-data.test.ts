// PR D1 — guards of the owner decisions of 5 Dec. 2026:
// - ProspectOS stores NO phone number and NO e-mail address of a prospect: the site analysis says « un numéro est publié
//   sur le site » (PHONE_PUBLISHED, the number masked), every text is masked before it is written (and again by the
//   database, migration 065 — tests/no-contact-data-db.mjs), and « Afficher le téléphone » (B2) is the only way to see one.
// - A phone number or an e-mail address is never a contact channel.
// - A record without a SIREN reads « Entreprise à identifier » (owner request, 26 Dec. 2026): no message,
//   no letter, no phone until the company is identified (D2) — in the interface and in the API.
// - No « ICP » jargon in the interface; the « Information de contexte… » sentence is withdrawn.
import test from 'node:test';
import assert from 'node:assert/strict';
import {readFileSync} from 'node:fs';
import {maskContacts,maskContactsDeep,hasContactData,PHONE_RE,EMAIL_RE,PHONE_PUBLISHED,plainWords} from '../src/domain/contact-mask.ts';
import {ObservationService} from '../src/discovery/observations.ts';
import {toStorageSafeObservation,SupabaseDiscoveryRepository} from '../src/discovery/repository.ts';
import {presentObservation,presentObservations} from '../src/components/evidence-presentation.ts';
import {isUnidentified} from '../src/ui/v2/prospects/model.ts';
import {UNIDENTIFIED_COMPANY,isIdentifiedCompany} from '../src/outreach/workflow.ts';
import {fr} from '../src/i18n/fr.ts';
import {en} from '../src/i18n/en.ts';
import type {Criterion,Prospect} from '../src/domain/core.ts';
import type {StoredObservation} from '../src/discovery/types.ts';

const read=(p:string)=>readFileSync(new URL(p,import.meta.url),'utf8');
const MOBILE='06 12 34 56 78',FIXED='+33 (0)5 56 00 11 22',MAIL='jean.dupont@entreprise.example';
const leaks=(t:string)=>new RegExp(PHONE_RE.source).test(t)||new RegExp(EMAIL_RE.source).test(t)||t.includes('0612345678');
const CONTACT:Criterion={key:'contactability',label:'Contact professionnel joignable',weight:20};

test('mask — phone numbers and e-mail addresses are masked; SIRET, SIREN, UUID, dates and amounts stay intact',()=>{
 for(const [raw,masked] of [[`Tél : ${MOBILE}`,'Tél : [numéro masqué]'],[FIXED,'[numéro masqué]'],['0033 6 12 34 56 78','[numéro masqué]'],['05.56.00.11.22','[numéro masqué]'],
  ['Appelez le 0556001122.','Appelez le [numéro masqué].'],[`Écrire à ${MAIL} !`,'Écrire à [e-mail masqué] !'],[`${MAIL} / ${MOBILE}`,'[e-mail masqué] / [numéro masqué]']])
  assert.equal(maskContacts(raw),masked,raw);
 for(const kept of ['SIRET 82979126800016','SIREN 829 791 268','00000000-0000-4000-8000-000612345678','a1b2c3d4-0612-3456-7890-abcdef012345','Créée le 2017-05-01','Capital 10 000 €','Réf. A0612345678','Code NAF 43.99C'])
  assert.equal(maskContacts(kept),kept,kept);
 assert.deepEqual(maskContactsDeep({tel:MOBILE,list:[MAIL,'ok'],n:3,nested:{a:FIXED}}),{tel:'[numéro masqué]',list:['[e-mail masqué]','ok'],n:3,nested:{a:'[numéro masqué]'}});
 assert.equal(hasContactData(`x ${MOBILE}`),true);assert.equal(hasContactData('https://www.linkedin.com/company/cds'),false);
});

test('database and application mask with the same patterns (migration 065 ↔ contact-mask.ts)',()=>{
 const m=read('../db/migrations/065_no_contact_data.sql');
 // The SQL patterns are the JS ones without the non-capturing marks (POSIX ARE).
 const sqlOf=(re:RegExp)=>re.source.replace(/\(\?:/g,'(');
 assert.ok(m.includes(`'${sqlOf(PHONE_RE)}'`),'phone pattern');
 assert.ok(m.includes(`'${sqlOf(EMAIL_RE)}'`),'e-mail pattern');
 assert.ok(m.includes("'[numéro masqué]'")&&m.includes("'[e-mail masqué]'"));
});

test('site analysis — a page with a mobile and an e-mail: « un numéro est publié », never the number nor the address',()=>{
 const html=`<html><head><title>CDS Rénovation — ${MOBILE}</title></head><body><p>Maçonnerie et rénovation.</p><p>Contact : ${MOBILE} ou ${MAIL}</p><footer>Tél. ${FIXED}</footer></body></html>`;
 for(const criteria of [[CONTACT],[{key:'x',label:'Rénovation de façades',weight:10}]]){
  const obs=new ObservationService().extract(html,'https://cds.example/',criteria,'official_website',new Date('2026-12-05T12:00:00Z'));
  for(const o of obs)for(const t of [o.source_excerpt,o.claim,o.source_title])assert.ok(!leaks(t),`${o.observation_type}: ${t}`);
  const phone=obs.find(o=>o.observation_type===PHONE_PUBLISHED);
  assert.ok(phone,'the page publishes a number: said, not stored');
  assert.match(phone.claim,/publié sur le site/);assert.match(phone.source_excerpt,/\[numéro masqué\]/);
  assert.ok(!obs.some(o=>o.observation_type==='PHONE_RAW'),'the former type that carried the number is never written');
 }
});

test('storage — every observation is masked again right before it is written (any extraction path)',()=>{
 const raw={criterion:null,observation_type:'ICP_SIGNAL:contact',claim:`Joignable au ${MOBILE}`,value:null,status:'OBSERVED' as const,source_url:'https://x.example',source_title:`Contact ${MAIL}`,
  source_excerpt:`Écrivez à ${MAIL}`,source_type:'official_website' as const,confidence:.5,collected_at:'2026-12-05T00:00:00Z',expires_at:'2027-03-05T00:00:00Z',content_hash:'h'};
 const safe=toStorageSafeObservation(raw);
 for(const t of [safe.claim,safe.source_title,safe.source_excerpt])assert.ok(!leaks(t),t);
});

test('storage — a search result is written without its phone number, payloads masked',async()=>{
 const calls:Array<{fn:string;args:any}>=[];
 const chain:any={select:()=>chain,eq:()=>chain,single:async()=>({data:{id:'run'},error:null})};
 const db:any={from:()=>chain};
 const writer:any={db:{rpc:async(fn:string,args:any)=>{calls.push({fn,args});return {data:[],error:null}}},userId:'u'};
 const repo=new SupabaseDiscoveryRepository(db,writer);
 const candidate:any={name:'CDS',website:'https://cds.example',phone:MOBILE,address:'101 route Poujade 33190 Pondaurat',city:'Pondaurat',source_url:'https://cds.example',source_title:`CDS ${MOBILE}`,
  raw_metadata:{tel:MOBILE,mail:MAIL},deduplication_key:'k'};
 await repo.saveResults({id:'run'} as any,[{candidate,dedupe:{status:'unique',duplicate_of:null,reason:null} as any}]);
 const row=calls[0].args.p_rows[0];
 assert.equal(row.phone,null);assert.ok(!leaks(JSON.stringify(row)),JSON.stringify(row));
 assert.equal(row.address,'101 route Poujade 33190 Pondaurat','a postal address is the company\'s, kept');
});

test('display — a row written before 065 never shows its number; no « Information de contexte » sentence; no « ICP »',()=>{
 const base={criterion:null,value:null,status:'OBSERVED',source_url:'https://cds.example/contact',source_title:'Contact',source_type:'official_website',confidence:.9,
  collected_at:'2026-12-01T00:00:00Z',expires_at:'2027-03-01T00:00:00Z',content_hash:'h',prospect_id:'p',organization_id:'o',evidence_id:null,review_status:'NOT_VERIFIED'};
 const legacy={...base,id:'1',observation_type:'PHONE_RAW',claim:'Numéro public présent ; usage commercial non déduit',source_excerpt:MOBILE} as unknown as StoredObservation;
 const rule={...base,id:'2',observation_type:'GENERIC_KEYWORD_MATCH',claim:'Correspondance proposée avec la règle ICP : façades — extrait à vérifier',source_excerpt:`Contact ${MAIL}`} as unknown as StoredObservation;
 for(const locale of ['fr','en'] as const){
  const cards=[presentObservation(legacy,[CONTACT],locale),presentObservation(rule,[CONTACT],locale)];
  for(const c of cards){
   assert.ok(!leaks(c.row.source_excerpt)&&!leaks(c.row.claim),c.row.source_excerpt);
   assert.equal(c.note===fr['evidence.contextNote']||c.note===en['evidence.contextNote'],false,'no context sentence');
   assert.doesNotMatch(`${c.title} ${c.subtitle??''} ${c.note??''} ${c.row.claim}`,/\bICP\b|Information de contexte/);
  }
  assert.equal(cards[0].title,locale==='fr'?'Numéro de téléphone publié sur le site':'Phone number published on the website');
 }
 assert.equal(plainWords('Correspondance proposée avec la règle ICP : x'),'Correspondance proposée avec une règle de votre cible : x');
 const view=presentObservations([legacy,rule],[CONTACT],'fr');
 for(const c of [...view.proposals,...view.others])assert.ok(c.note!==fr['evidence.contextNote']&&!/Information de contexte/.test(c.note??''));
 const source=read('../src/components/evidence-presentation.ts');
 assert.doesNotMatch(source.split('\n').filter(l=>!l.trim().startsWith('//')).join('\n'),/evidence\.contextNote/,'the sentence is never used');
});

test('interface — no « ICP » in any dictionary value, in the recommendations\' sentences nor in the API\'s messages',()=>{
 for(const [name,dict] of [['fr',fr],['en',en]] as const)for(const [k,v] of Object.entries(dict))assert.doesNotMatch(String(v),/\bICP\b/,`${name} ${k}`);
 for(const f of ['../src/nba/engine.ts','../src/nba/today.ts','../src/server/user-declared.ts','../app/api/v1/[...path]/route.ts','../src/discovery/strategies/generic.ts','../src/discovery/strategies/icp-intents.ts']){
  const code=read(f).split('\n').filter(l=>!/^\s*(\/\/|\*)/.test(l)).join('\n');
  // Only the human-language strings: quoted or template text that contains a space (identifiers and keys never do).
  // A sentence a person reads: « ICP » next to French words (a pattern that recognizes a stored sentence is not one).
  for(const l of code.split('\n').map(x=>x.replace(/\s\/\/\s.*$/,'')))assert.doesNotMatch(l.replace(/\/[^/\n]*ICP[^/\n]*\/[gimsuy]*/g,''),/\bICP\b(?!_)[^'`\n]*[a-zé]|[a-zé’'] (de l’|à l’|votre |cet |hors )?ICP\b/,`${f}: ${l.trim().slice(0,100)}`);
 }
});

test('channels — the API never records a phone number or an e-mail address as a contact channel',()=>{
 const route=read('../app/api/v1/[...path]/route.ts');
 const channels=route.slice(route.indexOf("if(resource==='channels'&&request.method==='POST'){"),route.indexOf("if(resource==='outreach'&&request.method==='POST'){"));
 assert.match(channels,/if\(body\.kind==='phone'\|\|body\.kind==='email'\|\|hasContactData\(String\(body\.value\?\?''\)\)\|\|hasContactData\(String\(body\.source_url\?\?''\)\)\)return json\(\{error:[^}]*code:'CONTACT_DATA_NOT_STORED'\},400\);/);
 assert.match(channels,/!\['form','linkedin','whatsapp','instagram'\]\.includes\(body\.kind\)/);
 assert.ok(channels.indexOf("code:'CONTACT_DATA_NOT_STORED'")<channels.indexOf("db.from('channels').insert"),'refused before any write');
});

// Owner request (26 Dec. 2026): the label is « Entreprise à identifier », with one plain sentence; the refusal of the API is unchanged.
test('unidentified company — « Entreprise à identifier »; no message, letter nor phone',()=>{
 const p=(siren:string|null)=>({id:'p',name:'X',siren} as unknown as Prospect);
 assert.equal(isUnidentified(p(null)),true);assert.equal(isUnidentified(p('12345')),true);assert.equal(isUnidentified(p('829791268')),false);
 assert.equal(isIdentifiedCompany({siren:'829791268'}),true);assert.equal(isIdentifiedCompany({siren:null}),false);assert.equal(isIdentifiedCompany(null),false);
 assert.match(UNIDENTIFIED_COMPANY.error,/^Entreprise non identifiée : opposition à la prospection non vérifiée\./);
 // The record: the sentence shown, the message section replaced by it (no « Préparer le message »), the contact sheet
 // (executive, letter, phone) not rendered.
 const ui=read('../src/ui/v2/prospects/ProspectsV2.tsx');
 assert.ok(ui.includes("unidentified:TO_IDENTIFY.fr,unidentifiedNote:'Entreprise à identifier : tant que son numéro SIREN n’est pas connu, on ne peut pas savoir si elle s’est opposée à la prospection. Le contact reste fermé.'"));
 // Owner decision (26 Dec. 2026): a fictional example is closed the same way, with its own sentence.
 assert.match(ui,/ const unidentified=isUnidentified\(pr\)\|\|fictional,closedNote=fictional\?t\.fictionalNote:t\.unidentifiedNote,/);
 assert.match(ui,/busy=\{busy\} closed=\{unidentified\?closedNote:null\} main=\{!simple\}\/>/);
 assert.match(ui,/ if\(closed\)return <Section id="pos-prec-message" title=\{t\.message\}><p className="pos-psec__muted" role="note" data-testid="record-outreach-unidentified">\{closed\}<\/p><\/Section>;/);
 const outreach=ui.slice(ui.indexOf('function Outreach('),ui.indexOf('function Record('));
 assert.ok(outreach.indexOf('if(closed)return')<outreach.indexOf('onClick={o.onGenerate}'),'no « Préparer le message » button');
 assert.match(ui,/\{!unidentified&&r\.contact\}/);
 assert.match(ui,/\{unidentified&&<p className="pos-psec__muted" role="note" data-testid="record-unidentified-note"><b>\{closedNote\}<\/b><\/p>\}/);
 // The API: nothing generated for an unidentified company, and none of its messages approved or copied.
 const route=read('../app/api/v1/[...path]/route.ts');
 assert.match(route,/ if\(!isIdentifiedCompany\(p\)\)return json\(\{error:UNIDENTIFIED_COMPANY\.error,code:UNIDENTIFIED_COMPANY\.code\},409\);\n const project=/);
 assert.match(route,/ if\(action==='APPROVED'\|\|action==='USED'\)\{const target=await checked\(db\.from\('outreach'\)\.select\('prospect_id,prospects\(siren\)'\)\.eq\('id',id\)\.single\(\)\);if\(!isIdentifiedCompany\(target\?\.prospects\)\)return json\(\{error:UNIDENTIFIED_COMPANY\.error,code:UNIDENTIFIED_COMPANY\.code\},409\)\}/);
 // The letter and the phone are only reachable with a SIREN (page.tsx renders the contact sheet only then; both
 // server handlers refuse a record without one).
 assert.match(read('../app/page.tsx'),/contact:mode==='live'&&\(current as \{siren\?:string\|null\}\)\.siren\?<v2\.ContactSheet/);
 for(const f of ['../src/contact/contact-api.ts','../src/contact/phone-api.ts'])assert.match(read(f),/siren/);
});
