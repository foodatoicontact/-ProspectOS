// Table « métier vendeur → entreprises à proposer », version 1, frozen by the owner on 6 Dec. 2026 (PR C, step C1).
// Deterministic and versioned, no AI: the client's trade is recognised from its register activity code and the words of its
// site (or of its free phrase), and the trade gives the companies to propose (targets), the events that make them worth a
// call (in order of pertinence for THAT trade: there is no universal order any more) and, for each event, the sentence
// « pourquoi maintenant » shown to the client — plain words, no jargon.
//
// Rules frozen with the table (owner decisions, 6 Dec. 2026):
//  - only contactable companies are ever proposed (migration 068: known to the register, active, not a sole trader, not
//    opposed to prospecting) — the table chooses, the database filters;
//  - REPRISE is the BUYER of a business (the « repreneur »), CEDANT the company that sold it (a legal person only);
//  - FUSION: the lead is always the absorbing company, never the absorbed one (src/onboarding/events.ts);
//  - a trade marked A_VALIDER was added by the owner for reading again: it is offered, and shown as such in the reports.
// A change to this table is a new TABLE_VERSION (a saved watch profile keeps the version it was made with). The guard test
// tests/onboarding-target-table.test.ts pins the frozen choices.
// v2 (owner decision, 7 Dec. 2026): two reclassifications for every trade of the table, by exact activity code —
// TABLE_RECLASS below. The trades, their targets, events and sentences are unchanged. A profile saved under v1 keeps its
// version string; the reclassification applies to every profile (owner: « pour tous les métiers de la table »).
// v3 (owner decision, 12 Dec. 2026 — audit of the « Pourquoi cette recommandation ? » panel): every sentence « pourquoi
// maintenant » says the fact of the notice, then the need as FREQUENT (« souvent »), never as certain (no « doit », « il
// faut »). A head-office transfer does not prove a change of premises: its sentence says it as a condition (« quand une
// entreprise change de locaux… »), never « elle a déménagé ». Trades, targets, events and their order are unchanged.
// v4 (owner decision, 19 Dec. 2026 — demo for the partner network of AI agencies): one new trade « Agence digitale et
// IA », recognised by the words of the site only (no register code: 62.01Z stays with « Agence web et SEO »), proposing
// small service and retail companies without specific regulated activities (no finance, insurance, law, accounting,
// health, schools). Every other trade, target, event and sentence is unchanged.
// v7 (owner decision, 22 Dec. 2026 — Axians demo): one new trade « Intégrateurs réseau, télécoms et sécurité »,
// recognised by the words of the site only (no register code), proposing every company; head-office transfers first.
// Every other trade, target, event and sentence is unchanged.
export const TABLE_VERSION='v7-2026-12-22';
export const TABLE_HISTORY=Object.freeze([
 {version:'v1-2026-12-06',change:'Table frozen by the owner (PR C, step C1).'},
 {version:'v2-2026-12-07',change:'Boulangeries-pâtisseries (10.71C, 10.71D) classées « commerces » (établissement recevant du public), plus « industrie » ; vente à distance (47.91A, 47.91B) jamais en cible prioritaire : cible secondaire « bureaux / entrepôt ».'},
 {version:'v3-2026-12-12',change:'Phrases « pourquoi maintenant » : le besoin présenté comme fréquent (« souvent »), jamais comme certain ; un transfert de siège ne prouve pas un changement de locaux (phrase au conditionnel « quand… »).'},
 {version:'v4-2026-12-19',change:'Nouveau métier « Agence digitale et IA » (démo partenaire) : services aux entreprises et commerces de proximité, sans activité réglementée ; phrases prudentes (« souvent »).'},
 {version:'v5-2026-12-20',change:'Phrases fidèles à l’annonce : une reprise dit « Elle vient de reprendre un fonds de commerce » (jamais « a changé de dirigeant / de propriétaire ») ; une création ne dit jamais que l’établissement a ouvert.'},
 {version:'v6-2026-12-20',change:'Nouveau métier « Brasseurs et fournisseurs de boissons » (démo La Deux Cinq) : cibles par code exact (restauration traditionnelle 56.10A, débits de boissons 56.30Z, cavistes 47.25Z, épiceries fines 47.29Z ; jamais la restauration rapide 56.10C) ; reprises puis créations ; les autres métiers inchangés.'},
 {version:'v7-2026-12-22',change:'Nouveau métier « Intégrateurs réseau, télécoms et sécurité » (démo Axians) : toutes les sociétés, transferts de siège d’abord, reconnu par les mots du site ; les autres métiers sont inchangés.'},
] as const);
// Table v2 — the two reclassifications, by exact activity code (never a prefix).
//  - shop: a bakery-pastry shop is a shop open to the public — the target « boulangeries » when the trade has it, else
//    « commerces », else « toutes les sociétés »; never « industrie » nor any other target.
//  - secondary: distance selling is never a priority target — the office target (« bureaux et activités tertiaires »,
//    shown « bureaux / entrepôt ») when chosen, else « toutes les sociétés »; never « commerces » nor any other target.
export const TABLE_RECLASS=Object.freeze({
 shop:Object.freeze({naf:Object.freeze(['10.71C','10.71D']),targets:Object.freeze(['boulangeries','commerces'])}),
 secondary:Object.freeze({naf:Object.freeze(['47.91A','47.91B']),targets:Object.freeze(['tertiaire']),label:'bureaux / entrepôt (vente à distance)'}),
});

