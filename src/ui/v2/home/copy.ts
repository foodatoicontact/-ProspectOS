// WEB-1 — copy of the ProspectOS 2.0 homepage. Commercial wording (trial CTA, its sub-line, the demo link, sign-in,
// prices, legal) is NOT here: it comes unchanged from src/i18n through app/page.tsx, so the offer reads exactly as on main.
// Every company shown is invented for the demo (tests/web-v2-home.test.ts rejects real names and generic SaaS claims).
import type {Locale} from '../../../i18n/locale.ts';
import type {UiStatus} from '../status.ts';

export type DemoCompany={id:string;name:string;signal:string;meta:string;status:UiStatus;explanation:string;note?:string;
 action:{label:string;tone:'primary'|'contact'}|null};
export type HomeCopy={
 nav:{nav:string;pricing:string;home:string;menu:string};
 footer:{discover:string;legal:string};
 hero:{eyebrow:string;title:string;lines:[string,string,string];subtitle:string;human:string;
  // Who it is for, and the public proof a visitor can check before any account: the company-creation barometer.
  audience:string;barometer:string};
 demo:{label:string;why:string;whyTitle:string;now:string;nowText:string;source:string;sourceText:string;matching:string;
  matchingItems:string[];missing:string;missingItems:string[];completeTitle:string;completeText:string;caption:string;
  signalPrefix:string;verified:string;todo:string;close:string};
 positioning:{line1:string;line2:string;pillars:{key:string;question:string;body:string}[];
  // The text link under the guarantee, to the « logiciel de prospection B2B » page (owner request, 14 nov. 2026).
  software:string};
 // Owner decision (14 Dec. 2026): a masked example card — real activity, month and department of an official notice
 // (no exact date, no real commune, never the company's name), the real « why now » sentence of the trade table.
 example:{label:string;company:string;event:string;reasonTitle:string;reason:string;source:string;caption:string};
 // Owner request (5 Dec. 2026): the « j'ai déjà Sales Navigator » objection, right after the product presentation.
 navigator:{title:string;body:string};
 workflow:{title:string;steps:{name:string;body:string}[];motto:[string,string,string];guarantee:string};
 product:{title:string;body:string;darkTitle:string;darkBody:string;mockAria:string;mockDarkAria:string;today:string;project:string;
  filters:string;counts:{contact:string;verify:string;watch:string};none:string};
 signup:{title:string;body:string;points:string[]};
};

