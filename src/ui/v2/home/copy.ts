// Copy of the public homepage (owner decision, 21 Dec. 2026: spoken like a salesperson, from the mockup the owner approved).
// No figure is written here: prices and quotas come from src/domain/plans.ts, the notices from the live map, the trial's
// wording, the sign-up card and the demo link from src/i18n through app/page.tsx. Every company named here is invented and
// shown as such (names checked against the public register on 21 Dec. 2026: no company bears them).
import type {Locale} from '../../../i18n/locale.ts';
import {QUOTE_ASK,QUOTE_LABEL} from '../../../domain/sale-regions.ts';

export type HomeRow={name:string;activity:string;town:string;kind:0|1|2};
export type HomeCopy={
 nav:{nav:string;pricing:string;home:string;menu:string};
 footer:{discover:string;legal:string};
 hero:{title:string;subtitle:string;trade:string;zone:string;others:string;soon:string;quote:string;demo:string;trial:(days:number)=>string;barometer:string;audience:string};
 soon:{title:(where:string)=>string;body:string;ask:string};quote:{title:(where:string)=>string;body:string;ask:string};
 map:{aria:(where:string)=>string;region:string;filter:string;kinds:[string,string,string,string];town:string;townHint:string;tap:string;zoomIn:string;zoomOut:string;
  week:string;month:string;more:string;replay:string;stop:string;source:string;loading:string;failed:string;none:string;other:string;
  counts:[[string,string],[string,string],[string,string]]};
 phrase:{trade:string;hello:string;you:[string,string,string];who:(ask:string)=>string;open:string;close:string;
  known:string;why:string;noMore:string;old:string};
 morning:{title:string;body:string;fictitious:string;rows:HomeRow[];events:[string,string,string]};
 sources:{title:string;body:string;noticeBefore:string;notice:string;noticeAfter:string;noticeLabel:string;promises:{name:string;body:string}[];software:string};
 pricing:{title:(eur:string)=>string;body:string;perMonth:string;try:string;ask:string;compare:string;stop:string;
  plans:{solo:[string,string];pro:[string,string];team:[string,string];monday:[string,string]};
  volumes:(searches:number,analyses:number)=>string;seats:(seats:number,extra:string,max:number)=>string};
 faq:{title:string;items:{q:string;a:string}[]};
 signup:{title:string;body:string;points:string[]};
};

