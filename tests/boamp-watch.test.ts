// BOAMP public tenders watch (migration 081; owner decisions of 7 and 12 Dec. 2026). Guards:
//  - table v1: insurance brokerage only by its CPV code or « contrat(s) / prestation(s) d'assurance » — never the word
//    « assurance » alone (« assurance qualité »); building works lot by lot, a supply lot never in the building;
//  - trades of the building pre-selected from the activity code (and the site), « Entreprise générale » only for 41.20A/B;
//  - the place of performance read only where the notice declares it — never the buyer's address, never a town name alone;
//  - no contact of a buyer ever leaves the parser; the DILA's mention and the official link on every notice;
//  - collection: fixed host, twice a day at most, the daily quota read on every answer, a clean stop below the floor.
import test from 'node:test';
import assert from 'node:assert/strict';
import {readFileSync} from 'node:fs';
import {matchNotice,BOAMP_TABLE_VERSION,isCivil} from '../src/tenders/table.ts';
import {NAF_CORPS,preselectCorps} from '../src/tenders/corps-naf.ts';
import {placeOf,postalDepartment,NUTS3,execPlace,execPlacesInText,uniqueExecPlaces,communeName} from '../src/tenders/place.ts';
import {readDonnees,toNotice,pubDepartment,decode} from '../src/tenders/parse.ts';
import {collectBoamp,backfillSlice,pageUrl,QUOTA_FLOOR,COLLECT_GAP_HOURS} from '../src/tenders/collect.ts';
import {present,placeLabel,sourceLine,handleBoampWatch,boampWatchEnabled,BOAMP_WATCH_DISABLED} from '../src/tenders/watch-api.ts';
import {dilaReminderDue,DILA_FORUM_URL} from '../src/cockpit/dila-reminder.ts';

const read=(p:string)=>readFileSync(new URL(`../${p}`,import.meta.url),'utf8');
const notice=(title:string,o:Partial<Parameters<typeof matchNotice>[0]>={})=>matchNotice({title,cpv:null,lots:[],types:[],...o});

test('table v1 — courtage: the CPV code or « contrat(s) / prestation(s) d’assurance », never « assurance » alone', ()=>{
 // Owner decision (12 Dec. 2026).
 assert.deepEqual(notice('Mission d’assurance qualité du système d’information',{types:['SERVICES']}).trades,[]);
 assert.deepEqual(notice('Assurance qualité des laboratoires').trades,[]);
 assert.deepEqual(notice('Assurance',{types:['SERVICES']}).trades,[]);
 assert.deepEqual(notice('Passation des contrats d’assurance de la commune',{types:['SERVICES']}).trades,['courtage-assurance']);
 assert.deepEqual(notice('Prestations d\'assurance dommages aux biens',{types:['SERVICES']}).trades,['courtage-assurance']);
 assert.deepEqual(notice('Lot 2 – flotte automobile',{cpv:'66514110',types:['SERVICES']}).trades,['courtage-assurance']);
 // Owner decision (12 Dec. 2026): table v1.3 — historic monuments and stage machinery outside the table, nurse call in electricity.
 assert.equal(BOAMP_TABLE_VERSION,'boamp-v1.3-2026-12-12');
});

test('table v1 — building lot by lot; a supply lot never belongs to the building; generic code + vague title → no trade', ()=>{
 const m=notice('Réhabilitation du groupe scolaire',{cpv:'45000000',types:['TRAVAUX'],lots:[
  {num:'1',title:'Gros œuvre – maçonnerie',cpv:'45262500'},{num:'2',title:'Plâtrerie – faux plafonds',cpv:'45000000'},
  {num:'3',title:'Fourniture de peinture',cpv:'44810000'},{num:'4',title:'Lot divers',cpv:'45000000'}]});
 assert.deepEqual(m.lots.map(l=>[l.num,l.corps]),[['1',['gros-oeuvre']],['2',['platrerie']]]);
 assert.deepEqual(m.trades,['btp-second-oeuvre']);
 // Without a code, a supply of paint is never « peinture ».
 assert.deepEqual(notice('Fourniture de peinture routière',{types:['FOURNITURES']}).trades,[]);
 assert.deepEqual(notice('Travaux de peinture des écoles',{types:['TRAVAUX']}).corps,['peinture']);
 // Owner decision (12 Dec. 2026, v1.2): a works notice naming several trades and no lots → those trades, each one.
 assert.deepEqual(notice('Construction d’une salle : maçonnerie, charpente, électricité',{cpv:'45210000',types:['TRAVAUX']}).corps,['charpente-couverture','electricite','gros-oeuvre']);
 assert.deepEqual(notice('Maintenance des installations de sécurité incendie (SSI)',{cpv:'50413200'}).trades,['securite-incendie']);
 assert.deepEqual(notice('Nettoyage des locaux administratifs',{cpv:'90911200'}).trades,['nettoyage']);
});