export const EVENT_KEYS=['REPRISE','CEDANT','FUSION','TRANSFERT','ETABLISSEMENT','CREATION'] as const;
export type EventKey=typeof EVENT_KEYS[number];
// What the client reads: « On vous propose les entreprises de … qui viennent de [événements] ».
export const EVENT_PHRASE:Record<EventKey,string>={
 REPRISE:'reprendre un fonds de commerce',
 CEDANT:'vendre leur fonds de commerce',
 FUSION:'absorber une autre société',
 // Owner decision (22 Dec. 2026): a transfer notice does not prove new premises — « transférer », never « déménager ».
 TRANSFERT:'transférer leur siège',
 ETABLISSEMENT:'ouvrir un nouvel établissement',
 CREATION:'être créées',
};
export const EVENT_LABEL:Record<EventKey,string>={
 REPRISE:'Reprise d’un fonds (repreneur)',CEDANT:'Vente d’un fonds (cédant)',FUSION:'Fusion (société absorbante)',
 TRANSFERT:'Transfert de siège',ETABLISSEMENT:'Nouvel établissement',CREATION:'Création',
};

export type Target={key:string;label:string;
 // Activity-code prefixes ('56.10', '47', …); empty = every company. Internal: never shown to the client.
 naf:string[];
 // 1 = proposed first; 2 = proposed after the first ones.
 priority:1|2;
 // false = not proposed by default, offered under « Modifier ».
 byDefault:boolean;
 // Words a free phrase may use for this target (« Je vends … à des restaurants »).
 words:string[]};
export type TradeEvent={key:EventKey;why:string};
// who: the end of « Vous êtes … » on the confirmation screen.
export type Trade={key:string;label:string;who:string;status:'VALIDE'|'A_VALIDER';
 recognise:{naf:string[];keywords:string[]};
 targets:Target[];
 events:TradeEvent[]};

