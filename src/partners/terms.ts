// Programme partenaires (052, 088) — the text of /partenaires.
// The CONDITIONS are the owner's text, version 2 validated article by article on 13 Dec. 2026 (contrat d'apport d'affaires
// v3), pasted word for word. Only « [date de mise en ligne] » is replaced by PARTNER_TERMS_VERSION_DATE, and the two figures
// the product computes with (rate, duration) are written from the SAME constants as the commission rules
// (src/partners/model.ts, checked against migrations 052/088 by tests/partner-program.test.ts): the page can never announce
// one figure while the ledger applies another. There is no payout threshold any more (088).
// While PARTNER_TERMS_VERSION_DATE is empty, /partenaires is not shown (404), whatever the flag.
import {DEFAULT_RATE_PERCENT,COMMISSION_MONTHS,PAYMENT_DAYS} from './model.ts';

// Fixed by the owner when the programme is switched back on, e.g. '1er janvier 2027'. Empty: the public page stays hidden.
export const PARTNER_TERMS_VERSION_DATE:string='';
// Owner decision (13 Dec. 2026): « Devenir partenaire » applications are accepted only while the conditions are published —
// the flag alone (which opens the partner space and the cockpit tab) never opens them.
export const partnerApplicationsOpen=(flagOn:boolean,versionDate:string=PARTNER_TERMS_VERSION_DATE)=>flagOn&&versionDate.trim()!=='';

const RATE=`${DEFAULT_RATE_PERCENT} %`;
const MONTHS=`${COMMISSION_MONTHS} mois`;
const DAYS=`${PAYMENT_DAYS} jours`;

export const PARTNER_CONDITIONS_TITLE='CONDITIONS DU PROGRAMME PARTENAIRES PROSPECTOS';
export const partnerConditionsVersion=(date:string)=>`Version du ${date}`;
export const PARTNER_CONDITIONS:{title:string;text:string}[]=[
 {title:'1. Objet',text:'Le programme partenaires permet à des professionnels de recommander ProspectOS et de percevoir une commission sur les abonnements payés par les clients qu\'ils apportent.'},
 {title:'2. Partenaires éligibles',text:'Le programme est ouvert aux professionnels immatriculés (numéro SIRET obligatoire). Chaque candidature est examinée par ProspectOS, qui peut l\'accepter ou la refuser sans avoir à se justifier. Le partenaire reçoit un code et un lien personnels.'},
 {title:'3. Client apporté',text:'Est considéré comme apporté un client qui crée un nouveau compte ProspectOS en utilisant le lien ou le code du partenaire, ou qui a été présenté par écrit à ProspectOS par le partenaire avant son inscription. Le code doit être renseigné au moment de l\'inscription et ne peut pas être ajouté après coup. Un compte existant, ou un compte créé par le partenaire pour lui-même, n\'ouvre droit à aucune commission.'},
 {title:'4. Commission',text:`Le partenaire perçoit ${RATE} du montant hors taxes effectivement encaissé par ProspectOS au titre des abonnements et des prestations de veille du client apporté, options comprises, après déduction des remises, pendant les ${MONTHS} qui suivent son premier paiement. Les périodes d'essai gratuites ne donnent lieu à aucune commission. En cas de remboursement, la commission correspondante est déduite du solde du partenaire.`},
 {title:'5. Relevé et versement',text:`Un relevé mensuel est disponible dans l'espace partenaire. Le partenaire émet une facture du montant du relevé. Toute commission due est versée par virement, quel qu'en soit le montant, dans les ${DAYS} suivant la réception de cette facture.`},
 {title:'6. Engagements du partenaire',text:'Le partenaire recommande ProspectOS de façon loyale et exacte. Sont interdits : l\'envoi de messages non sollicités en masse, l\'automatisation de la prospection sur LinkedIn, l\'achat de publicités sur le nom ProspectOS, toute promesse de résultat ou de fonctionnalité que l\'outil ne propose pas, et toute pratique contraire au RGPD. Le partenaire agit en toute indépendance : il n\'est ni salarié ni mandataire de ProspectOS et ne peut prendre aucun engagement en son nom.'},
 {title:'7. Manquement',text:'En cas de manquement à ces conditions ou de fraude, ProspectOS peut suspendre le partenaire et annuler les commissions liées aux clients concernés.'},
 {title:'8. Durée, résiliation et modification',text:`Chaque partie peut mettre fin à sa participation à tout moment, avec un préavis de 30 jours. Les commissions sur les paiements encaissés avant la date de fin restent dues. Les commissions sur les clients apportés avant la date de fin restent dues jusqu'au terme de leur période de ${MONTHS}. ProspectOS peut modifier ces conditions en prévenant les partenaires 30 jours à l'avance ; les nouvelles conditions ne s'appliquent qu'aux clients apportés après leur entrée en vigueur.`},
 {title:'9. Données personnelles',text:'Pour chaque client qu\'il a apporté, le partenaire voit le nom de l\'organisation, sa date d\'inscription, son statut, son offre et les montants hors taxes encaissés. Il ne reçoit aucune coordonnée (e-mail, téléphone) ni nom de personne, ni aucune information sur les autres clients ou sur les données de prospection de ProspectOS. Les données du partenaire (nom, entreprise, SIRET, e-mail) sont utilisées uniquement pour gérer le programme et les versements. Voir la politique de confidentialité.'},
 {title:'10. Droit applicable',text:'Ces conditions sont soumises au droit français. Tout litige relève des tribunaux de Toulouse.'},
 {title:'11. Dispositions générales',text:'Lorsqu\'un contrat d\'apport d\'affaires a été signé entre ProspectOS et le partenaire, ce contrat prévaut sur les présentes conditions.'},
];

// The short summary above the conditions: only what the product enforces, with the same constants.
export const PARTNER_SUMMARY:string[]=[
 `${RATE} du montant hors taxes encaissé sur les abonnements et les prestations de veille de chaque client que vous apportez, options comprises, remises et remboursements déduits, pendant ses ${COMMISSION_MONTHS} premiers mois à compter de son premier paiement. Rien pendant l'essai gratuit.`,
 'Un client vous est attribué s\'il s\'inscrit avec votre lien (?ref=VOTRECODE), s\'il saisit votre code dans le champ « Code partenaire » à l\'inscription, ou si vous nous l\'avez présenté par écrit avant son inscription. Aucun cookie n\'est utilisé.',
 'Un relevé est établi le 1er de chaque mois : clients apportés, paiements, commissions du mois, solde.',
 `Vous émettez une facture du montant du relevé. La commission est versée par virement, quel qu'en soit le montant, dans les ${DAYS} suivant la réception de votre facture. Dans votre espace et dans le relevé CSV, chaque relevé indique « en attente de facture » tant que nous ne l'avons pas reçue, puis « à payer avant le … ».`,
 'Dans votre espace partenaire, vous voyez pour chaque client apporté : le nom de son organisation, sa date d\'inscription, son statut, son offre et les montants hors taxes encaissés. Jamais de coordonnées ni de nom de personne.',
];