test('table v1.1 — from the first real collection: guarding is not fire safety, civil engineering is not « Entreprise générale »', ()=>{
 // Owner-reported correction (12 Dec. 2026): an SSIAP lot of a guarding contract (CPV 79.71) is guarding.
 assert.deepEqual(notice('Prestations de services de sécurité des évènements',{cpv:'79714000',types:['SERVICES'],lots:[
  {num:'3',title:'Agents des services de sécurité incendie (SSIAP)',cpv:'79714000'},{num:'4',title:'Gardiennage',cpv:'79714000'}]}).trades,[]);
 assert.deepEqual(notice('Maintenance des installations de sécurité incendie',{cpv:'50413200',types:['SERVICES']}).trades,['securite-incendie']);
 // A sewer network, a road, a site preparation: civil engineering, never a default « Entreprise générale ».
 for(const cpv of ['45232410','45233140','45111000'])assert.deepEqual(notice('Travaux sur le réseau',{cpv,types:['TRAVAUX']}).corps,[],cpv);
 assert.deepEqual(notice('Construction d’un gymnase',{cpv:'45212200',types:['TRAVAUX']}).corps,['entreprise-generale']);
 assert.deepEqual(matchNotice({title:'ZAC',cpv:'45200000',types:['TRAVAUX'],lots:[{num:'1',title:'VRD',cpv:'45223220'},{num:'2',title:'Éclairage public',cpv:'45421140'}]}).lots.map(l=>l.corps),
  [['terrassement'],['electricite']]);
 assert.equal(decode('Centre hospitalier d&#039;Argenteuil &amp; Cie'),'Centre hospitalier d\'Argenteuil & Cie');
});

test('table v1.2 — guard (owner, 12 Dec. 2026): « Entreprise générale » is the building only; public works match no trade', ()=>{
 // The real notices of the first collection (titles and purchase codes as published).
 const civil:[string,string][]=[
  ['Transformation d\'un terrain de football naturel en gazon synthétique','45212200'],
  ['Rénovation du terrain de football synthétique de Wingersheim les Quatre Bans','45212221'],
  ['Travaux de rénovation du terrain de football en gazon naturel au Parc de la Saussaie à Chevigny-Saint-Sauveur.','45210000'],
  ['Travaux d\'agrandissement du cimetière communal','45215400'],
  ['TRAVAUX DE POSE DE CAVEAUX ET CAVURNES AU CIMETIÈRE DES MAURETTES A ISTRES','45215400'],
  ['Travaux de reconstruction du barrage du lac de Saint Point (25)','45000000'],
  ['Reconstruction du mur de soutènement RD 6 PLERIN La Côte aux ROUX','45000000'],
  ['REHABILITATION DU PLATEAU SPORTIF DE MANGAJOU PHASE 2','45212290'],
  ['Réfection de la voirie et assainissement pluvial RD 241 Av Jean Cailleau','45454100'],
  ['Aménagement du carrefour et des abords de la mairie de VILLEMAUR SUR VANNE-.',''],
 ];
 for(const [title,cpv] of civil){const m=notice(title,{cpv:cpv||undefined,types:['TRAVAUX']});
  assert.deepEqual([m.trades,m.corps],[[],[]],title)}
 // Lot by lot too: a cemetery's lots are not building trades.
 assert.deepEqual(matchNotice({title:'Travaux de construction du 5ème Cimetière',cpv:'45210000',types:['TRAVAUX'],
  lots:[{num:'1',title:'Gros œuvre',cpv:'45262500'},{num:'2',title:'Électricité',cpv:'45310000'}]}).trades,[]);
 // The building stays: a building code, or a title naming a building when the code is absent or general.
 for(const [title,cpv] of [['Travaux de reconstruction du collège Charles Bignon à Oisemont','45210000'],
  ['Travaux de réhabilitation énergétique École Pasteur - Marie Curie','45262690'],
  ['RECONSTRUCTION DU BÂTIMENT MODULAIRE F DE L’UNIVERSITÉ DE MAYOTTE','45210000'],
  ['Construction de 12 logements sociaux','45000000'],['Extension de la mairie','']] as [string,string][])
  assert.deepEqual(notice(title,{cpv:cpv||undefined,types:['TRAVAUX']}).corps,['entreprise-generale'],title);
 // A gymnasium or a dojo filed under a sports code is a building; a precise code of something else never is.
 assert.deepEqual(notice('Construction d’un gymnase',{cpv:'45212200',types:['TRAVAUX']}).corps,['entreprise-generale']);
 assert.deepEqual(notice('Remplacement de deux ascenseurs au lycée',{cpv:'45313100',types:['TRAVAUX']}).corps,[]);
 // A hospital extension divided into lots keeps its building lots, whatever its site code.
 assert.deepEqual(matchNotice({title:'Extension et réhabilitation de l\'accueil des urgences',cpv:'45113000',types:['TRAVAUX'],
  lots:[{num:'1',title:'Gros œuvre',cpv:'45262500'},{num:'2',title:'Plâtrerie',cpv:'45410000'}]}).corps,['gros-oeuvre','platrerie']);
 assert.equal(isCivil('45000000','Construction de vestiaires au stade municipal'),false);
});

