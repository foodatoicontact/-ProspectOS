// The real place of a notice (owner decision, 26 Dec. 2026): the shop taken over, the true department, never at random.
import test from 'node:test';
import assert from 'node:assert/strict';
import {establishmentAddress,noticePlace,SHARED_COURTS} from '../src/collect/notice-place.ts';
import {parseBodacc} from '../src/collect/bodacc.ts';

test('a takeover naming two towns is placed where the shop is, not where its buyer is',()=>{
 assert.deepEqual(noticePlace({ville:'Paris 5e Arrondissement, Barr',cp:'75005, 67140',numerodepartement:'68'},{codePostal:'67140',ville:'Barr'}),{department:'67',commune:'Barr',postal_code:'67140'});
 assert.deepEqual(noticePlace({ville:'Barr, Paris 5e Arrondissement',cp:'67140, 75005',numerodepartement:'75'},{codePostal:'75005',ville:'PARIS'}),{department:'75',commune:'Paris 5e Arrondissement',postal_code:'75005'});
 // One town for two postal codes: the town of the header, else the address's own.
 assert.deepEqual(noticePlace({ville:'Rennes',cp:'35000, 35200',numerodepartement:'35'},{codePostal:'35200',ville:'RENNES'}),{department:'35',commune:'Rennes',postal_code:'35200'});
 // Two towns for one postal code: the address's name tells which; the same town written twice is written once.
 assert.deepEqual(noticePlace({ville:'Runan, Pontrieux',cp:'22260',numerodepartement:'22'},{codePostal:'22260',ville:'PONTRIEUX'}),{department:'22',commune:'Pontrieux',postal_code:'22260'});
 assert.equal(noticePlace({ville:'La Baule-Escoublac, La Baule Escoublac',cp:'44500',numerodepartement:'44'},{codePostal:'44500',ville:'La Baule Escoublac'}).commune,'La Baule-Escoublac');
});

test('several establishments: their address counts only when they share one postal code',()=>{
 const at=(codePostal:string,ville='X')=>({adresse:{codePostal,ville}});
 assert.deepEqual(establishmentAddress([at('06590','Théoule-sur-Mer'),at('06590','Théoule-sur-Mer')]),{codePostal:'06590',ville:'Théoule-sur-Mer'});
 for(const x of [[at('06590'),at('95400')],[],null,{},[{}]])assert.deepEqual(establishmentAddress(x),{},JSON.stringify(x));
});

test('the three courts that cover a neighbouring department: the postal code says the department',()=>{
 assert.deepEqual(SHARED_COURTS,{'90':'25','35':'22','68':'67'});
 assert.equal(noticePlace({ville:'Montbéliard',cp:'25200',numerodepartement:'90'}).department,'25');
 assert.equal(noticePlace({ville:'Belfort',cp:'90000',numerodepartement:'90'}).department,'90');
 assert.equal(noticePlace({ville:'Dinan',cp:'22100',numerodepartement:'35'}).department,'22');
 assert.equal(noticePlace({ville:'Sélestat',cp:'67600',numerodepartement:'68'}).department,'67');
});

test('in doubt, nothing is guessed: the court’s department stays',()=>{
 // A town with its neighbour's postal code, another court, a town of another region, no address at all.
 assert.equal(noticePlace({ville:'Saint-Pierre-Laval',cp:'42620',numerodepartement:'03'}).department,'03');
 assert.equal(noticePlace({ville:'Lyon',cp:'69001',numerodepartement:'90'}).department,'90');
 assert.deepEqual(noticePlace({ville:null,cp:null,numerodepartement:'34'}),{department:'34',commune:null,postal_code:null});
 // Two towns and an address that names neither: as before, both names and no postal code.
 assert.deepEqual(noticePlace({ville:'Laillé, Pont-Péan',cp:'35890, 35131',numerodepartement:'35'},{codePostal:'99999'}),{department:'35',commune:'Laillé, Pont-Péan',postal_code:null});
 assert.deepEqual(noticePlace({ville:'Laillé',cp:'35890',numerodepartement:'xx'}),{department:null,commune:'Laillé',postal_code:'35890'});
});

test('the night’s collection stores that place: the sale’s establishment, the head office of a creation or of a move',()=>{
 const base={typeavis:'annonce',registre:['900000001'],dateparution:'2026-12-20',url_complete:'https://www.bodacc.fr/x',listepersonnes:{personne:{typePersonne:'pm',denomination:'EXEMPLE',adresseSiegeSocial:{codePostal:'35400',ville:'SAINT-MALO'}}}};
 const sale=parseBodacc([{...base,id:'A1',ville:'Marseille 11e Arrondissement, Bain-de-Bretagne',cp:'13011, 35470',numerodepartement:'35',acte:{vente:{categorieVente:'Achat d\'un fonds par une personne morale'}},listeetablissements:{etablissement:{adresse:{codePostal:'35470',ville:'Bain-de-Bretagne'},activite:'Boulangerie'}}}],'vente').events[0]!;
 assert.deepEqual([sale.department,sale.commune,sale.postal_code],['35','Bain-de-Bretagne','35470']);
 const creation=parseBodacc([{...base,id:'A2',ville:'Saint-Malo, Dinard',cp:'35400, 35800',numerodepartement:'35',listeetablissements:{etablissement:{activite:'Conseil'}}}],'creation').events[0]!;
 assert.deepEqual([creation.department,creation.commune,creation.postal_code],['35','Saint-Malo','35400']);
 // A new establishment of a company seated elsewhere: where it opens, never the head office.
 const opened=parseBodacc([{...base,id:'A3',ville:'Saint-Malo, Dinard',cp:'35400, 35800',numerodepartement:'35',listeetablissements:{etablissement:{qualiteEtablissement:'Etablissement secondaire',adresse:{codePostal:'35800',ville:'Dinard'}}}}],'creation').events[0]!;
 assert.deepEqual([opened.kind,opened.commune,opened.postal_code],['ETABLISSEMENT','Dinard','35800']);
});