const range=(from:number,to:number)=>Array.from({length:to-from+1},(_,i)=>String(from+i).padStart(2,'0'));
// Shared target families (internal activity codes).
const T={
 restaurants:{key:'restaurants',label:'restaurants et bars',naf:['56.10','56.30'],words:['restaurant','restaurants','bar','bars','brasserie','brasseries','cafe','cafes']},
 hotels:{key:'hotels',label:'hôtels',naf:['55.10'],words:['hotel','hotels','hotellerie']},
 commerces:{key:'commerces',label:'commerces',naf:['47'],words:['commerce','commerces','boutique','boutiques','magasin','magasins','commercant','commercants']},
 entrepots:{key:'entrepots',label:'entrepôts',naf:['52.10'],words:['entrepot','entrepots','stockage']},
 logistique:{key:'logistique',label:'logistique',naf:['52'],words:['logistique','entrepot','entrepots']},
 industrie:{key:'industrie',label:'industrie',naf:range(10,33),words:['industrie','industriel','industriels','usine','usines']},
 ehpad:{key:'ehpad',label:'EHPAD',naf:['87.10A'],words:['ehpad','maison de retraite','maisons de retraite']},
 ecoles:{key:'ecoles',label:'écoles privées',naf:['85'],words:['ecole','ecoles','etablissement scolaire','formation']},
 tertiaire:{key:'tertiaire',label:'bureaux et activités tertiaires',naf:[...range(58,66),...range(69,74),'78','82'],words:['bureau','bureaux','tertiaire','cabinet','cabinets']},
 medical:{key:'medical',label:'cabinets médicaux',naf:['86.2'],words:['cabinet medical','cabinets medicaux','medecin','medecins','dentiste','dentistes']},
 syndics:{key:'syndics',label:'syndics de copropriété',naf:['68.32A'],words:['syndic','syndics','copropriete','coproprietes']},
 btp:{key:'btp',label:'BTP',naf:['41','42','43'],words:['btp','batiment','chantier','chantiers','artisan du batiment']},
 transport:{key:'transport',label:'transport routier',naf:['49.41'],words:['transport','transporteur','transporteurs','routier']},
 restauration:{key:'restauration',label:'hôtellerie et restauration',naf:['55','56'],words:['restauration','restaurant','restaurants','hotellerie','hotel','hotels']},
 artisans:{key:'artisans',label:'artisans et services de proximité',naf:['43','95','96','10.71','10.13B','45.20'],words:['artisan','artisans','coiffeur','coiffeurs','garage','garages','service de proximite','services de proximite']},
 traiteurs:{key:'traiteurs',label:'traiteurs',naf:['56.21'],words:['traiteur','traiteurs']},
 boulangeries:{key:'boulangeries',label:'boulangeries et pâtisseries',naf:['10.71C','10.71D'],words:['boulangerie','boulangeries','patisserie','patisseries']},
 promoteurs:{key:'promoteurs',label:'promoteurs immobiliers',naf:['41.10A'],words:['promoteur','promoteurs']},
 marchands:{key:'marchands',label:'marchands de biens',naf:['68.10'],words:['marchand de biens','marchands de biens']},
 // v4: business services and offices WITHOUT regulated activities (no 64-66 finance/insurance, 69 law/accounting, 71.11 architects).
 services:{key:'services',label:'services aux entreprises et bureaux',naf:['58','59','60','61','62','63','70','71.12','73','74','78','82'],words:['services aux entreprises','agence','agences','conseil','bureaux']},
 // v6: the beverage suppliers' customers, by exact activity code (never 56.10C fast food).
 restaurantsBars:{key:'restaurants-bars',label:'restaurants, brasseries et bars',naf:['56.10A','56.30Z'],words:['restaurant','restaurants','brasserie','brasseries','bar','bars','cafe','cafes']},
 cavistes:{key:'cavistes',label:'cavistes',naf:['47.25Z'],words:['caviste','cavistes','cave a vins','vins et spiritueux']},
 epiceriesFines:{key:'epiceries-fines',label:'épiceries fines',naf:['47.29Z'],words:['epicerie fine','epiceries fines']},
 toutes:{key:'toutes',label:'toutes les sociétés',naf:[] as string[],words:['entreprise','entreprises','societe','societes','pme','tpe']},
};
const t=(base:Omit<Target,'priority'|'byDefault'>,priority:1|2=1,byDefault=true):Target=>({...base,priority,byDefault});