test('trades of the building — the owner’s examples; « Entreprise générale » only for 41.20A/B; nothing deduced → nothing ticked', ()=>{
 // Owner decision (12 Dec. 2026): deterministic correspondence, presented before being frozen.
 const ex:[string,string[]][]=[['43.31Z',['platrerie']],['43.32A',['menuiserie']],['43.21A',['electricite']],['43.22A',['cvc-plomberie']],
  ['43.34Z',['peinture']],['43.33Z',['carrelage','sols']],['43.91A',['charpente-couverture']],['43.91B',['charpente-couverture']],
  ['41.20A',['entreprise-generale']],['41.20B',['entreprise-generale']]];
 for(const [naf,corps] of ex)assert.deepEqual([...NAF_CORPS[naf]!].sort(),corps.sort(),naf);
 for(const naf of Object.keys(NAF_CORPS).filter(k=>!k.startsWith('41.20')))assert.equal(NAF_CORPS[naf]!.includes('entreprise-generale'),false,naf);
 for(const naf of ['43.13Z','43.29B','43.39Z','43.99D','43.99E','41.10A',null])assert.deepEqual(preselectCorps(naf,''),{preselected:[],from:null},String(naf));
 // The site adds a trade it names at least twice — never « Entreprise générale ».
 const site='Plaquiste et peintre. Peinture intérieure, peinture extérieure. Tous corps d’état, tous corps d’état, entreprise générale.';
 const p=preselectCorps('43.31Z',site);
 assert.deepEqual(p.preselected,['platrerie','peinture']);assert.equal(p.from,'code+site');
 assert.equal(preselectCorps(null,site).preselected.includes('entreprise-generale'),false);
});

test('place — read only where the notice declares it: postal code, NUTS 3, (NN), exact names; never a town alone', ()=>{
 assert.equal(Object.keys(NUTS3).length,101);
 assert.equal(postalDepartment('77700'),'77');assert.equal(postalDepartment('97139'),'971');assert.equal(postalDepartment('20000'),'2A');assert.equal(postalDepartment('20200'),'2B');
 assert.deepEqual(placeOf(['FRE22 - Oise, 60000 BEAUVAIS']),{departments:['60'],source:'code_postal'});
 assert.deepEqual(placeOf(['FRG04 - Sarthe']),{departments:['72'],source:'nuts'});
 assert.deepEqual(placeOf(['(40) Landes']),{departments:['40'],source:'departement'});
 assert.deepEqual(placeOf(['Département de l’Aveyron']),{departments:['12'],source:'departement'});
 assert.deepEqual(placeOf(['CORSE']),{departments:['2A','2B'],source:'region'});
 // A region is kept only when nothing more precise is declared.
 assert.deepEqual(placeOf(['FR1 - ILE-DE-FRANCE, port de Bonneuil-sur-Marne 94380']),{departments:['94'],source:'code_postal'});
 for(const town of ['Laval','LE MANS','SARREGUEMINES','Plusieurs lieux','Commune de Roubion'])assert.deepEqual(placeOf([town]),{departments:[],source:null},town);
 assert.deepEqual(placeOf(['Montant estimé : 15000 euros']),{departments:[],source:null});
 assert.equal(pubDepartment('6'),'06');assert.equal(pubDepartment('20A'),'2A');assert.equal(pubDepartment('99'),null);
});

