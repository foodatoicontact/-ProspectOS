// The trades of the homepage: the frozen table (src/onboarding/target-table.ts), reduced to what the page shows so that the
// whole table is not sent to every visitor. `why` is the second half of the table's « pourquoi maintenant » sentence, for a
// takeover, a creation and a head-office move (the order of MAP_KINDS); null when the trade does not use that event.
// tests/web-v2-home.test.ts compares every sentence with the table: change the table, never this copy.
import type {Locale} from '../../../i18n/locale.ts';
export type HomeTrade={key:string;label:Record<Locale,string>;ask:Record<Locale,string>;why:[string|null,string|null,string|null]};
export const HOME_TRADES:readonly HomeTrade[]=[
 {key:'securite-incendie',label:{fr:'Sécurité incendie',en:'Fire safety'},ask:{fr:'de la sécurité incendie',en:'fire safety'},
  why:['Un repreneur revoit souvent les vérifications de sécurité et les prestataires.',
   'Une jeune entreprise a souvent des locaux à équiper et à faire vérifier.',
   'Quand une entreprise change de locaux, elle a souvent besoin de les équiper et de les faire vérifier (extincteurs, alarme, registre de sécurité).']},
 {key:'agence-web-seo',label:{fr:'Agence web et SEO',en:'Web and SEO agency'},ask:{fr:'de votre site',en:'your website'},
  why:['Un repreneur refait souvent le site et la fiche Google.',
   'Elle a souvent besoin d’un site et d’une fiche Google.',
   'Son adresse est souvent à mettre à jour sur son site et sa fiche Google.']},
 {key:'agence-ia',label:{fr:'Agence digitale et IA',en:'Digital and AI agency'},ask:{fr:'de vos outils',en:'your software'},
  why:['Un repreneur revoit souvent les outils, le site et les process dans les premiers mois.',
   'Une jeune entreprise met souvent en place ses outils, son site et sa présence en ligne dans les premiers mois.',
   'Si elle a changé de locaux, elle en profite souvent pour remettre à plat ses outils et ses supports.']},
 {key:'nettoyage',label:{fr:'Nettoyage et propreté',en:'Cleaning'},ask:{fr:'du nettoyage',en:'your cleaning'},
  why:['Un repreneur revoit souvent les prestataires, dont le nettoyage.',
   'Elle choisit souvent ses premiers prestataires dans les premiers mois.',
   'Quand une entreprise change de locaux, elle cherche souvent un prestataire de nettoyage.']},
 {key:'expert-comptable',label:{fr:'Expert-comptable',en:'Accounting'},ask:{fr:'de la comptabilité',en:'your accounts'},
  why:['Elle a souvent besoin d’un expert-comptable, ou d’en changer, avant son premier bilan.',
   'Elle a souvent besoin d’un expert-comptable avant son premier bilan.',
   'C’est souvent le moment où l’on change de cabinet.']},
 {key:'courtage-assurance',label:{fr:'Courtage en assurance',en:'Insurance brokerage'},ask:{fr:'de vos assurances',en:'your insurance'},
  why:['Les contrats d’assurance sont souvent à revoir.',
   'Elle a souvent ses premiers contrats d’assurance à souscrire.',
   'Quand une entreprise change de locaux, ses contrats d’assurance sont souvent à revoir.']},
 {key:'btp-second-oeuvre',label:{fr:'BTP et second œuvre',en:'Building and fit-out'},ask:{fr:'de vos travaux',en:'your building work'},
  why:['Un repreneur décide souvent de travaux d’aménagement dans les premières semaines.',
   'Des travaux d’aménagement se décident souvent dans les premières semaines.',
   'Quand une entreprise change de locaux, des travaux d’aménagement se décident souvent dans les premières semaines.']},
 {key:'recrutement-interim',label:{fr:'Recrutement et intérim',en:'Recruitment and temping'},ask:{fr:'de vos recrutements',en:'your hiring'},
  why:['Un repreneur a souvent besoin de renforcer l’équipe.',
   'Ses premiers recrutements arrivent souvent dans les premiers mois.',
   'Quand une entreprise change de locaux, une partie de l’équipe est souvent à recruter sur place.']},
 {key:'immobilier-entreprise',label:{fr:'Immobilier d’entreprise',en:'Commercial property'},ask:{fr:'de vos locaux',en:'your premises'},
  why:[null,
   'Elle cherche souvent des locaux.',
   'Quand une entreprise change de locaux, l’ancien local se libère souvent.']},
 {key:'fournisseurs-restauration',label:{fr:'Fournisseurs de la restauration',en:'Restaurant suppliers'},ask:{fr:'de la caisse et du paiement',en:'your till and payments'},
  why:['La caisse, le terminal de paiement et l’équipement se choisissent souvent dans les premières semaines.',
   'La caisse, le terminal de paiement et l’équipement se choisissent souvent avant l’ouverture.',
   null]},
 {key:'fournisseurs-boissons',label:{fr:'Brasseurs et fournisseurs de boissons',en:'Brewers and drinks suppliers'},ask:{fr:'de la carte des boissons',en:'your drinks list'},
  why:['Un repreneur revoit souvent ses fournisseurs et sa carte des boissons.',
   'Ses fournisseurs et sa carte des boissons se choisissent souvent avant l’ouverture.',
   null]},
 {key:'gestion-patrimoine',label:{fr:'Gestion de patrimoine et banque privée',en:'Wealth management'},ask:{fr:'de votre patrimoine',en:'your wealth planning'},
  why:['Son financement et la protection du dirigeant sont souvent à organiser.',
   null,
   null]},
 {key:'avocat-affaires',label:{fr:'Avocat d’affaires',en:'Business law'},ask:{fr:'de vos contrats',en:'your contracts'},
  why:['Bail, contrats et garanties sont souvent à vérifier.',
   'Pacte d’associés et premiers contrats sont souvent à écrire.',
   null]},
];
// Owner's remark (22 Dec. 2026): a visitor whose trade is not in the list must not feel left out. This choice closes the list;
// its sentences are true for any supplier and claim nothing about a trade the table does not know.
export const OTHER_TRADE:HomeTrade={key:'autre',label:{fr:'Un autre métier',en:'Another trade'},ask:{fr:'de choisir vos prestataires',en:'choosing your suppliers'},
 why:['Un repreneur revoit souvent ses fournisseurs et ses prestataires dans les premiers mois.',
  'Une jeune entreprise choisit souvent ses premiers prestataires dans les premiers mois.',
  'Quand une entreprise change de locaux, elle cherche souvent de nouveaux prestataires.']};
export const TRADE_CHOICES:readonly HomeTrade[]=[...HOME_TRADES,OTHER_TRADE];
export const OTHER_AT=HOME_TRADES.length;
// English page: the need in general terms, one sentence per event (the table exists in French only).
export const WHY_EN=['A new owner often reviews suppliers in the first months.','A new company often picks its first suppliers in its first months.','When a company changes premises, it often looks for new suppliers.'] as const;
export const DEFAULT_TRADE=HOME_TRADES.findIndex(t=>t.key==='nettoyage');
export function whyNow(t:HomeTrade,kind:number,locale:Locale):string|null{return t.why[kind]?(locale==='en'?WHY_EN[kind]!:t.why[kind]!):null}
