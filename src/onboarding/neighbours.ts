// Owner decision (23 Dec. 2026): a guarding company is never announced as « Sécurité incendie » — nor any business taken for
// the one next to it (a notary for a business lawyer, a restaurant for a drinks supplier, an insurer for a broker…). A trade
// is WITHDRAWN when the register or the site says it is another business; the person is then asked, never told. This file only
// ever removes a trade: it never adds one nor chooses. Pure, no network, no AI; the trade table itself is unchanged.
//  codes   register codes of another business: the words of the site are not enough
//  words   the site names another business: withdrawn, whatever the code
//  unless  the same, only when the site has none of the trade's own words
//  needs   a register code of the trade too broad to name it alone (69.10Z is every lawyer, notary and bailiff; 70.22Z any
//          consultant): the site must show one of these words. When the site says nothing at all and the code names several
//          trades, they stay offered as a choice (a question, not an announcement)
import type {Trade} from './target-table.ts';

type Rule={codes?:string[];words?:string[];unless?:string[];needs?:string[]};
const GUARDING=['gardiennage','agent de securite','agents de securite','securite privee','securite humaine','surveillance humaine'];
// Never one of our trades by its words alone: teaching, public bodies, associations, press, radio and television.
const NEVER=['58.1','60.','84.','85.','94.'];
const TRAINING='formation-cyber';
export const NEIGHBOURS:Readonly<Record<string,Rule>>=Object.freeze({
 'securite-incendie':{codes:['80.10Z'],words:GUARDING,needs:['incendie','extincteur','extincteurs','desenfumage','ssi','alarme','alarmes']},
 'alarme-videoprotection':{words:GUARDING},
 'agence-web-seo':{needs:['web','site','sites','internet','digital','digitale','numerique','seo','referencement']},
 'nettoyage':{codes:['20.','46.','47.','96.01'],words:['produits de nettoyage','materiel de nettoyage','produits d entretien']},
 'expert-comptable':{codes:['58.','62.']},
 'recrutement-interim':{codes:['58.','62.']},
 'courtage-assurance':{codes:['65.']},
 'btp-second-oeuvre':{codes:['20.','46.','47.']},
 'travaux-amenagement':{codes:['25.','46.','47.']},
 'immobilier-entreprise':{unless:['maison','maisons','appartement','appartements','villa','villas']},
 'fournisseurs-restauration':{needs:['restaurant','restaurants','restauration','restaurateurs','caisse','caisses','paiement','paiements','chr','cuisine','cuisines','hotellerie']},
 'fournisseurs-boissons':{codes:['47.','55.','56.']},
 'controle-reglementaire':{unless:['diagnostic immobilier','diagnostics immobiliers','diagnostiqueur','dpe','laboratoire','laboratoires']},
 'production-video':{words:['mariage','mariages'],unless:['cinema','long metrage','longs metrages']},
 'signaletique-enseignes':{codes:['73.12Z']},
 'logiciel-gestion-pme':{needs:['gestion','erp','crm','facturation','factures','devis','comptabilite','tresorerie','paie']},
 'gestion-patrimoine':{needs:['patrimoine','patrimonial','patrimoniale','placement','placements','epargne','investissement','investissements','wealth']},
 'avocat-affaires':{words:['notaire','notaires','notarial','notariale','huissier','huissiers','commissaire de justice','commissaires de justice'],
  unless:['droit de la famille','divorce','droit penal'],needs:['affaires','societes','entreprise','entreprises','fiscal','fiscalite','commercial','commerciaux']},
});
const says=(text:string,words:readonly string[]|undefined)=>!!words?.some(w=>(' '+text+' ').includes(' '+w+' '));
const coded=(naf:string,codes:readonly string[]|undefined)=>!!codes?.some(c=>naf.startsWith(c));
// `text` is already folded (src/onboarding/trade.ts); `own`: the site has at least one of the trade's own words.
export function isNeighbour(trade:Trade,naf:string|null|undefined,text:string,own:boolean):boolean{
 const code=(naf??'').trim().toUpperCase(),r=NEIGHBOURS[trade.key]??{};
 if(code&&trade.key!==TRAINING&&coded(code,NEVER))return true;
 return coded(code,r.codes)||says(text,r.words)||(!own&&says(text,r.unless));
}
// The code alone is too broad to announce this trade, and the site shows nothing of it.
export const tooBroad=(trade:Trade,text:string,own:boolean):boolean=>{const n=NEIGHBOURS[trade.key]?.needs;return !own&&!!n&&!says(text,n)};
// Owner decision (28 Dec. 2026): register codes that hold several businesses, whatever our trade says of them. Read in the notices of
// the 30 days before: 71.20B is also property surveys, laboratories and leak detection; 68.x ordinary estate agents and companies that
// own one building; 41.10 property developers. A coordinator of building sites was offered « Vérifications réglementaires ».
export const WIDE_CODES=['41.10','68.','71.20'];
export const wideCode=(naf:string|null|undefined):boolean=>coded((naf??'').trim().toUpperCase(),WIDE_CODES);