// Synthetic notices in the three layouts — each with a buyer's contact person, phone and e-mail in places a careless
// reader would take: none of them may leave the parser, and the buyer's address is never the place of performance.
const CONTACT={nom:'Jeanne Exemple',tel:'01 23 45 67 89',mel:'jeanne.exemple@mairie.example'};
const FNS={FNSimple:{organisme:{nomOfficiel:'Ville d’Exemple',cp:'93700',ville:'Drancy'},initial:{communication:{nomContact:CONTACT.nom,telContact:CONTACT.tel,mailContact:CONTACT.mel},
 natureMarche:{intitule:'Réhabilitation de l’école',codeCPV:{objetPrincipal:{classPrincipale:'45000000'}},lieuExecution:'(77) Seine-et-Marne'},
 lots:{lot:[{numLot:'1',intitule:'Plâtrerie',codeCPV:{objetPrincipal:{classPrincipale:'45410000'}}},{numLot:'2',intitule:'Électricité',codeCPV:{objetPrincipal:{classPrincipale:'45310000'}}}]}}}};
const EFORMS={EFORMS:{ContractNotice:{'ext:UBLExtensions':{x:{'efac:Organizations':{'efac:Organization':[{'efac:Company':{'cac:PostalAddress':{'cbc:PostalZone':'93700','cbc:CountrySubentityCode':{'#text':'FR106'}},
 'cac:Contact':{'cbc:Name':CONTACT.nom,'cbc:Telephone':CONTACT.tel,'cbc:ElectronicMail':CONTACT.mel}}}]}}},
 'cac:ProcurementProject':{'cbc:Name':[{'@languageID':'FRA','#text':'Nettoyage des locaux de la mairie'}],'cac:MainCommodityClassification':{'cbc:ItemClassificationCode':{'#text':'90911200'}}},
 'cac:ProcurementProjectLot':[{'cbc:ID':{'#text':'LOT-0001'},'cac:ProcurementProject':{'cbc:Name':{'#text':'Nettoyage'},'cac:MainCommodityClassification':{'cbc:ItemClassificationCode':{'#text':'90911200'}}}}]}}};
const MAPA={MAPA:{organisme:{correspondantPRM:{nom:CONTACT.nom},adr:{cp:'93700',ville:'DRANCY'},coord:{tel:CONTACT.tel,mel:CONTACT.mel}},
 initial:{description:{objet:'Travaux de peinture de la salle des fêtes'},natureMarche:{travaux:''}}}};
const record=(donnees:unknown,o:Record<string,unknown>={})=>({idweb:'26-123456',nature:'APPEL_OFFRE',famille:'FNS',dateparution:'2026-12-11',
 datelimitereponse:'2027-01-15T12:00:00+00:00',nomacheteur:'Ville d’Exemple',type_marche:['TRAVAUX'],code_departement:['77','93'],objet:'x',
 donnees:JSON.stringify(donnees),url_avis:'https://www.boamp.fr/pages/avis/?q=idweb:26-123456',...o});
const NOW=new Date('2026-12-12T10:00:00Z');

test('parser — no contact of a buyer ever leaves it; the buyer’s address is never the place of performance', ()=>{
 const f=toNotice(record(FNS),NOW)!;
 assert.deepEqual(f.departments,['77']);assert.deepEqual(f.corps,['electricite','platrerie']);assert.equal(f.lots.length,2);
 const e=toNotice(record(EFORMS,{famille:'JOUE',type_marche:['SERVICES']}),NOW)!;
 assert.deepEqual(e.trades,['nettoyage']);assert.deepEqual(e.departments,[],'the organisation’s address (93) is not where the work is done');
 assert.equal(e.placeSource,null);
 const m=toNotice(record(MAPA,{famille:'MAPA'}),NOW)!;
 assert.deepEqual(m.corps,['peinture']);assert.deepEqual(m.departments,[]);
 for(const n of [f,e,m]){
  const s=JSON.stringify(n);
  for(const v of Object.values(CONTACT))assert.equal(s.includes(v),false,v);
  assert.doesNotMatch(s,/@|\+33|\b0[1-9](?:[ .]?\d{2}){4}\b/);
  // Owner decision (12 Dec. 2026, 085): + execPlaces, the places of performance read next to their postal code.
  assert.deepEqual(Object.keys(n).sort(),['buyerOrg','contractTypes','corps','deadline','departments','execPlaces','family','idweb','lots','placeSource','pubDepartments','publishedOn','sourceUrl','tableVersion','title','trades'].sort());
  assert.deepEqual(n.execPlaces,[],'the buyer’s address is never a place of performance');
 }
 // Not an open call for tenders, a closed deadline, a foreign link, or no trade → nothing kept.
 assert.equal(toNotice(record(FNS,{nature:'ATTRIBUTION'}),NOW),null);
 assert.equal(toNotice(record(FNS,{datelimitereponse:'2026-12-01T12:00:00Z'}),NOW),null);
 assert.equal(toNotice(record(FNS,{url_avis:'https://evil.example/?q=idweb:26-123456'}),NOW),null);
 assert.equal(toNotice(record({MAPA:{initial:{description:{objet:'Achat de livres'}}}},{famille:'MAPA',type_marche:['FOURNITURES']}),NOW),null);
 assert.equal(readDonnees('not json'),null);
});