export const HOME_COPY:Record<Locale,HomeCopy>={
 fr:{
  nav:{nav:'Navigation principale',pricing:'Tarifs',home:'ProspectOS — accueil',menu:'Menu'},
  footer:{discover:'Découvrir ProspectOS',legal:'Informations légales'},
  hero:{eyebrow:'Logiciel de prospection B2B',title:'Les entreprises à appeler cette semaine dans votre zone, et pourquoi maintenant.',
   lines:['Qui appeler.','Pourquoi maintenant.','Sur quelle source.'],
   subtitle:'Créations, transferts de siège, reprises : ProspectOS les lit chaque jour dans les registres officiels et vous dit lesquelles appeler, avec la raison et la source.',
   human:'Aucun envoi automatique : vous gardez la main.',
   audience:'Pour les indépendants, les agences et les PME qui prospectent eux‑mêmes.',
   barometer:'Combien d’entreprises se créent dans votre département ? Les chiffres du mois, sans compte'},
  demo:{label:'Exemple fictif',why:'Voir pourquoi',whyTitle:'Pourquoi cette recommandation ?',now:'Pourquoi maintenant',
   nowText:'Ouverture d’un nouvel établissement annoncée il y a 4 jours.',source:'Source',sourceText:'Article de presse locale, avec lien et extrait.',
   matching:'Ce qui correspond déjà',matchingItems:['Restauration avec point de vente physique','Implantée dans votre zone'],
   missing:'Ce qui manque pour décider',missingItems:['Décision d’achat prise localement','Un contact professionnel documenté'],
   completeTitle:'Que manque-t-il pour décider ?',
   completeText:'Une information compte quand une source la documente. Vous l’ajoutez depuis la fiche de l’entreprise ; la recommandation se met à jour ensuite.',
   caption:'Entreprise inventée pour la démonstration. Dans ProspectOS, chaque élément renvoie à sa source.',
   signalPrefix:'Signal : ',verified:'Vérifié',todo:'À documenter',close:'Fermer le détail'},
  positioning:{line1:'Une liste vous dit qui existe.',line2:'ProspectOS vous dit qui mérite votre attention maintenant.',
   software:'Le logiciel en détail : sources officielles, preuves et tarif',
   pillars:[
    {key:'Le bon moment',question:'Pourquoi appeler maintenant ?',body:'Créations, transferts de siège et reprises, lus chaque jour dans le BODACC et le registre des entreprises.'},
    {key:'Votre zone, votre métier',question:'Comment le régler ?',body:'Collez l’adresse de votre site : votre zone et votre métier sont proposés, sans filtres à configurer.'},
    {key:'Prospecter proprement',question:'Puis-je l’appeler ?',body:'Les entreprises opposées à la prospection et les entrepreneurs individuels sont retirés avant de vous être proposés. Chaque fiche renvoie à sa source officielle.'},
    {key:'Prêt à appeler',question:'Que lui dire ?',body:'Pour chaque entreprise : la raison d’appeler maintenant et un premier message prêt à adapter.'},
   ]},
  example:{label:'Exemple de fiche',company:'Une société de restauration traditionnelle · novembre 2026 · Paris',
   event:'A transféré son siège de Commune A à Commune B',reasonTitle:'Raison d’appeler :',
   reason:'Elle a transféré son siège : quand une entreprise change de locaux, elle a souvent besoin de les équiper et de les faire vérifier (extincteurs, alarme, registre de sécurité).',
   source:'Source : annonce officielle du BODACC',
   caption:'Exemple masqué : l’activité, le mois et le département sont réels ; les communes sont remplacées. Raison d’appeler donnée pour le métier sécurité incendie.'},
  navigator:{title:'Vous avez déjà Sales Navigator ? Parfait.',
   body:'Sales Navigator vous montre qui contacter. ProspectOS vous montre quand. Une entreprise qui vient d’être créée ou reprise apparaît au registre officiel dès la publication de son annonce, souvent bien avant d’avoir une page LinkedIn à jour. C’est précisément le moment où elle choisit ses prestataires. Les deux outils se complètent.'},
  workflow:{title:'De votre cible à une décision.',
   steps:[
    {name:'Cible',body:'Vous décrivez les entreprises que vous voulez atteindre.'},
    {name:'Signaux publics',body:'ProspectOS repère ce qui change chez elles.'},
    {name:'Preuves',body:'Chaque signal est rattaché à sa source.'},
    {name:'Recommandation',body:'Contacter, vérifier ou attendre — avec la raison.'},
    {name:'Action humaine',body:'Vous décidez de la suite.'},
   ],
   motto:['L’IA propose.','Vous vérifiez.','Vous décidez.'],
   guarantee:'Aucun envoi automatique : aucun message ne part sans votre validation.'},
  product:{title:'Votre journée commence par l’essentiel.',
   body:'« Aujourd’hui » rassemble les entreprises à contacter, à confirmer ou à garder en veille, dans l’ordre où elles comptent.',
   darkTitle:'Le même produit, en thème sombre.',darkBody:'Clair ou sombre, selon votre préférence. La lecture et les couleurs gardent le même sens.',
   mockAria:'Aperçu de l’écran Aujourd’hui en thème clair, avec trois entreprises fictives : une à contacter, une à confirmer, une en veille.',
   mockDarkAria:'Aperçu de l’écran Aujourd’hui en thème sombre, avec les mêmes entreprises fictives.',
   today:'Aujourd’hui',project:'Projet d’exemple · Ouvertures en Occitanie',filters:'Filtres',
   counts:{contact:'à contacter',verify:'à confirmer',watch:'en veille'},none:'Rien à faire pour l’instant.'},
  signup:{title:'Collez votre site, ProspectOS règle votre zone et votre métier.',body:'Vos premières entreprises à appeler arrivent avec leur raison et leur source.',
   points:['Recommandations expliquées','Sources visibles','Décision humaine']},
  },
 en:{
  nav:{nav:'Main navigation',pricing:'Pricing',home:'ProspectOS — home',menu:'Menu'},
  footer:{discover:'Discover ProspectOS',legal:'Legal information'},
  hero:{eyebrow:'B2B prospecting software',title:'The companies to call this week in your area, and why now.',
   lines:['Who to call.','Why now.','On what source.'],
   subtitle:'New businesses, head-office moves, takeovers: ProspectOS reads them every day in the official French registers and tells you which ones to call, with the reason and the source.',
   human:'Nothing is sent automatically: you stay in control.',
   audience:'For self-employed professionals, agencies and small businesses who do their own prospecting.',
   barometer:'How many businesses open in each French department? This month’s figures, no account needed (in French)'},
  demo:{label:'Fictitious example',why:'See why',whyTitle:'Why this recommendation?',now:'Why now',
   nowText:'Opening of a new location announced 4 days ago.',source:'Source',sourceText:'Local press article, with link and excerpt.',
   matching:'Already matching',matchingItems:['Restaurant with a physical point of sale','Located in your area'],
   missing:'Missing to decide',missingItems:['Purchasing decided locally','A documented business contact'],
   completeTitle:'What is missing to decide?',
   completeText:'A piece of information counts once a source documents it. You add it from the company record; the recommendation is then updated.',
   caption:'Company invented for the demo. In ProspectOS, every item links to its source.',
   signalPrefix:'Signal: ',verified:'Verified',todo:'To document',close:'Close the detail'},
  positioning:{line1:'A list tells you who exists.',line2:'ProspectOS tells you who deserves your attention now.',
   software:'The software in detail: official sources, evidence and pricing (in French)',
   pillars:[
    {key:'The right moment',question:'Why call now?',body:'New businesses, head-office moves and takeovers, read every day in the BODACC and the French company register.'},
    {key:'Your area, your trade',question:'How do I set it up?',body:'Paste your website address: your area and your trade are suggested, with no filters to configure.'},
    {key:'Prospect cleanly',question:'May I call them?',body:'Companies opposed to prospecting and sole traders are removed before they are shown to you. Every record links to its official source.'},
    {key:'Ready to call',question:'What do I say?',body:'For each company: the reason to call now and a first message ready to adapt.'},
   ]},
  example:{label:'Example record',company:'A traditional restaurant company · November 2026 · Paris',
   event:'Moved its head office from Town A to Town B',reasonTitle:'Reason to call:',
   reason:'It moved its head office: when a company changes premises, it often needs to equip them and have them inspected (extinguishers, alarm, safety register).',
   source:'Source: official BODACC notice',
   caption:'Masked example: the activity, the month and the department are real; the towns are replaced. Reason to call given for the fire-safety trade.'},
  navigator:{title:'Already using Sales Navigator? Perfect.',
   body:'Sales Navigator shows you who to contact. ProspectOS shows you when. A newly created or acquired French company appears in the official register as soon as its notice is published, often well before it has an up-to-date LinkedIn page. That is precisely when it chooses its suppliers. The two tools work together.'},
  workflow:{title:'From your target to a decision.',
   steps:[
    {name:'Target',body:'You describe the companies you want to reach.'},
    {name:'Public signals',body:'ProspectOS spots what changes for them.'},
    {name:'Evidence',body:'Every signal is tied to its source.'},
    {name:'Recommendation',body:'Contact, check or wait — with the reason.'},
    {name:'Human action',body:'You decide what happens next.'},
   ],
   motto:['AI suggests.','You check.','You decide.'],
   guarantee:'Nothing is sent automatically: no message leaves without your approval.'},
  product:{title:'Your day starts with what matters.',
   body:'“Today” gathers the companies to contact, to check or to keep watching, in the order that matters.',
   darkTitle:'The same product, in dark theme.',darkBody:'Light or dark, as you prefer. Reading and colours keep the same meaning.',
   mockAria:'Preview of the Today screen in light theme, with three fictitious companies: one to contact, one to check, one being watched.',
   mockDarkAria:'Preview of the Today screen in dark theme, with the same fictitious companies.',
   today:'Today',project:'Example project · Openings in Occitanie',filters:'Filters',
   counts:{contact:'to contact',verify:'to confirm',watch:'watching'},none:'Nothing to do for now.'},
  signup:{title:'Paste your website, ProspectOS sets your area and your trade.',body:'Your first companies to call come with their reason and their source.',
   points:['Explained recommendations','Visible sources','Human decision']},
  },
};

