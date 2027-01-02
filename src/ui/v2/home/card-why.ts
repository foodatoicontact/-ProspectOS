// The white card of a commune (NoticesMap.tsx, loaded with the map only). Owner request (28 Dec. 2026): the sentence says who it is
// about. The card has no company name above it, so « Elle » said nothing: every sentence starts with the company and its event,
// « Une entreprise qui vient d’être créée choisit souvent ses premiers prestataires dans les premiers mois. »
// What follows says the same thing as the table (HOME_TRADES.why, itself compared with src/onboarding/target-table.ts): same events,
// same need, always « souvent ». tests/home-commune-card.test.ts compares the two: change the table, then this.
import type {Locale} from '../../../i18n/locale.ts';

const WHO=['Une entreprise qui vient de reprendre un fonds de commerce','Une entreprise qui vient d’être créée','Une entreprise qui vient de transférer son siège'] as const;
type Three=readonly [string|null,string|null,string|null];
export const CARD_WHY:Readonly<Record<string,Three>>={
 'securite-incendie':['revoit souvent les vérifications de sécurité et les prestataires','a souvent des locaux à équiper et à faire vérifier','revoit souvent sa sécurité incendie (extincteurs, alarme, registre de sécurité)'],
 'agence-web-seo':['refait souvent le site et la fiche Google','met souvent en place son site et sa fiche Google','a souvent son adresse à mettre à jour sur son site et sa fiche Google'],
 'agence-ia':['revoit souvent les outils, le site et les process dans les premiers mois','met souvent en place ses outils, son site et sa présence en ligne dans les premiers mois','en profite souvent pour remettre à plat ses outils et ses supports'],
 nettoyage:['revoit souvent les prestataires, dont le nettoyage','choisit souvent ses premiers prestataires dans les premiers mois','revoit souvent son nettoyage'],
 'expert-comptable':['choisit souvent un expert-comptable, ou en change, avant son premier bilan','choisit souvent son expert-comptable avant son premier bilan','en profite souvent pour changer de cabinet comptable'],
 'courtage-assurance':['a souvent des contrats d’assurance à revoir','a souvent ses premiers contrats d’assurance à souscrire','a souvent ses contrats d’assurance à revoir'],
 'btp-second-oeuvre':['décide souvent de travaux d’aménagement dans les premières semaines','décide souvent de travaux d’aménagement dans les premières semaines','revoit souvent ses prestataires, dont ceux du bâtiment'],
 'recrutement-interim':['renforce souvent l’équipe','fait souvent ses premiers recrutements dans les premiers mois','a souvent une partie de l’équipe à recruter sur place'],
 'immobilier-entreprise':[null,'s’installe souvent dans ses premiers locaux','revoit souvent ses besoins immobiliers'],
 'fournisseurs-restauration':['choisit souvent sa caisse, son terminal de paiement et son équipement dans les premières semaines','choisit souvent sa caisse, son terminal de paiement et son équipement avant l’ouverture',null],
 'fournisseurs-boissons':['revoit souvent ses fournisseurs et sa carte des boissons','choisit souvent ses fournisseurs et sa carte des boissons avant l’ouverture',null],
 'integrateur-reseau':['revoit souvent le réseau, la téléphonie et la sécurité en place','a souvent son réseau, sa téléphonie et sa sécurité informatique à mettre en place','revoit souvent son réseau, sa téléphonie et sa sécurité informatique'],
 'controle-reglementaire':['fait souvent vérifier les installations reprises','a souvent ses premières vérifications d’installations à planifier','fait souvent vérifier ses installations'],
 'logiciel-bouche':['revoit souvent la caisse et les outils du commerce','a souvent sa caisse et ses outils de gestion à choisir','revoit souvent ses outils de caisse et de gestion'],
 'production-video':['refait souvent sa communication','a souvent ses premiers contenus de présentation à créer','met souvent à jour sa présentation et ses contenus'],
 'formation-cyber':['revoit souvent les accès et les usages informatiques','a souvent les bons réflexes informatiques de l’équipe à mettre en place','revoit souvent ses accès et ses usages informatiques'],
 'protection-sociale':['revoit souvent les contrats en place, dont la mutuelle et la prévoyance des salariés','a souvent la mutuelle et la prévoyance des salariés à mettre en place','revoit souvent ses contrats, dont la mutuelle'],
 'travaux-amenagement':['rafraîchit souvent les lieux dans les premiers mois','a souvent ses locaux à aménager','revoit souvent l’aménagement de ses bureaux'],
 'mobilier-bureau':['renouvelle souvent une partie du mobilier','a souvent ses bureaux à équiper','renouvelle souvent une partie de son mobilier'],
 'signaletique-enseignes':['change souvent l’enseigne et la vitrine','a souvent son enseigne et sa signalétique à faire','refait souvent son enseigne et sa signalétique'],
 'alarme-videoprotection':['revoit souvent l’alarme et les accès','a souvent la protection de ses locaux à installer','fait souvent installer une alarme et un contrôle d’accès'],
 'logiciel-gestion-pme':['revoit souvent les outils de gestion','a souvent ses outils de devis et de facturation à choisir','revoit souvent ses outils de gestion'],
 'chariots-manutention':['revoit souvent le matériel et les contrats d’entretien, dont ceux des chariots','a souvent son matériel de manutention à choisir, à l’achat ou en location','revoit souvent son matériel et ses contrats, dont les chariots élévateurs'],
 'gestion-patrimoine':['a souvent son financement et la protection du dirigeant à organiser',null,null],
 'avocat-affaires':['a souvent son bail, ses contrats et ses garanties à vérifier','a souvent son pacte d’associés et ses premiers contrats à écrire',null],
};
// English page: the need in general terms, one sentence per event (the table exists in French only, as WHY_EN in trades.ts).
export const CARD_WHY_EN=['A company that has just taken over a business often reviews its suppliers in the first months.','A company that has just been set up often picks its first suppliers in its first months.','A company that has just moved its head office often reviews its suppliers.'] as const;
export function cardWhy(trade:string,kind:number,locale:Locale):string|null{
 const said=CARD_WHY[trade]?.[kind];return said?(locale==='en'?CARD_WHY_EN[kind]!:`${WHO[kind]} ${said}.`):null;
}

// « Dans toute l’Essonne », from the department's own words (« dans l’Essonne », « en Gironde »): the gender is only written where those
// words do not tell it. Null for Paris: the commune is the department.
const HE=new Set(['Ain','Allier','Aveyron','Eure-et-Loir','Hérault','Loir-et-Cher','Lot-et-Garonne','Maine-et-Loire','Hauts-de-Seine']);
export function wholeDepartment(name:string,inWords:string,locale:Locale):string|null{
 if(name==='Paris')return null;
 if(locale==='en')return `In the whole of ${name}`;
 const he=HE.has(name);
 if(inWords.startsWith('dans les '))return `Dans ${he?'tous':'toutes'} les ${name}`;
 if(inWords.startsWith('dans le '))return `Dans tout le ${name}`;
 if(inWords.startsWith('dans la '))return `Dans toute la ${name}`;
 return `Dans ${he?'tout':'toute'} ${/^[AEIOUYÉÈÎH](?!aut)/.test(name)?'l’':he?'le ':'la '}${name}`;
}