test('085 — places of performance read next to their postal code, never a town name alone, never the buyer’s address', ()=>{
 // Real shapes of the demo 77 notices (12 Dec. 2026).
 assert.deepEqual(execPlacesInText('FR107 - Val-de-Marne, Site les Murets\n17, rue\tdu\tGénéral\tLeclerc 94510 LA QUEUE-EN-BRIE\n94510\nLa queue-en-brie'),
  [{cp:'94510',dep:'94',commune:'LA QUEUE-EN-BRIE'},{cp:'94510',dep:'94',commune:'La queue-en-brie'}]);
 assert.deepEqual(execPlacesInText('FR1 - ILE-DE-FRANCE, Territoire de l’Agence.\nLa liste des sites figure au CCTPS.\n94380\nBonneuil-sur-marne'),[{cp:'94380',dep:'94',commune:'Bonneuil-sur-marne'}]);
 assert.deepEqual(execPlacesInText('Meaux (77100)'),[{cp:'77100',dep:'77',commune:'Meaux'}]);
 assert.deepEqual(execPlacesInText('77100'),[{cp:'77100',dep:'77',commune:null}]);
 assert.deepEqual(execPlacesInText('Meaux'),[],'a town name alone is never resolved');
 assert.deepEqual(execPlacesInText('Surface : 12000 m2'),[]);
 assert.deepEqual(execPlace('75008','PARIS CEDEX 08'),{cp:'75008',dep:'75',commune:'PARIS'});
 assert.equal(communeName('17 rue du Général Leclerc'),null);
 assert.deepEqual(uniqueExecPlaces([{cp:'94510',dep:'94',commune:null},{cp:'94510',dep:'94',commune:'La Queue-en-Brie'},{cp:'94510',dep:'94',commune:'LA QUEUE-EN-BRIE'}]),
  [{cp:'94510',dep:'94',commune:'La Queue-en-Brie'}]);
 const eforms={EFORMS:{ContractNotice:{'ext:UBLExtensions':{x:{'efac:Organizations':{'efac:Organization':[{'efac:Company':{'cac:PostalAddress':{'cbc:CityName':'Drancy','cbc:PostalZone':'93700'}}}]}}},
  'cac:ProcurementProject':{'cbc:Name':{'#text':'Nettoyage des locaux'},'cac:MainCommodityClassification':{'cbc:ItemClassificationCode':{'#text':'90911200'}},
   'cac:RealizedLocation':{'cac:Address':{'cbc:StreetName':'Universcience','cbc:CityName':'Paris','cbc:PostalZone':'75019','cbc:CountrySubentityCode':{'#text':'FR101'}}}}}}};
 assert.deepEqual(readDonnees(JSON.stringify(eforms))!.exec,[{cp:'75019',dep:'75',commune:'Paris'}],'the organisation’s Drancy address is not read');
 const mapa={MAPA:{organisme:{adr:{cp:'93700',ville:'DRANCY'}},initial:{description:{objet:'Peinture',lieuExecution:{cp:'91100',ville:'CORBEIL-ESSONNES'}}}}};
 assert.deepEqual(readDonnees(JSON.stringify(mapa))!.exec,[{cp:'91100',dep:'91',commune:'CORBEIL-ESSONNES'}]);
});