export const HOME_COPY:Record<Locale,HomeCopy>={
 fr:{
  nav:{nav:'Navigation principale',pricing:'Tarifs',home:'ProspectOS, accueil',menu:'Menu'},
  footer:{discover:'Découvrir ProspectOS',legal:'Informations légales'},
  hero:{title:'La boulangerie d’en face a changé de patron. Vous le saviez\u00a0?',
   subtitle:'ProspectOS vous dit quelles entreprises appeler cette semaine dans votre zone, et pourquoi maintenant.',
   trade:'Mon métier',zone:'Ma zone',others:'Autres régions',soon:'Bientôt',quote:'Sur devis',demo:'Recevoir une démo de ma zone',trial:days=>`Essai gratuit ${days} jours`,
   barometer:'Ailleurs en France\u00a0: les créations d’entreprises de votre département',
   audience:'Pour les indépendants, les agences et les PME qui prospectent eux-mêmes.'},
  // Owner decision (26 Dec. 2026): a region that is not open yet says « Bientôt », in the words of the public pages.
  soon:{title:where=>`Bientôt ${where}`,body:'Laissez votre demande, vous serez prévenu à l’ouverture.',ask:'Être prévenu'},
  // Owner decision (2 Jan. 2027): a region sold on quote only, in the words of its pages.
  quote:{title:where=>`${where.replace(/^./,c=>c.toUpperCase())}, la veille se fait sur devis`,body:QUOTE_ASK,ask:QUOTE_LABEL},
  map:{aria:where=>`Carte des annonces officielles par commune ${where}. Choisissez une commune dans la liste, ou touchez-la.`,region:'Région ou département',filter:'Type d’annonce',
   kinds:['Tout','Reprises','Créations','Transferts de siège'],town:'Chercher une commune',townHint:'Meaux, Créteil…',tap:'Touchez une commune pour voir ce qui a bougé.',zoomIn:'Agrandir la carte',zoomOut:'Réduire la carte',
   week:'7 jours',month:'30 jours',more:'Voir les 30 derniers jours',replay:'Revoir le mois',stop:'Arrêter',source:'Bodacc, tous métiers',loading:'La carte arrive',
   failed:'La carte ne s’affiche pas. Rechargez la page, ou choisissez votre zone dans la liste.',
   none:'Rien de publié ici sur cette période. Essayez 30 jours, ou une commune voisine.',
   other:'Ces annonces ne correspondent pas à votre métier. Essayez une commune voisine.',
   counts:[['reprise','reprises'],['création','créations'],['transfert de siège','transferts de siège']]},
  phrase:{trade:'Vous décrochez votre téléphone. Votre métier\u00a0:',hello:'Bonjour,',you:['vous venez de reprendre l’affaire.','vous venez de créer votre société.','vous venez de transférer votre siège.'],
   who:ask=>`Qui s’occupe ${ask}\u00a0?`,open:'«\u00a0',close:'\u00a0»',known:'Ce que vous savez',why:'Pourquoi cette semaine',noMore:'Ce que vous ne dites plus',
   old:'«\u00a0Bonjour, je me permets de vous appeler pour vous présenter notre société.\u00a0»'},
  morning:{title:'Une liste courte le matin, pas un fichier de 4\u00a0000 lignes',body:'Chaque entreprise arrive avec ce qui vient de changer chez elle et une raison d’appeler pour votre métier.',
   fictitious:'Entreprises fictives.',
   rows:[{name:'Fournil Verdan',activity:'Boulangerie',town:'Melun',kind:0},{name:'Garage Tessaly',activity:'Garage automobile',town:'Meaux',kind:0},
    {name:'Pharmacie Lindel',activity:'Pharmacie',town:'Créteil',kind:2},{name:'Brasserie Corvéa',activity:'Restaurant',town:'Versailles',kind:1}],
   events:['Vient de reprendre un fonds de commerce','Vient d’être créée','A transféré son siège']},
  sources:{title:'C’est public. Encore faut-il le lire.',body:'Chaque jour, le Bodacc publie les ventes de fonds, les créations et les transferts de siège. On garde ce qui concerne votre métier et votre zone, avec le lien vers l’original.',
   noticeBefore:'FOURNIL VERDAN, société par actions simplifiée, 77000 Melun. ',notice:'Achat d’un fonds de commerce de boulangerie-pâtisserie',noticeAfter:' sis à Melun.',noticeLabel:'Annonce fictive, au format du Bodacc',
   promises:[
    {name:'On n’écrit à personne à votre place.',body:'Aucun envoi automatique. On prépare le message, c’est vous qui appelez ou qui envoyez.'},
    {name:'Une entreprise opposée à la prospection n’apparaît pas.',body:'Elle est retirée avant que vous ouvriez la liste. Les entrepreneurs individuels aussi.'},
    {name:'Pas de numéro personnel dans nos fichiers.',body:'Un bouton ouvre la fiche publique de l’entreprise sur Google Maps, où son numéro est souvent affiché.'},
    {name:'On dit «\u00a0souvent\u00a0», pas «\u00a0sûrement\u00a0».',body:'Un repreneur change souvent de prestataires. Pas toujours. À vous de juger.'}],
   software:'Le logiciel en détail\u00a0: sources officielles, preuves et tarif'},
  pricing:{title:eur=>`${eur} si vous êtes seul`,body:'Commencez par l’essai. Si vous ne faites rien, il s’arrête tout seul.',perMonth:'par mois',try:'Essayer',ask:'Demander',compare:'Comparer les offres',
   stop:'Sans engagement, vous arrêtez depuis votre compte.',
   plans:{solo:['Solo','Pour prospecter chaque semaine.'],pro:['Pro','Pour appeler tous les jours.'],team:['Équipe','Pour appeler à plusieurs, sans se marcher dessus.'],monday:['Liste du lundi','Une région, une liste déjà prête chaque lundi, sans rien chercher.']},
   volumes:(s,a)=>`${s} recherches et ${a} analyses par mois.`,seats:(n,x,m)=>`${n} comptes, puis ${x} par mois et par compte, jusqu’à ${m}.`},
  faq:{title:'Avant de vous lancer',items:[
   {q:'Vous trouvez ces entreprises où\u00a0?',a:'Au Bodacc, le bulletin officiel des annonces commerciales, et au registre des entreprises. Le lien vers la source est sur chaque fiche.'},
   {q:'Et le numéro de téléphone\u00a0?',a:'Un bouton ouvre la fiche Google Maps de l’entreprise. Vous vérifiez que c’est bien elle, puis vous appelez.'},
   {q:'La carte est à jour\u00a0?',a:'Elle compte les annonces publiées au Bodacc et la date de la dernière annonce est affichée dessous. Les entreprises individuelles n’y figurent pas. Celles qui refusent la prospection sont comptées sur la carte, mais elles ne vous sont jamais proposées.'},
   {q:'J’ai déjà Sales Navigator. Ça change quoi\u00a0?',a:'Sales Navigator vous montre qui contacter. ProspectOS vous montre quand. Une société reprise ou créée apparaît au registre dès la publication de son annonce, souvent bien avant d’avoir une page LinkedIn à jour. Les deux se complètent.'},
   {q:'Je dois configurer quelque chose\u00a0?',a:'Collez l’adresse de votre site\u00a0: votre métier et votre zone sont proposés. Vous corrigez si besoin.'}]},
  signup:{title:'Collez votre site. Commencez par une entreprise.',body:'Votre métier et votre zone sont proposés à partir de votre site.',
   points:['La raison d’appeler, sur chaque fiche','La source officielle, à un clic','Un premier message à adapter']},
 },
 en:{
  nav:{nav:'Main navigation',pricing:'Pricing',home:'ProspectOS, home',menu:'Menu'},
  footer:{discover:'Discover ProspectOS',legal:'Legal information'},
  hero:{title:'The bakery across the street has a new owner. Did you know?',
   subtitle:'ProspectOS tells you which companies to call this week in your area, and why now.',
   trade:'My trade',zone:'My area',others:'Other regions',soon:'Coming soon',quote:'On quote',demo:'Get a demo of my area',trial:days=>`Free ${days}-day trial`,
   barometer:'Elsewhere in France: new businesses in your department (in French)',
   audience:'For self-employed professionals, agencies and small businesses who do their own prospecting.'},
  soon:{title:where=>`Coming soon ${where}`,body:'Leave your request and we will tell you when it opens.',ask:'Let me know'},
  quote:{title:where=>`${where.replace(/^./,c=>c.toUpperCase())}, the weekly watch is on quote`,body:'Tell us who you are looking for and you get an answer before any commitment.',ask:'Ask for a quote'},
  map:{aria:where=>`Map of official notices by town ${where}. Choose a town in the list, or tap it.`,region:'Region or department',filter:'Type of notice',
   kinds:['All','Takeovers','New companies','Head-office moves'],town:'Find a town',townHint:'Meaux, Créteil…',tap:'Tap a town to see what has changed.',zoomIn:'Zoom in',zoomOut:'Zoom out',
   week:'7 days',month:'30 days',more:'See the last 30 days',replay:'Replay the month',stop:'Stop',source:'Bodacc, all trades',loading:'The map is on its way',
   failed:'The map cannot be displayed. Reload the page, or choose your area in the list.',
   none:'Nothing published here over this period. Try 30 days, or a nearby town.',
   other:'These notices do not match your trade. Try a nearby town.',
   counts:[['takeover','takeovers'],['new company','new companies'],['head-office move','head-office moves']]},
  phrase:{trade:'You pick up the phone. Your trade:',hello:'Hello,',you:['you have just taken over the business.','you have just set up your company.','you have just moved your head office.'],
   who:ask=>`Who handles ${ask}?`,open:'“',close:'”',known:'What you know',why:'Why this week',noMore:'What you no longer say',
   old:'“Hello, I am calling to introduce our company.”'},
  morning:{title:'A short list in the morning, not a file of 4,000 rows',body:'Each company comes with what has just changed there and a reason to call for your trade.',
   fictitious:'Fictitious companies.',
   rows:[{name:'Fournil Verdan',activity:'Bakery',town:'Melun',kind:0},{name:'Garage Tessaly',activity:'Car repair',town:'Meaux',kind:0},
    {name:'Pharmacie Lindel',activity:'Pharmacy',town:'Créteil',kind:2},{name:'Brasserie Corvéa',activity:'Restaurant',town:'Versailles',kind:1}],
   events:['Has just taken over a business','Has just been set up','Moved its head office']},
  sources:{title:'It is public. Someone still has to read it.',body:'Every day the Bodacc, the French official gazette, publishes business sales, new companies and head-office moves. We keep what concerns your trade and your area, with the link to the original.',
   noticeBefore:'FOURNIL VERDAN, société par actions simplifiée, 77000 Melun. ',notice:'Achat d’un fonds de commerce de boulangerie-pâtisserie',noticeAfter:' sis à Melun.',noticeLabel:'Fictitious notice, in the format of the Bodacc',
   promises:[
    {name:'We never write to anyone for you.',body:'Nothing is sent automatically. We prepare the message, you make the call or send it.'},
    {name:'A company opposed to prospecting does not appear.',body:'It is removed before you open the list. So are sole traders.'},
    {name:'No personal number in our files.',body:'A button opens the company’s public Google Maps page, where its number is often shown.'},
    {name:'We say “often”, not “surely”.',body:'A new owner often changes suppliers. Not always. You be the judge.'}],
   software:'The software in detail: official sources, evidence and pricing (in French)'},
  pricing:{title:eur=>`${eur} if you work alone`,body:'Start with the trial. If you do nothing, it simply ends.',perMonth:'per month',try:'Try it',ask:'Ask us',compare:'Compare the plans (in French)',
   stop:'No commitment, you cancel from your account.',
   plans:{solo:['Solo','To prospect every week.'],pro:['Pro','To make calls every day.'],team:['Team','To call as a team without overlapping.'],monday:['Monday list','One region, a list ready every Monday, nothing to search.']},
   volumes:(s,a)=>`${s} searches and ${a} analyses per month.`,seats:(n,x,m)=>`${n} accounts, then ${x} per month and per account, up to ${m}.`},
  faq:{title:'Before you start',items:[
   {q:'Where do you find these companies?',a:'In the Bodacc, the French official gazette of commercial notices, and in the company register. The link to the source is on every record.'},
   {q:'What about the phone number?',a:'A button opens the company’s Google Maps page. You check it is the right one, then you call.'},
   {q:'Is the map up to date?',a:'It counts the notices published in the Bodacc, and the date of the latest one is shown below it. Sole traders are not included. Companies that have opted out of sales outreach are counted on the map, but they are never suggested to you.'},
   {q:'I already have Sales Navigator. What does this change?',a:'Sales Navigator shows you who to contact. ProspectOS shows you when. A company that is taken over or set up appears in the register as soon as its notice is published, often well before it has an up-to-date LinkedIn page. The two work together.'},
   {q:'Do I need to set anything up?',a:'Paste your website address: your trade and your area are suggested. You correct them if needed.'}]},
  signup:{title:'Paste your website. Start with one company.',body:'Your trade and your area are suggested from your website.',
   points:['The reason to call, on every record','The official source, one click away','A first message to adapt']},
 },
};
