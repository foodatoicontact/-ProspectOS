// B — the former head office of a move (migration 079; owner decisions, 7 and 12 Dec. 2026). All data below is fictitious.
import test from 'node:test';
import assert from 'node:assert/strict';
import {readFileSync} from 'node:fs';
import {originFromHistory,originFromRegistry,lookupOrigins,historyUrl,departmentOfPostalCode,LookupUnavailable,BODACC_RECORDS} from '../src/transfer-origin/lookup.ts';
import {lookupPendingOrigins} from '../src/transfer-origin/run.ts';
import {moveSentence,placeLabel,noticeIdOf} from '../src/transfer-origin/format.ts';
import {digestEmail,type DigestSignal} from '../src/digest/morning.ts';
import {withMoves} from '../src/digest/send.ts';
import {moveNoticeOf,withTransferOrigins} from '../src/nba/api.ts';

const SIREN='123456789';
const MOVE={source_id:'B202612010001',published_on:'2026-12-01',commune:'Serris',postal_code:'77700',department:'77'};
const pm=(ville:string,cp:string,extra:Record<string,unknown>={})=>({personne:{typePersonne:'pm',denomination:'EXEMPLE SAS',adresseSiegeSocial:{ville,codePostal:cp},...extra}});
const notice=(id:string,date:string,lp:unknown,o:Record<string,unknown>={})=>({id,dateparution:date,typeavis:'annonce',listepersonnes:lp,
 url_complete:`https://www.bodacc.fr/pages/annonces-commerciales-detail/?q.id=id:${id}`,...o});