// The demo companies: invented names, no logo, no photo. The homepage no longer renders them (the presentation video that
// showed them was withdrawn on 30 nov. 2026, owner decision); the guard tests keep pinning them.
export function demoCompanies(locale:Locale):DemoCompany[]{
 const fr=locale==='fr';
 return [
  {id:'norde',name:'Atelier Norde',signal:fr?'Nouvelle implantation':'New location',meta:fr?'Montpellier · il y a 2 jours':'Montpellier · 2 days ago',status:'contact',
   explanation:fr?'Correspond à votre cible, et le moment est favorable.':'Matches your target, and the timing is right.',
   action:{label:fr?'Préparer le message':'Prepare the message',tone:'contact'}},
  {id:'alba',name:'Maison Alba',signal:fr?'Nouvelle implantation':'New location',meta:fr?'Toulouse · il y a 4 jours':'Toulouse · 4 days ago',status:'verify',
   explanation:fr?'Correspond à votre cible sur les critères déjà vérifiés.':'Matches your target on the criteria already verified.',
   note:fr?'2 informations à documenter.':'2 pieces of information to document.',
   action:{label:fr?'Compléter les informations':'Complete the information',tone:'primary'}},
  {id:'lumen',name:'Café Lumen',signal:fr?'Lancement de produit':'Product launch',meta:fr?'Nîmes · il y a 41 jours':'Nîmes · 41 days ago',status:'watch',
   explanation:fr?'Bonne cible, mais le signal n’est plus récent.':'Good target, but the signal is no longer recent.',action:null},
 ];
}
export const HERO_DEMO_ID='alba';