test('085 screen — the place as declared; the zone and the neighbouring departments never mixed; the counter counts the zone', ()=>{
 assert.equal(placeLabel(['94'],[{cp:'94510',dep:'94',commune:'LA QUEUE-EN-BRIE'}]),'La Queue-en-Brie (94)');
 assert.equal(placeLabel(['75'],[{cp:'75019',dep:'75',commune:'Paris'}]),'Paris 19e','said as on the fiches');
 assert.equal(placeLabel(['94'],[{cp:'94270',dep:'94',commune:null}]),'Val-de-Marne (94)');
 assert.equal(placeLabel(['75','77','78','91','92','93','94','95'],[],{source:'region'}),'8 départements (région entière)');
 assert.equal(placeLabel([],[],{pub:['91'],inZone:false}),'Département de publication : Essonne (91), lieu d’exécution non précisé');
 assert.equal(placeLabel([],[],{pub:['77'],inZone:true}),'Publié dans votre département, lieu d’exécution non précisé');
assert.equal(placeLabel(['94'],[{cp:'94380',dep:'94',commune:'Bonneuil-sur-marne'}]),'Bonneuil-sur-Marne (94)');
 const ui=read('src/ui/v2/today/TendersBlock.tsx');
 assert.match(ui,/Marchés publics ouverts dans votre zone · \{items\.length\}/,'the counter counts the zone only');
 assert.match(ui,/<details[^>]*>\s*<summary>Départements voisins · \{near\.length\}<\/summary>/,'neighbours folded under the block');
 assert.match(ui,/near\.map\(t=><TenderItem key=\{t\.id\} t=\{t\}\/>\)/,'same card, same source line, same link');
});

test('085 API — two lists, from the database, never merged', async ()=>{
 const json=(d:unknown,s=200)=>new Response(JSON.stringify(d),{status:s});
 const row=(id:string,o:Record<string,unknown>={})=>({idweb:id,title:'Avis',buyer_org:'Commune',published_on:'2026-12-11',deadline:'2027-01-15T12:00:00Z',
  departments:['77'],place_known:true,contract_types:[],corps:[],lots:[],source_url:`https://www.boamp.fr/pages/avis/?q=idweb:${id}`,rectified:false,...o});
 const db={rpc:async()=>({data:{supported:true,needs_corps:false,trade:'securite-incendie',notices:[row('26-1')],
  neighbours:[row('26-2',{departments:[],place_known:false,pub_departments:['91']})]},error:null})} as never;
 const id='00000000-0000-4000-8000-000000000001';
 const r=await (await handleBoampWatch(new Request(`http://x/api/v1/projects/${id}/boamp`),['projects',id,'boamp'],db,json,{enabled:true}))!.json();
 assert.deepEqual(r.notices.map((n:{id:string})=>n.id),['26-1']);assert.deepEqual(r.neighbours.map((n:{id:string})=>n.id),['26-2']);
 assert.equal(r.neighbours[0].place,'Département de publication : Essonne (91), lieu d’exécution non précisé');
 assert.match(r.neighbours[0].source_line,/^Source : BOAMP – DILA, avis publié le 11\/12\/2026$/);
});

test('screen — « Source : BOAMP – DILA, avis publié le … », the official link, the lots of the chosen trades only', ()=>{
 assert.equal(sourceLine('2026-12-11'),'Source : BOAMP – DILA, avis publié le 11/12/2026');
 assert.equal(placeLabel([]),'Publié dans votre département, lieu d’exécution non précisé');assert.equal(placeLabel(['77']),'Seine-et-Marne (77)');
 const p=present({idweb:'26-1',title:'École',buyer_org:'Commune',published_on:'2026-12-11',deadline:'2027-01-15T12:00:00Z',departments:['77'],place_known:true,
  contract_types:['TRAVAUX'],corps:['platrerie','electricite'],lots:[{num:'1',title:'Plâtrerie',corps:['platrerie']},{num:'2',title:'Électricité',corps:['electricite']}],
  source_url:'https://www.boamp.fr/pages/avis/?q=idweb:26-1',rectified:false},['platrerie']);
 assert.deepEqual(p.lots.map(l=>l.num),['1']);assert.equal(p.url,'https://www.boamp.fr/pages/avis/?q=idweb:26-1');
 const ui=read('src/ui/v2/today/TendersBlock.tsx');
 assert.match(ui,/Voir l’avis officiel/);assert.match(ui,/t\.source_line/);assert.match(ui,/rel="noopener noreferrer"/);
 assert.doesNotMatch(ui,/phone|mail|téléphone|contact/i);
 assert.match(read('src/ui/v2/onboarding/WatchSetup.tsx'),/Cochez vos corps d’état/);
});