test('history — the most recent earlier notice whose head office DIFFERS from the new one (accounts filed at the new address are skipped)',()=>{
 const rows=[
  notice('C202608200001','2026-08-20',pm('Serris','77700')),// accounts filed after the move, published before its notice
  notice('A202403100001','2024-03-10',pm('Drancy','93700')),
  notice('A201901050001','2019-01-05',pm('Bobigny','93000')),
 ];
 const o=originFromHistory(rows,MOVE);
 assert.equal(o.status,'FOUND');
 if(o.status!=='FOUND')return;
 assert.deepEqual([o.source,o.commune,o.postal_code,o.department,o.source_notice_id,o.source_published_on],
  ['BODACC_HISTORY','Drancy','93700','93','A202403100001','2024-03-10']);
 assert.match(o.source_url,/^https:\/\/www\.bodacc\.fr\//);
 assert.equal(moveSentence({status:'FOUND',former:o,new:MOVE}),'A transféré son siège de Drancy (93) à Serris (77)');
});

test('guard (owner, 12 Dec. 2026) — an establishment address is NEVER a former head office',()=>{
 // Only establishments differ from the new place: the secondary establishment, the principal establishment and the list
 // of establishments must all be ignored.
 const rows=[
  notice('A202501010001','2025-01-01',pm('Serris','77700',{adresseEtablissementPrincipal:{ville:'Meaux',codePostal:'77100'}}),
   {listeetablissements:{etablissement:{adresse:{ville:'Chelles',codePostal:'77500'},qualiteEtablissement:'Etablissement secondaire'}}}),
  notice('A202401010001','2024-01-01',{personne:{typePersonne:'pm',adresseEtablissementPrincipal:{ville:'Torcy',codePostal:'77200'}}}),
 ];
 assert.deepEqual(originFromHistory(rows,MOVE),{status:'NOT_FOUND'});
 // The register: only the establishment marked as the FORMER head office, closed. A closed secondary establishment, an
 // open one, or the current head office are never taken.
 const company={siren:SIREN,matching_etablissements:[
  {ancien_siege:false,etat_administratif:'F',est_siege:false,libelle_commune:'Chelles',code_postal:'77500'},
  {etat_administratif:'F',est_siege:false,libelle_commune:'Lagny',code_postal:'77400'},
  {ancien_siege:true,etat_administratif:'A',est_siege:false,libelle_commune:'Meaux',code_postal:'77100'},
  {ancien_siege:true,etat_administratif:'F',est_siege:true,libelle_commune:'Torcy',code_postal:'77200'},
 ]};
 assert.deepEqual(originFromRegistry(company,SIREN,MOVE),{status:'NOT_FOUND'});
 const ok=originFromRegistry({...company,matching_etablissements:[...company.matching_etablissements,
  {ancien_siege:true,etat_administratif:'F',est_siege:false,libelle_commune:'Drancy',code_postal:'93700'}]},SIREN,MOVE);
 assert.equal(ok.status==='FOUND'&&ok.source==='REGISTRY_CLOSED_HEAD_OFFICE'&&ok.commune,'Drancy');
 // The code: no establishment field is ever read.
 const src=readFileSync(new URL('../src/transfer-origin/lookup.ts',import.meta.url),'utf8').split('\n').filter(l=>!l.trim().startsWith('//')).join('\n');
 assert.doesNotMatch(src,/adresseEtablissementPrincipal|listeetablissements|qualiteEtablissement/);
});

test('history — natural persons, cancellations, cancelled notices, the move itself and later notices are skipped',()=>{
 const rows=[
  notice(MOVE.source_id,'2026-11-30',pm('Paris','75011')),
  notice('A202612050001','2026-12-05',pm('Lyon','69003')),// after the move
  notice('A202606010001','2026-06-01',{personne:{typePersonne:'pp',adresseSiegeSocial:{ville:'Melun',codePostal:'77000'}}}),
  notice('A202605010002','2026-05-01',pm('Provins','77160'),{typeavis:'annulation',parutionavisprecedent:{nomPublication:'BODACC A',numeroParution:'20260401',numeroAnnonce:'1'}}),
  notice('A202604011','2026-04-01',pm('Fontainebleau','77300')),// cancelled by the notice above
  notice('A202301010001','2023-01-01',pm('Paris','75011')),
 ];
 const o=originFromHistory(rows,MOVE);
 // Never the move itself, a later notice, a natural person, a cancellation nor the notice it cancels.
 assert.equal(o.status==='FOUND'&&o.source_notice_id,'A202301010001');
 assert.equal(placeLabel({commune:'Paris',postal_code:'75011',department:'75'}),'Paris 11e');
 assert.equal(placeLabel({commune:'PARIS',postal_code:'75116',department:'75'}),'Paris 16e');
 assert.equal(placeLabel({commune:'Lyon',postal_code:'69001',department:'69'}),'Lyon 1er');
});

test('sentences — former known, unknown, same as the new one, no new place',()=>{
 const to={commune:'Serris',postal_code:'77700',department:'77'};
 assert.equal(moveSentence({status:'NOT_FOUND',former:null,new:to}),'A transféré son siège à Serris (77)');
 assert.equal(moveSentence({status:'FOUND',former:to,new:to}),'A transféré son siège à Serris (77)');
 assert.equal(moveSentence({status:'FOUND',former:{commune:'Drancy',postal_code:'93700',department:'93'},new:null}),'A transféré son siège');
 assert.equal(moveSentence(null),'A transféré son siège');
 assert.equal(noticeIdOf('https://www.bodacc.fr/pages/annonces-commerciales-detail/?q.id=id%3AB202612010001'),'B202612010001');
 assert.equal(noticeIdOf('https://example.fr/'),null);
 assert.deepEqual(['20090','20200','97411','77700','x'].map(departmentOfPostalCode),['2A','2B','974','77',null]);
});

const json=(b:unknown,status=200)=>new Response(JSON.stringify(b),{status,headers:{'content-type':'application/json'}});
test('lookup — ONE BODACC request per SIREN, same host, bounded; each move answered from the notices before IT',async()=>{
 const urls:string[]=[];
 const older={...MOVE,source_id:'B202403010001',published_on:'2024-03-01',commune:'Drancy',postal_code:'93700',department:'93'};
 const f=(async(u:string)=>{urls.push(u);return json({results:[
  notice('A202403100001','2024-03-10',pm('Drancy','93700')),
  notice('A201901050001','2019-01-05',pm('Bobigny','93000')),
 ]})}) as typeof fetch;
 const out=await lookupOrigins(SIREN,[MOVE,older],f);
 assert.equal(urls.length,1);
 assert.ok(urls[0]!.startsWith(BODACC_RECORDS+'?'));
 assert.equal(new URL(urls[0]!).searchParams.get('where'),`registre like "123 456 789" and dateparution<date'2026-12-01'`);
 assert.match(urls[0]!,/limit=50/);
 // Latest move (→ Serris): Drancy. Older move (Bobigny → Drancy): Bobigny — never Drancy, the place it moved TO.
 assert.deepEqual(out.map(o=>o.status==='FOUND'?o.commune:null),['Drancy','Bobigny']);
 assert.throws(()=>historyUrl('12345','2026-01-01'));
});

test('lookup — a history that does not answer stores nothing; a silent register is « not found »',async()=>{
 await assert.rejects(lookupOrigins(SIREN,[MOVE],(async()=>json({},503)) as typeof fetch),LookupUnavailable);
 let n=0;
 const f=(async(u:string)=>{n++;if(u.startsWith(BODACC_RECORDS))return json({results:[]});throw Error('ws_closed')}) as typeof fetch;
 assert.deepEqual(await lookupOrigins(SIREN,[MOVE],f),[{status:'NOT_FOUND'}]);
 assert.equal(n,2);
});

test('nightly pass — counts only, unavailable moves left for later, one save call',async()=>{
 const calls:{name:string;args:Record<string,unknown>}[]=[];
 const todo=[{public_event_id:1,siren:SIREN,...MOVE},{public_event_id:2,siren:'987654321',...MOVE,source_id:'B202612010002'}];
 const db={rpc:async(name:string,args:Record<string,unknown>)=>{calls.push({name,args});return {data:name==='transfer_origins_todo'?todo:{saved:1},error:null}}};
 const f=(async(u:string)=>u.includes('987+654+321')||u.includes('987%20654%20321')?json({},500):json({results:[notice('A202403100001','2024-03-10',pm('Drancy','93700'))]})) as typeof fetch;
 const r=await lookupPendingOrigins(db as never,{fetch:f,wait:async()=>{},clock:()=>0});
 assert.deepEqual(r,{todo:2,found:1,not_found:0,unavailable:1,sirens:2,stopped_early:false});
 const save=calls.find(c=>c.name==='save_transfer_origins')!;
 assert.equal((save.args.p_rows as unknown[]).length,1);
 assert.equal(JSON.stringify(r).includes(SIREN),false);
});

test('one formatter — the card and the morning email say the same sentence; a failed read changes nothing',async()=>{
 const move={status:'FOUND' as const,former:{commune:'Drancy',postal_code:'93700',department:'93'},new:{commune:'Serris',postal_code:'77700',department:'77'}};
 const url='https://www.bodacc.fr/pages/annonces-commerciales-detail/?q.id=id:B202612010001';
 const s:DigestSignal={project_name:'Démo',prospect_name:'EXEMPLE SAS',signal_type:'new_site',title:'Transfert de siège',excerpt:'',source_url:url,published_at:'2026-12-01'};
 const [withMove]=await withMoves(async(n,a)=>{assert.equal(n,'transfer_origins');assert.deepEqual(a,{p_notice_ids:['B202612010001']});return {B202612010001:move}},[s]);
 const mail=digestEmail([withMove!],{siteUrl:'https://app.example',unsubscribe:'https://app.example/u',contact:'contact@example.fr'})!;
 assert.match(mail.text,/A transféré son siège de Drancy \(93\) à Serris \(77\)/);
 assert.deepEqual(await withMoves(async()=>{throw Error('down')},[s]),[s]);
 const row={primary_signal_type:'TRANSFERT_SIEGE',explanation:{why_now:[{refs:[{kind:'signal',source_url:url}]}]}};
 assert.equal(moveNoticeOf(row),'B202612010001');
 assert.equal(moveNoticeOf({...row,primary_signal_type:'NEW_LOCATION'}),null);
 const db={rpc:async()=>({data:{B202612010001:move},error:null})};
 assert.deepEqual((await withTransferOrigins(db as never,[row]))[0]!.transfer,move);
 const broken={rpc:async()=>({data:null,error:{message:'x'}})};
 assert.deepEqual(await withTransferOrigins(broken as never,[row]),[row]);
});

test('Today card — a move row shows the move sentence under « Transfert de siège »; without a stored answer, the place as before',async()=>{
 const {CANARY_ROWS}=await import('../src/ui/v2/today/fixture.ts');
 const {cardOf}=await import('../src/nba/today.ts');
 const {v2CardOf}=await import('../src/ui/v2/today/model.ts');
 const base=CANARY_ROWS.find(r=>r.primary_kind==='signal')!;
 const url='https://www.bodacc.fr/pages/annonces-commerciales-detail/?q.id=id:B202612010001';
 const row={...base,primary_signal_type:'TRANSFERT_SIEGE',primary_detail:{...(base.primary_detail??{}),place:'Serris'},
  explanation:{...base.explanation,why_now:[{text:'x',refs:[{kind:'signal',id:'s1',source_url:url}]}]}} as typeof base;
 const moved={...row,transfer:{status:'FOUND' as const,former:{commune:'Drancy',postal_code:'93700',department:'93'},new:{commune:'Serris',postal_code:'77700',department:'77'}}};
 const card=v2CardOf(cardOf(moved),moved,'fr');
 assert.equal(card.signal?.type,'Transfert de siège');
 assert.equal(card.signal?.place,'A transféré son siège de Drancy (93) à Serris (77)');
 assert.notEqual(v2CardOf(cardOf(row),row,'fr').signal?.place,card.signal?.place);
});

test('guard (owner, 12 and 22 Dec. 2026) — the official facts on the card; the recap says three of them, from the same formatter',async()=>{
 const {CANARY_ROWS}=await import('../src/ui/v2/today/fixture.ts');
 const {cardOf}=await import('../src/nba/today.ts');
 const {v2CardOf}=await import('../src/ui/v2/today/model.ts');
 const {withLeads}=await import('../src/digest/send.ts');
 const {readLeadFacts}=await import('../src/transfer-origin/facts.ts');
 const {leadLines,leadText,activityCodeOf,whyNowOf}=await import('../src/transfer-origin/lead.ts');
 const {nafLabel,NAF_LABELS}=await import('../src/domain/naf-labels.ts');
 const url='https://www.bodacc.fr/pages/annonces-commerciales-detail/?q.id=id:B202612010001';
 const move={status:'FOUND' as const,former:{commune:'Drancy',postal_code:'93700',department:'93'},new:{commune:'Serris',postal_code:'77700',department:'77'}};
 // What the database holds (fictitious): the automatic proofs of the prospect, the project's watch profile.
 const evidence=[
  {prospect_id:'p1',excerpt:'Registre national des entreprises — SIREN 123456789 — activité principale (code NAF) : 56.10A — cible : restaurants et bars.',source_url:'https://annuaire-entreprises.data.gouv.fr/entreprise/123456789',created_at:'2026-12-07T20:19:58Z'},
  {prospect_id:'p1',excerpt:'modification survenue sur l’adresse du siège',source_url:url,created_at:'2026-12-07T20:19:58Z'},
  // Owner decision (12 Dec. 2026, audit of the panel): the zone proof of the same notice gives the address the panel says.
  {prospect_id:'p1',excerpt:'Annonce officielle BODACC du 01/12/2026 — nouvelle adresse du siège : 77700 SERRIS — dans la zone enregistrée du projet.',source_url:url,created_at:'2026-12-07T20:19:58Z'},
 ];
 const tables:Record<string,unknown[]>={evidence,watch_profiles:[{project_id:'pr1',trade_key:'securite-incendie'}],signals:[{id:'s1',prospect_id:'p1',project_id:'pr1'}]};
 const q=(t:string)=>{const b:any={select:()=>b,in:()=>b,eq:()=>b,then:(ok:(v:unknown)=>void)=>ok({data:tables[t],error:null})};return b};
 const db={from:q};
 const facts=await readLeadFacts(db,[{key:'r1',prospect_id:'p1',project_id:'pr1',notice_id:'B202612010001'}]);
 // Owner decision (12 Dec. 2026): the facts also carry the address of the notice's zone proof (« place »).
 assert.deepEqual(facts.r1,{naf:'56.10A',trade_key:'securite-incendie',verified_at:'2026-12-07T20:19:58Z',place:'Serris'});
 // The card.
 const base=CANARY_ROWS.find(r=>r.primary_kind==='signal')!;
 const row={...base,primary_signal_type:'TRANSFERT_SIEGE',signal_age_days:8,prospects:{name:'EXEMPLE SAS',siren:'123456789'},transfer:move,lead:facts.r1,
  explanation:{...base.explanation,why_now:[{text:'x',refs:[{kind:'signal',id:'s1',source_url:url}]}]}} as typeof base;
 const card=v2CardOf(cardOf(row),row,'fr');
 const expected={name:'EXEMPLE SAS',event:'Transfert de siège',activity:'Restauration traditionnelle',
  move:'A transféré son siège de Drancy (93) à Serris (77) · il y a 8 jours',
  // Owner decision (12 Dec. 2026): table v3 — a transfer never asserts a move; the need said as frequent.
  // Owner request (27 Dec. 2026): table v11 wording.
  whyNow:'Quand une entreprise transfère son siège, elle revoit souvent sa sécurité incendie (extincteurs, alarme, registre de sécurité).',
  verified:'Vérifiée dans les registres officiels le 7 décembre 2026'};
 assert.deepEqual(card.lead,expected);
 // The email: same facts, read for the recap's signal, through the same formatter.
 const s:DigestSignal={signal_id:'s1',project_name:'Démo',prospect_name:'EXEMPLE SAS',signal_type:'new_site',title:'Transfert de siège',excerpt:'Transfert du siège social',
  source_url:url,published_at:'2026-12-01T00:00:00Z',move};
 const {readDigestLeadFacts}=await import('../src/transfer-origin/facts.ts');
 const [lead]=await withLeads(items=>readDigestLeadFacts(db,items),[s],new Date('2026-12-09T08:00:00Z'));
 assert.deepEqual(lead!.lead,expected);
 const mail=digestEmail([lead!],{siteUrl:'https://app.example',unsubscribe:'https://app.example/u',contact:'contact@example.fr'})!;
 // Owner decision (22 Dec. 2026): the recap says three lines per company, like the record — the event and when, why to call, the
 // official notice; the activity, the verification date and the notice's raw excerpt stay in the app, one tap away.
 assert.equal(leadText(expected).length,5);
 assert.deepEqual(mail.text.split('\n').slice(4,8),[`1. EXEMPLE SAS · ${expected.move}`,`   ${expected.whyNow}`,`   Voir l’annonce : ${url}`,'']);
 assert.doesNotMatch(mail.text,/Restauration traditionnelle|Vérifiée dans les registres|« Transfert du siège social »/);
 assert.doesNotMatch(mail.text,/Correspond à votre cible/);
 // One formatter: the card's model and the email both go through leadLines.
 assert.deepEqual(leadLines({name:'EXEMPLE SAS',eventLabel:'Transfert de siège',naf:'56.10A',move,ageDays:8,tradeKey:'securite-incendie',eventKey:'TRANSFERT',verifiedAt:'2026-12-07T20:19:58Z'}),expected);
 for(const f of ['../src/ui/v2/today/model.ts','../src/digest/send.ts']){
  const src=readFileSync(new URL(f,import.meta.url),'utf8');
  assert.match(src,/leadLines\(/,`${f} uses the shared formatter`);
 }
 // The card itself: the official facts replace « Correspond à votre cible. », with the link to the official notice.
 // Owner request (27 Dec. 2026, one style for ProspectOS): the event and its date first, where, the activity, the reason; the date of
 // the verification is one tap away, in « D'où vient l'information » of the record (tests/prospects-three-lines.test.ts).
 const ui=readFileSync(new URL('../src/ui/v2/today/TodayV2.tsx',import.meta.url),'utf8');
 assert.match(ui,/why=card\.lead\?reasonOf\(card\.lead\.whyNow\):card\.explanation;/);
 assert.deepEqual(card.fresh,{event:'Transfert de siège annoncé il y a 8 jours',place:'de Drancy (93) à Serris (77)'});assert.equal(card.noticeUrl,url);
 const block=ui.slice(ui.indexOf('function FirstCard('),ui.indexOf('function Row('));
 assert.equal(card.detail,'Restaurant, de Drancy (93) à Serris (77)','the activity in everyday words, then where');
 const order=['<Event c={card} first/>','data-lead="why"','href={card.noticeUrl}'].map(k=>block.indexOf(k));
 assert.ok(order.every((v,i)=>v>0&&(i===0||v>order[i-1]!)),'card: in the owner’s order');
 assert.match(readFileSync(new URL('../src/ui/v2/prospects/WhyCallBlock.tsx',import.meta.url),'utf8'),/w\.verified&&/);
 assert.notEqual(card.level2.source?.url,null);
 // Activity: the official INSEE label of the code, never an approximate one; the trade table's own sentence.
 assert.equal(Object.keys(NAF_LABELS).length,732);
 assert.equal(nafLabel('99.99Z'),null);
 assert.equal(activityCodeOf('activité principale (code NAF) : 47.29Z — cible : commerces.'),'47.29Z');
 assert.equal(whyNowOf('securite-incendie','TRANSFERT'),expected.whyNow);
 // A missing fact is left out, never guessed.
 const bare=leadLines({name:'X',eventLabel:'Transfert de siège',naf:null,move:null,ageDays:null,tradeKey:null,eventKey:'TRANSFERT',verifiedAt:null});
 assert.deepEqual([bare.activity,bare.move,bare.whyNow,bare.verified],[null,null,null,null]);
});

test('nightly pass — once a day, after the signals and the automatic verification, before the morning recap; behind CRON_SECRET',()=>{
 const vercel=JSON.parse(readFileSync(new URL('../vercel.json',import.meta.url),'utf8'));
 assert.deepEqual(vercel.crons.filter((c:{path:string})=>c.path==='/api/cron/transfer-origins'),[{path:'/api/cron/transfer-origins',schedule:'3 6 * * *'}]);
 const route=readFileSync(new URL('../app/api/cron/transfer-origins/route.ts',import.meta.url),'utf8');
 assert.match(route,/cronAuthorized/);
});
