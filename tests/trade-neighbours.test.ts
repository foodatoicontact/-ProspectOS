// Owner decision (23 Dec. 2026): a guarding company is never announced as « Sécurité incendie », and the businesses next to
// our trades are not taken for them. The real case is SERIS (guarding, 80.10Z), announced « Sécurité incendie » on 23 Dec.
// Withdrawn → UNKNOWN: the screen says it found the company « mais pas encore votre métier » and asks.
import test from 'node:test';
import {strict as assert} from 'node:assert';
import {TABLE} from '../src/onboarding/target-table.ts';
import {decideTrade,fold,type TradeVerdict} from '../src/onboarding/trade.ts';
import {NEIGHBOURS} from '../src/onboarding/neighbours.ts';
import {readPhrase} from '../src/onboarding/api.ts';
const said=(v:TradeVerdict)=>v.kind==='CHOOSE'?v.options.map(t=>t.key):v.kind==='UNKNOWN'?[]:[v.trade.key];

test('guarding is never announced as fire safety, with or without its register code, from a site or a phrase',()=>{
 const sites=['SERIS 1er groupe français sur le marché de la sécurité professionnelle, sécurité, protection, surveillance. Sécurité incendie, SSI, alarme incendie, télésurveillance',
  'Gardiennage et agents de sécurité : sécurité incendie, SSI, rondes, intervention sur alarme incendie','Sécurité privée : gardiennage, extincteur, sécurité incendie'];
 for(const s of sites)assert.ok(!said(decideTrade('80.10Z',s)).includes('securite-incendie'),s);
 for(const s of sites.slice(1))for(const naf of [null,'80.20Z','43.21A','46.69B','70.10Z'])assert.ok(!said(decideTrade(naf,s)).includes('securite-incendie'),`${naf} ${s}`);
 for(const p of ['gardiennage et sécurité incendie','Je vends du gardiennage et de la sécurité incendie à des magasins dans le Rhône','agents de sécurité incendie'])
  assert.ok(!readPhrase(p).trades.some(t=>t.key==='securite-incendie'),p);
});
test('the customers named in a phrase never withdraw what the person sells',()=>{
 assert.deepEqual(readPhrase('je vends des extincteurs aux sociétés de gardiennage').trades.map(t=>t.key),['securite-incendie']);
});
test('the business next door is asked, never announced',()=>{
 const cases:[string,string|null,string][]=[
  ['centre de formation','85.59A','Centre de formation SSIAP, sécurité incendie, extincteur'],
  ['produits ménagers','20.41Z','Fabricant de produits de nettoyage, propreté professionnelle, nettoyage'],
  ['matériel de nettoyage','46.69C','Matériel de nettoyage professionnel, propreté'],
  ['fabricant de peinture','20.30Z','Fabricant de peinture pour la rénovation'],
  ['négoce de matériaux','46.73A','Négoce : plomberie, électricité, menuiserie, peinture'],
  ['agence immobilière','68.31Z','Agence immobilière : maisons et appartements'],
  ['restaurant','56.10A','Brasserie, brasseur de bières artisanales'],
  ['cave à bières','47.25Z','Bières artisanales, brasserie artisanale'],
  ['assureur','65.12Z','Assurance auto, prévoyance, multirisque'],
  ['photographe de mariage','74.20Z','Vidéaste de mariage, tournage'],
  ['télévision','60.20A','Production vidéo, tournage'],
  ['régie d’affichage','73.12Z','Panneau publicitaire, totem, enseigne'],
  ['agence de publicité','73.11Z','Affichage et campagnes de télévision'],
  ['notaire','69.10Z','Office notarial, succession, cession, droit des affaires'],
  ['huissier','69.10Z','Commissaire de justice, constats'],
  ['avocat en droit de la famille','69.10Z','Divorce, garde d’enfants'],
  ['conseil en management','70.22Z','Conseil en stratégie pour dirigeants'],
  ['logiciel de recrutement','62.01Z','Logiciel de recrutement pour agences d’intérim'],
  ['revendeur informatique','47.41Z','Ordinateurs et imprimantes'],
  ['diagnostic immobilier','71.20B','Diagnostics immobiliers, DPE, amiante']];
 for(const [label,naf,site] of cases)assert.deepEqual(decideTrade(naf,site),{kind:'UNKNOWN'},label);
});
test('the real trades are kept — nothing found before is lost',()=>{
 const cases:[string,string|null,string][]=[
  ['securite-incendie','46.69B','Vente et vérification d’extincteurs, désenfumage'],['securite-incendie','28.29B','Sécurité incendie, extincteurs, désenfumage'],
  ['alarme-videoprotection','80.20Z','Alarme avec télésurveillance, vidéosurveillance'],['nettoyage','81.21Z','Nettoyage de bureaux'],
  ['nettoyage','66.30Z','Entreprise de nettoyage professionnel, propreté, nettoyage de bureaux'],['expert-comptable','69.20Z','Cabinet'],
  ['courtage-assurance','66.22Z','Courtier'],['recrutement-interim','78.20Z','Agence d’emploi'],['agence-web-seo','62.01Z','Créateur de site web'],
  ['avocat-affaires','69.10Z','Cabinet d’avocats d’affaires'],['gestion-patrimoine','70.22Z','Structurer, valoriser et transmettre votre patrimoine'],
  ['logiciel-gestion-pme','58.29C','Logiciel de facturation'],['production-video','59.11B','Agence vidéo'],['protection-sociale','65.12Z','Mutuelle santé, prévoyance'],
  ['controle-reglementaire','71.20B','Bureau de contrôle'],['mobilier-bureau','46.65Z','Fauteuils'],['fournisseurs-boissons','46.34Z','Grossiste']];
 for(const [key,naf,site] of cases)assert.ok(said(decideTrade(naf,site)).includes(key),`${key} ${naf} ${site} → ${said(decideTrade(naf,site))}`);
 // Training in cybersecurity is one of our trades: the « training » code never withdraws it.
 assert.deepEqual(said(decideTrade('85.59A','Sensibilisation cybersécurité, phishing')),['formation-cyber']);
});
test('the rule only names trades of the table, in the folded form the comparison uses',()=>{
 for(const [k,r] of Object.entries(NEIGHBOURS)){assert.ok(TABLE.some(t=>t.key===k),k);
  for(const w of [...(r.words??[]),...(r.unless??[]),...(r.needs??[])])assert.equal(fold(w),w,`${k} ${w}`);
  // A trade is never withdrawn by one of its own register codes or words.
  const t=TABLE.find(x=>x.key===k)!;
  for(const c of r.codes??[])assert.ok(!t.recognise.naf.some(n=>n.startsWith(c)||c.startsWith(n)),`${k} ${c}`);
  for(const w of [...(r.words??[]),...(r.unless??[])])assert.ok(!t.recognise.keywords.map(fold).includes(w),`${k} ${w}`)}
});