test('API — members only (the database decides), read-only', async ()=>{
 const json=(d:unknown,s=200)=>new Response(JSON.stringify(d),{status:s});
 const db={rpc:async()=>({data:null,error:{code:'42501',message:'Project access required'}})} as never;
 const r=await handleBoampWatch(new Request('http://x/api/v1/projects/00000000-0000-4000-8000-000000000001/boamp'),['projects','00000000-0000-4000-8000-000000000001','boamp'],db,json,{enabled:true});
 assert.equal(r!.status,404);
 const post=await handleBoampWatch(new Request('http://x',{method:'POST'}),['projects','00000000-0000-4000-8000-000000000001','boamp'],db,json,{enabled:true});
 assert.equal(post!.status,404);
 assert.equal(await handleBoampWatch(new Request('http://x'),['projects','x','other'],db,json,{enabled:true}),null);
});
// Owner decision (12 Dec. 2026): its own switch, OFF when absent, never TENDERS_ENABLED.
test('API — BOAMP_WATCH_ENABLED: off when absent, nothing read while off',async()=>{
 assert.equal(boampWatchEnabled({}),false);assert.equal(boampWatchEnabled({BOAMP_WATCH_ENABLED:''}),false);
 assert.equal(boampWatchEnabled({BOAMP_WATCH_ENABLED:'false'}),false);assert.equal(boampWatchEnabled({TENDERS_ENABLED:'true'}),false);
 assert.equal(boampWatchEnabled({BOAMP_WATCH_ENABLED:'true'}),true);assert.equal(boampWatchEnabled({BOAMP_WATCH_ENABLED:' 1 '}),true);
 const json=(d:unknown,s=200)=>new Response(JSON.stringify(d),{status:s});
 let read=0;const db={rpc:async()=>{read++;return {data:{supported:true,notices:[]},error:null}}} as never;
 const r=await handleBoampWatch(new Request('http://x'),['projects','00000000-0000-4000-8000-000000000001','boamp'],db,json,{enabled:false});
 assert.equal(r!.status,404);assert.equal((await r!.json()).code,BOAMP_WATCH_DISABLED);assert.equal(read,0);
 const route=(await import('node:fs')).readFileSync(new URL('../app/api/v1/[...path]/route.ts',import.meta.url),'utf8');
 assert.match(route,/handleBoampWatch\(request,path,db,json,\{enabled:boampWatchEnabled\(process\.env\)\}\)/);
});

const page=(rows:unknown[],remaining='5000')=>new Response(JSON.stringify({results:rows}),{headers:{'x-ratelimit-remaining':remaining}});
test('collection — fixed host, at most twice a day, a clean stop when the daily quota runs low', async ()=>{
 assert.match(pageUrl('x','y',0),/^https:\/\/boamp-datadila\.opendatasoft\.com\/api\/explore\/v2\.1\/catalog\/datasets\/boamp\/records\?/);
 const saved:unknown[]=[];const db={rpc:async(fn:string,a:{p?:unknown[]})=>{if(fn==='save_boamp_notices')saved.push(...a.p!);return {data:{saved:1,purged:0,cancelled:0,rectified:0},error:null}}};
 const urls:string[]=[];
 const r=await collectBoamp(db,{now:NOW,oldestKept:'2026-11-01',fetch:(async(u:string,init:RequestInit)=>{urls.push(u);assert.equal(init.redirect,'error');return page(u.includes('APPEL_OFFRE')?[record(FNS)]:[])}) as never});
 assert.equal(r.kept,1);assert.equal(saved.length,1);assert.equal(r.stopped,undefined);
 assert.ok(urls.every(u=>u.startsWith('https://boamp-datadila.opendatasoft.com/')));
 // 085: the open notices saved before the places were read are read again by idweb, at most REFRESH_MAX, and saved with them.
 {const saved2:{idweb:string;exec_places:unknown}[]=[];const asked:string[]=[];
  const db2={rpc:async(fn:string,a:{p?:{idweb:string;exec_places:unknown}[]})=>{if(fn==='boamp_places_to_read')return {data:['26-123456','x-bad'],error:null};
   if(fn==='save_boamp_notices')saved2.push(...a.p!);return {data:{saved:1,purged:0},error:null}}};
  const fns=JSON.parse(JSON.stringify(FNS));fns.FNSimple.initial.natureMarche.lieuExecution='77100 Meaux';
  const r2=await collectBoamp(db2,{now:NOW,oldestKept:'2026-11-01',fetch:(async(u:string)=>{const w=new URL(u).searchParams.get('where')??'';asked.push(w);
   return page(w.includes('idweb in')?[record(fns)]:[])}) as never});
  assert.ok(asked.some(u=>u.includes('idweb in ("26-123456")')),'only well-formed ids are asked');
  assert.equal(r2.refreshed,1);assert.deepEqual(saved2.map(n=>n.exec_places),[[{cp:'77100',dep:'77',commune:'Meaux'}]]);}
 // Twice a day at most.
 const skip=await collectBoamp(db,{now:NOW,lastCollectedAt:new Date(NOW.getTime()-(COLLECT_GAP_HOURS-1)*3600_000),fetch:(async()=>{throw Error('no call')}) as never});
 assert.equal(skip.skipped,'RECENT');
 // Quota below the floor → stop after the answer that said so, nothing more asked.
 let calls=0;
 const q=await collectBoamp(db,{now:NOW,fetch:(async()=>{calls++;return page(Array.from({length:50},()=>record(FNS)),String(QUOTA_FLOOR-1))}) as never});
 assert.equal(q.stopped,'QUOTA');assert.equal(calls,1);
 const busy=await collectBoamp(db,{now:NOW,fetch:(async()=>new Response('',{status:429})) as never});
 assert.equal(busy.stopped,'QUOTA');
 // Backfill: a few older days per run, back to the horizon, then nothing.
 assert.deepEqual(backfillSlice(null,NOW),{from:'2026-12-07',before:'2026-12-10'});
 assert.equal(backfillSlice('2026-11-01',NOW),null);
});