export const TABLE:readonly Trade[]=Object.freeze([
 {key:'securite-incendie',label:'Sécurité incendie',who:'dans la sécurité incendie',status:'VALIDE',
  recognise:{naf:['80.20Z','43.21A','46.69B'],keywords:['incendie','extincteur','extincteurs','desenfumage','alarme incendie','ssi','securite incendie']},
  // ERP first; offices and other tertiary activities yes, after the ERP.
  targets:[t(T.restaurants),t(T.hotels),t(T.commerces),t(T.entrepots),t(T.industrie),t(T.ehpad),t(T.ecoles),t(T.tertiaire,2)],
  events:[
   {key:'TRANSFERT',why:'Elle a transféré son siège : quand une entreprise change de locaux, elle a souvent besoin de les équiper et de les faire vérifier (extincteurs, alarme, registre de sécurité).'},
   {key:'ETABLISSEMENT',why:'Elle a ouvert un nouvel établissement : un nouveau site a souvent besoin d’être équipé et vérifié avant d’accueillir du public ou des salariés.'},
   {key:'REPRISE',why:'Elle vient de reprendre un fonds de commerce : un repreneur revoit souvent les vérifications de sécurité et les prestataires.'},
   {key:'CREATION',why:'Elle vient d’être créée : une jeune entreprise a souvent des locaux à équiper et à faire vérifier.'},
   {key:'FUSION',why:'Elle a absorbé une autre société : les sites regroupés ont souvent besoin d’une remise à niveau.'},
  ]},
 {key:'agence-web-seo',label:'Agence web et SEO',who:'une agence web et SEO',status:'VALIDE',
  recognise:{naf:['62.01Z','73.11Z','63.12Z'],keywords:['site internet','referencement','seo','creation de site','agence web']},
  targets:[t(T.commerces),t(T.restaurants),t(T.artisans),t(T.toutes,2)],
  events:[
   {key:'REPRISE',why:'Elle vient de reprendre un fonds de commerce : un repreneur refait souvent le site et la fiche Google.'},
   {key:'CREATION',why:'Elle vient d’être créée : elle a souvent besoin d’un site et d’une fiche Google.'},
   {key:'TRANSFERT',why:'Elle a transféré son siège : son adresse est souvent à mettre à jour sur son site et sa fiche Google.'},
   {key:'ETABLISSEMENT',why:'Elle a ouvert un nouvel établissement : il a souvent besoin d’une page et d’une fiche Google.'},
   {key:'FUSION',why:'Elle a absorbé une autre société : sa marque et son site sont souvent à refaire.'},
  ]},
 {key:'agence-ia',label:'Agence digitale et IA',who:'une agence digitale et IA',status:'VALIDE',
  recognise:{naf:[],keywords:['intelligence artificielle','agence ia','ia generative','automatisation','agents ia','chatbot','transformation digitale']},
  targets:[t(T.commerces),t(T.services),t(T.artisans),t(T.restauration,2)],
  events:[
   {key:'CREATION',why:'Elle vient d’être créée : une jeune entreprise met souvent en place ses outils, son site et sa présence en ligne dans les premiers mois.'},
   {key:'REPRISE',why:'Elle vient de reprendre un fonds de commerce : un repreneur revoit souvent les outils, le site et les process dans les premiers mois.'},
   {key:'TRANSFERT',why:'Elle a transféré son siège : si elle a changé de locaux, elle en profite souvent pour remettre à plat ses outils et ses supports.'},
   {key:'ETABLISSEMENT',why:'Elle a ouvert un nouvel établissement : un nouveau lieu demande souvent d’organiser ses outils et sa présence en ligne.'},
   {key:'FUSION',why:'Elle a absorbé une autre société : les outils et les process des deux structures sont souvent à rapprocher.'},
  ]},
 {key:'nettoyage',label:'Nettoyage et propreté',who:'dans le nettoyage et la propreté',status:'VALIDE',
  recognise:{naf:['81.21Z','81.22Z'],keywords:['nettoyage','proprete','entretien de locaux']},
  // Restaurants: not by default (they often clean themselves), offered under « Modifier ».
  targets:[t(T.tertiaire),t(T.commerces),t(T.medical),t(T.syndics),t(T.entrepots),t(T.industrie),t(T.hotels),t(T.restaurants,2,false)],
  events:[
   {key:'TRANSFERT',why:'Elle a transféré son siège : quand une entreprise change de locaux, elle cherche souvent un prestataire de nettoyage.'},
   {key:'ETABLISSEMENT',why:'Elle a ouvert un nouveau site : il a souvent besoin d’un prestataire de nettoyage dès l’ouverture.'},
   {key:'REPRISE',why:'Elle vient de reprendre un fonds de commerce : un repreneur revoit souvent les prestataires, dont le nettoyage.'},
   {key:'CREATION',why:'Elle vient d’être créée : elle choisit souvent ses premiers prestataires dans les premiers mois.'},
   {key:'FUSION',why:'Elle a absorbé une autre société : ses prestataires sont souvent renégociés.'},
  ]},
 {key:'expert-comptable',label:'Expert-comptable',who:'expert-comptable',status:'VALIDE',
  recognise:{naf:['69.20Z'],keywords:['expertise comptable','expert comptable','comptabilite','bilan']},
  targets:[t(T.toutes)],
  events:[
   {key:'REPRISE',why:'Elle vient de reprendre un fonds de commerce : elle a souvent besoin d’un expert-comptable, ou d’en changer, avant son premier bilan.'},
   {key:'CREATION',why:'Elle vient d’être créée : elle a souvent besoin d’un expert-comptable avant son premier bilan.'},
   {key:'CEDANT',why:'Elle a vendu son fonds : la société qui reste est souvent à liquider ou à transformer, avec des formalités.'},
   {key:'FUSION',why:'Elle a absorbé une autre société : une opération comptable souvent lourde.'},
   {key:'TRANSFERT',why:'Elle a transféré son siège : c’est souvent le moment où l’on change de cabinet.'},
   {key:'ETABLISSEMENT',why:'Elle a ouvert un nouvel établissement : sa comptabilité s’alourdit souvent.'},
  ]},
 {key:'courtage-assurance',label:'Courtage en assurance',who:'courtier en assurance',status:'VALIDE',
  recognise:{naf:['66.22Z'],keywords:['courtier','courtage','assurance','prevoyance','multirisque']},
  targets:[t(T.btp),t(T.restaurants),t(T.commerces),t(T.transport),t(T.toutes,2)],
  events:[
   {key:'CREATION',why:'Elle vient d’être créée : elle a souvent ses premiers contrats d’assurance à souscrire.'},
   {key:'REPRISE',why:'Elle vient de reprendre un fonds de commerce : les contrats d’assurance sont souvent à revoir.'},
   {key:'TRANSFERT',why:'Elle a transféré son siège : quand une entreprise change de locaux, ses contrats d’assurance sont souvent à revoir.'},
   {key:'ETABLISSEMENT',why:'Elle a ouvert un nouveau site : il a souvent besoin d’être assuré.'},
   {key:'FUSION',why:'Elle a absorbé une autre société : ses contrats sont souvent à regrouper.'},
  ]},
 {key:'btp-second-oeuvre',label:'BTP et second œuvre',who:'dans le BTP et le second œuvre',status:'VALIDE',
  recognise:{naf:['41','43.21A','43.22A','43.31Z','43.32A','43.32B','43.33Z','43.34Z'],keywords:['renovation','platrerie','peinture','menuiserie','electricite','plomberie']},
  // Promoters and dealers in property: not by default, offered under « Modifier ».
  targets:[t(T.commerces),t(T.restaurants),t(T.hotels),t(T.tertiaire),t(T.promoteurs,2,false),t(T.marchands,2,false)],
  events:[
   {key:'REPRISE',why:'Elle vient de reprendre un fonds de commerce : un repreneur décide souvent de travaux d’aménagement dans les premières semaines.'},
   {key:'TRANSFERT',why:'Elle a transféré son siège : quand une entreprise change de locaux, des travaux d’aménagement se décident souvent dans les premières semaines.'},
   {key:'ETABLISSEMENT',why:'Elle a ouvert un nouveau site : des travaux d’aménagement se décident souvent dans les premières semaines.'},
   {key:'CREATION',why:'Elle vient d’être créée : des travaux d’aménagement se décident souvent dans les premières semaines.'},
  ]},
 {key:'recrutement-interim',label:'Recrutement et intérim',who:'dans le recrutement et l’intérim',status:'VALIDE',
  recognise:{naf:['78.10Z','78.20Z','78.30Z'],keywords:['recrutement','interim','travail temporaire']},
  targets:[t(T.btp),t(T.logistique),t(T.industrie),t(T.restauration),t(T.commerces),t(T.transport)],
  events:[
   {key:'ETABLISSEMENT',why:'Elle a ouvert un nouveau site : elle a souvent besoin de constituer une équipe rapidement.'},
   {key:'REPRISE',why:'Elle vient de reprendre un fonds de commerce : un repreneur a souvent besoin de renforcer l’équipe.'},
   {key:'TRANSFERT',why:'Elle a transféré son siège : quand une entreprise change de locaux, une partie de l’équipe est souvent à recruter sur place.'},
   {key:'FUSION',why:'Elle a absorbé une autre société : l’organisation et les équipes sont souvent revues.'},
   {key:'CREATION',why:'Elle vient d’être créée : ses premiers recrutements arrivent souvent dans les premiers mois.'},
  ]},
 {key:'immobilier-entreprise',label:'Immobilier d’entreprise',who:'dans l’immobilier d’entreprise',status:'VALIDE',
  recognise:{naf:['68.31Z','68.20B'],keywords:['bureaux','locaux commerciaux','immobilier d entreprise','bail commercial']},
  targets:[t(T.toutes)],
  events:[
   {key:'CREATION',why:'Elle vient d’être créée : elle cherche souvent des locaux.'},
   {key:'TRANSFERT',why:'Elle a transféré son siège : quand une entreprise change de locaux, l’ancien local se libère souvent.'},
   {key:'ETABLISSEMENT',why:'Elle a ouvert un nouvel établissement : une entreprise qui s’agrandit a souvent d’autres besoins de locaux.'},
   {key:'FUSION',why:'Elle a absorbé une autre société : ses locaux sont souvent regroupés.'},
  ]},
 {key:'fournisseurs-restauration',label:'Fournisseurs de la restauration (caisse, paiement, équipement)',who:'fournisseur de la restauration (caisse, paiement, équipement)',status:'VALIDE',
  recognise:{naf:['46.66Z','46.69B','66.19B','47.41Z'],keywords:['caisse enregistreuse','terminal de paiement','terminaux de paiement','equipement de cuisine','chr']},
  targets:[t(T.restaurants),t(T.traiteurs),t(T.hotels),t(T.boulangeries)],
  events:[
   {key:'REPRISE',why:'Elle vient de reprendre un fonds de commerce : la caisse, le terminal de paiement et l’équipement se choisissent souvent dans les premières semaines.'},
   {key:'CREATION',why:'Elle vient d’être créée : la caisse, le terminal de paiement et l’équipement se choisissent souvent avant l’ouverture.'},
   {key:'ETABLISSEMENT',why:'Un nouvel établissement ouvre : il a souvent besoin d’être équipé (caisse, terminal de paiement, cuisine).'},
  ]},
 // Added by the owner on 20 Dec. 2026 (table v6): breweries and beverage suppliers selling to bars, restaurants and
 // wine shops. Takeovers first, then creations; recognised by its own activity codes or the words of its site.
 {key:'fournisseurs-boissons',label:'Brasseurs et fournisseurs de boissons',who:'brasseur ou fournisseur de boissons',status:'VALIDE',
  recognise:{naf:['11.05Z','46.34Z'],keywords:['brasserie artisanale','micro-brasserie','microbrasserie','brasseur','brasseurs','bieres artisanales','biere artisanale','distributeur de boissons','grossiste en boissons']},
  targets:[t(T.restaurantsBars),t(T.cavistes),t(T.epiceriesFines)],
  events:[
   {key:'REPRISE',why:'Elle vient de reprendre un fonds de commerce : un repreneur revoit souvent ses fournisseurs et sa carte des boissons.'},
   {key:'CREATION',why:'Elle vient d’être créée : ses fournisseurs et sa carte des boissons se choisissent souvent avant l’ouverture.'},
  ]},
 // Added by the owner on 22 Dec. 2026 (table v7): network, telecom and IT-security integrators (Axians demo).
 // Every company is a target; head-office transfers first. Recognised by the words of the site only.
 {key:'integrateur-reseau',label:'Intégrateurs réseau, télécoms et sécurité',who:'intégrateur réseau, télécoms et sécurité',status:'VALIDE',
  recognise:{naf:[],keywords:['integrateur reseau','integrateur telecom','integrateur telecoms','integrateur reseaux','telephonie d entreprise','telephonie ip','infrastructure reseau','reseaux et telecoms','cybersecurite','securite informatique']},
  targets:[t(T.toutes)],
  events:[
   {key:'TRANSFERT',why:'Elle a transféré son siège : une entreprise qui change de locaux revoit souvent son réseau, sa téléphonie et sa sécurité informatique.'},
   {key:'CREATION',why:'Elle vient d’être créée : son réseau, sa téléphonie et sa sécurité informatique sont souvent à mettre en place.'},
   {key:'REPRISE',why:'Elle vient de reprendre un fonds de commerce : un repreneur revoit souvent le réseau, la téléphonie et la sécurité en place.'},
  ]},
 // Added by the owner on 6 Dec. 2026, to be read again (A_VALIDER).
 {key:'gestion-patrimoine',label:'Gestion de patrimoine et banque privée',who:'en gestion de patrimoine ou banque privée',status:'A_VALIDER',
  recognise:{naf:['66.19B','66.30Z','70.22Z'],keywords:['gestion de patrimoine','cgp','placement','placements']},
  targets:[t(T.toutes)],
  events:[
   {key:'CEDANT',why:'La société a vendu son fonds : son dirigeant a souvent un capital à placer et une société à transformer.'},
   {key:'FUSION',why:'Elle a absorbé une autre société : le patrimoine de la société et de son dirigeant est souvent à réorganiser.'},
   {key:'REPRISE',why:'Elle vient de reprendre un fonds de commerce : son financement et la protection du dirigeant sont souvent à organiser.'},
  ]},
 {key:'avocat-affaires',label:'Avocat d’affaires',who:'avocat d’affaires',status:'A_VALIDER',
  recognise:{naf:['69.10Z'],keywords:['droit des affaires','cession','fusion']},
  targets:[t(T.toutes)],
  events:[
   {key:'FUSION',why:'Elle a absorbé une autre société : contrats, baux et salariés sont souvent à reprendre.'},
   {key:'CEDANT',why:'Elle a vendu son fonds : garanties et suites de la cession sont souvent à suivre.'},
   {key:'REPRISE',why:'Elle vient de reprendre un fonds de commerce : bail, contrats et garanties sont souvent à vérifier.'},
   {key:'CREATION',why:'Elle vient d’être créée : pacte d’associés et premiers contrats sont souvent à écrire.'},
  ]},
] satisfies Trade[]);

export const tradeByKey=(key:string)=>TABLE.find(x=>x.key===key)??null;
// The targets proposed by default, priority first (the order of the table inside a priority).
export const defaultTargets=(trade:Trade)=>trade.targets.filter(x=>x.byDefault).sort((a,b)=>a.priority-b.priority);
// The priority of a company's target (owner decision, 7 Dec. 2026): distance selling (category DISTANCE_SELLING, codes
// 47.91A / 47.91B) is ALWAYS secondary, for every trade — nettoyage and BTP included, even where « bureaux » is a priority
// target: a priority target supposes premises that are almost certain, distance selling does not. No exception per trade.
export function targetPriority(trade:Trade,target:string,category?:string|null):1|2|null{
 if(category==='DISTANCE_SELLING')return 2;
 return trade.targets.find(t=>t.key===target)?.priority??null;
}
// What the client may add under « Modifier ».
export const optionalTargets=(trade:Trade)=>trade.targets.filter(x=>!x.byDefault);