test('jobs and reminder — two daily runs, and the monthly DILA reminder in the cockpit with its link', ()=>{
 const crons=JSON.parse(read('vercel.json')).crons.filter((c:{path:string})=>c.path.startsWith('/api/cron/boamp'));
 assert.equal(crons.length,2);
 assert.equal(dilaReminderDue(new Date('2026-12-03T10:00:00Z')),true);assert.equal(dilaReminderDue(new Date('2026-12-12T10:00:00Z')),false);
 assert.equal(DILA_FORUM_URL,'https://www.data.gouv.fr/fr/datasets/boamp/#/discussions');
 assert.match(read('src/ui/v2/cockpit/DilaReminder.tsx'),/Vérifier les demandes de mise à jour de la DILA/);
 assert.match(read('src/ui/v2/cockpit/CockpitApp.tsx'),/<DilaReminder\/>/);
});

// Owner decisions (12 Dec. 2026) — table v1.3, on the three real notices of the replay that were still « entreprise générale »:
//  - the Monument national de la Résistance aux Glières (code « monuments historiques »): outside the WHOLE table;
//  - the modernisation of the « cintres » of two Lyon theatres: stage machinery is not building work, outside the table;
//  - the replacement of an EHPAD's nurse call: « Électricité » (low voltage), never « entreprise générale ».
test('table v1.3 — guard: historic monuments and stage machinery attach to no trade; a nurse call is electricity',()=>{
 const works={types:['TRAVAUX']};
 for(const [title,cpv] of [['Plateau des Glières - Réfection du Monument National à la Résistance','45212314'],
  ['Restauration de l’église, monument historique classé',null],['Travaux sur monument historique : couverture et charpente','45261000'],
  ['Théâtre de la Croix-Rousse - Modernisation des cintres','45212322'],['Théâtre du Point du Jour - Modernisation des cintres','45212322'],
  ['Remplacement de la machinerie scénique de la salle',null]] as const){
  const m=notice(title,{cpv,...works});
  assert.deepEqual(m,{trades:[],lots:[],corps:[]},title);
 }
 // Even with lots, and whatever another trade's words: a historic monument stays outside the table.
 assert.deepEqual(notice('Monument historique — mise en sécurité incendie et électricité',{cpv:'45212314',lots:[{num:'1',title:'Électricité',cpv:'45311000'},{num:'2',title:'Peinture',cpv:'45442100'}],...works}).trades,[]);
 const call=notice('Remplacement de l\'appel malade de l\'EHPAD du Steïr à Plogonnec',works);
 assert.deepEqual(call.corps,['electricite']);assert.ok(!call.corps.includes('entreprise-generale'));
 assert.deepEqual(notice('Système d’appel-malade du centre hospitalier',works).corps,['electricite']);
 // A theatre or a museum as a building keeps its place: only the stage machinery is out.
 assert.deepEqual(notice('Théâtre municipal — réhabilitation du bâtiment',works).corps,['entreprise-generale']);
});
