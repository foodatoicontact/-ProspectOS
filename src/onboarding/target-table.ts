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
export const TABLE_VERSION='v2-2026-12-07';
export const TABLE_HISTORY=Object.freeze([
 {version:'v1-2026-12-06',change:'Table frozen by the owner (PR C, step C1).'},
 {version:'v2-2026-12-07',change:'Boulangeries-pâtisseries (10.71C, 10.71D) classées « commerces » (établissement recevant du public), plus « industrie » ; vente à distance (47.91A, 47.91B) jamais en cible prioritaire : cible secondaire « bureaux / entrepôt ».'},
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
 TRANSFERT:'déménager leur siège',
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
 toutes:{key:'toutes',label:'toutes les sociétés',naf:[] as string[],words:['entreprise','entreprises','societe','societes','pme','tpe']},
};
const t=(base:Omit<Target,'priority'|'byDefault'>,priority:1|2=1,byDefault=true):Target=>({...base,priority,byDefault});

export const TABLE:readonly Trade[]=Object.freeze([
 {key:'securite-incendie',label:'Sécurité incendie',who:'dans la sécurité incendie',status:'VALIDE',
  recognise:{naf:['80.20Z','43.21A','46.69B'],keywords:['incendie','extincteur','extincteurs','desenfumage','alarme incendie','ssi','securite incendie']},
  // ERP first; offices and other tertiary activities yes, after the ERP.
  targets:[t(T.restaurants),t(T.hotels),t(T.commerces),t(T.entrepots),t(T.industrie),t(T.ehpad),t(T.ecoles),t(T.tertiaire,2)],
  events:[
   {key:'TRANSFERT',why:'Elle vient de déménager : ses nouveaux locaux doivent être équipés et vérifiés (extincteurs, alarme, registre de sécurité).'},
   {key:'ETABLISSEMENT',why:'Elle vient d’ouvrir un nouveau site : il doit être équipé et vérifié avant d’accueillir du public ou des salariés.'},
   {key:'REPRISE',why:'Elle vient de changer de propriétaire : le nouveau dirigeant reprend les vérifications de sécurité et revoit ses prestataires.'},
   {key:'CREATION',why:'Elle vient d’ouvrir : ses locaux doivent être équipés et vérifiés (extincteurs, alarme, registre de sécurité).'},
   {key:'FUSION',why:'Elle vient d’absorber une autre société : les sites regroupés doivent être remis à niveau et vérifiés.'},
  ]},
 {key:'agence-web-seo',label:'Agence web et SEO',who:'une agence web et SEO',status:'VALIDE',
  recognise:{naf:['62.01Z','73.11Z','63.12Z'],keywords:['site internet','referencement','seo','creation de site','agence web']},
  targets:[t(T.commerces),t(T.restaurants),t(T.artisans),t(T.toutes,2)],
  events:[
   {key:'REPRISE',why:'Elle vient de changer de propriétaire : c’est le moment où l’on refait son site et sa fiche Google.'},
   {key:'CREATION',why:'Elle vient de démarrer : c’est le moment où l’on crée son site et sa fiche Google.'},
   {key:'TRANSFERT',why:'Elle vient de déménager : son adresse est à mettre à jour sur son site et sa fiche Google.'},
   {key:'ETABLISSEMENT',why:'Elle ouvre un nouvel établissement : il lui faut une page et une fiche Google pour se faire trouver.'},
   {key:'FUSION',why:'Elle vient d’absorber une autre société : sa marque et son site sont souvent à refaire.'},
  ]},
 {key:'nettoyage',label:'Nettoyage et propreté',who:'dans le nettoyage et la propreté',status:'VALIDE',
  recognise:{naf:['81.21Z','81.22Z'],keywords:['nettoyage','proprete','entretien de locaux']},
  // Restaurants: not by default (they often clean themselves), offered under « Modifier ».
  targets:[t(T.tertiaire),t(T.commerces),t(T.medical),t(T.syndics),t(T.entrepots),t(T.industrie),t(T.hotels),t(T.restaurants,2,false)],
  events:[
   {key:'TRANSFERT',why:'Elle s’installe dans de nouveaux locaux : il lui faut un prestataire de nettoyage dès l’arrivée.'},
   {key:'ETABLISSEMENT',why:'Elle ouvre un nouveau site : il lui faut un prestataire de nettoyage dès l’ouverture.'},
   {key:'REPRISE',why:'Elle vient de changer de propriétaire : le nouveau dirigeant revoit ses prestataires.'},
   {key:'CREATION',why:'Elle vient de s’installer : elle choisit ses premiers prestataires.'},
   {key:'FUSION',why:'Elle vient d’absorber une autre société : ses prestataires sont souvent renégociés.'},
  ]},
 {key:'expert-comptable',label:'Expert-comptable',who:'expert-comptable',status:'VALIDE',
  recognise:{naf:['69.20Z'],keywords:['expertise comptable','expert comptable','comptabilite','bilan']},
  targets:[t(T.toutes)],
  events:[
   {key:'REPRISE',why:'Elle vient de reprendre un fonds : elle doit choisir un expert-comptable avant son premier bilan.'},
   {key:'CREATION',why:'Elle vient d’être créée : elle doit choisir un expert-comptable avant son premier bilan.'},
   {key:'CEDANT',why:'Elle vient de vendre son fonds : il reste une société à liquider ou à transformer en holding, avec ses formalités.'},
   {key:'FUSION',why:'Elle vient d’absorber une autre société : une opération comptable lourde, à suivre de près.'},
   {key:'TRANSFERT',why:'Elle vient de déménager : c’est souvent le moment où l’on change de cabinet.'},
   {key:'ETABLISSEMENT',why:'Elle ouvre un nouvel établissement : sa comptabilité s’alourdit.'},
  ]},
 {key:'courtage-assurance',label:'Courtage en assurance',who:'courtier en assurance',status:'VALIDE',
  recognise:{naf:['66.22Z'],keywords:['courtier','courtage','assurance','prevoyance','multirisque']},
  targets:[t(T.btp),t(T.restaurants),t(T.commerces),t(T.transport),t(T.toutes,2)],
  events:[
   {key:'CREATION',why:'Nouvelle activité : ses contrats d’assurance doivent être créés.'},
   {key:'REPRISE',why:'Nouveau propriétaire : ses contrats d’assurance doivent être revus.'},
   {key:'TRANSFERT',why:'Nouveaux locaux : ses contrats d’assurance doivent être revus.'},
   {key:'ETABLISSEMENT',why:'Nouveau site : il doit être assuré.'},
   {key:'FUSION',why:'Elle vient d’absorber une autre société : ses contrats sont à regrouper.'},
  ]},
 {key:'btp-second-oeuvre',label:'BTP et second œuvre',who:'dans le BTP et le second œuvre',status:'VALIDE',
  recognise:{naf:['41','43.21A','43.22A','43.31Z','43.32A','43.32B','43.33Z','43.34Z'],keywords:['renovation','platrerie','peinture','menuiserie','electricite','plomberie']},
  // Promoters and dealers in property: not by default, offered under « Modifier ».
  targets:[t(T.commerces),t(T.restaurants),t(T.hotels),t(T.tertiaire),t(T.promoteurs,2,false),t(T.marchands,2,false)],
  events:[
   {key:'REPRISE',why:'Elle reprend un local : les travaux d’aménagement se décident dans les premières semaines.'},
   {key:'TRANSFERT',why:'Elle s’installe dans de nouveaux locaux : les travaux d’aménagement se décident dans les premières semaines.'},
   {key:'ETABLISSEMENT',why:'Elle ouvre un nouveau site : les travaux d’aménagement se décident dans les premières semaines.'},
   {key:'CREATION',why:'Elle vient de s’installer : les travaux d’aménagement se décident dans les premières semaines.'},
  ]},
 {key:'recrutement-interim',label:'Recrutement et intérim',who:'dans le recrutement et l’intérim',status:'VALIDE',
  recognise:{naf:['78.10Z','78.20Z','78.30Z'],keywords:['recrutement','interim','travail temporaire']},
  targets:[t(T.btp),t(T.logistique),t(T.industrie),t(T.restauration),t(T.commerces),t(T.transport)],
  events:[
   {key:'ETABLISSEMENT',why:'Elle ouvre un nouveau site : il faut constituer une équipe rapidement.'},
   {key:'REPRISE',why:'Elle vient de changer de propriétaire : il faut souvent renforcer l’équipe rapidement.'},
   {key:'TRANSFERT',why:'Elle vient de déménager : une partie de l’équipe est souvent à recruter sur place.'},
   {key:'FUSION',why:'Elle vient d’absorber une autre société : l’organisation et les équipes sont revues.'},
   {key:'CREATION',why:'Elle vient d’être créée : ses premiers recrutements arrivent.'},
  ]},
 {key:'immobilier-entreprise',label:'Immobilier d’entreprise',who:'dans l’immobilier d’entreprise',status:'VALIDE',
  recognise:{naf:['68.31Z','68.20B'],keywords:['bureaux','locaux commerciaux','immobilier d entreprise','bail commercial']},
  targets:[t(T.toutes)],
  events:[
   {key:'CREATION',why:'Elle vient de se créer : elle cherche des locaux.'},
   {key:'TRANSFERT',why:'Elle quitte son ancien local : un local se libère, et elle a peut-être besoin d’en trouver un autre.'},
   {key:'ETABLISSEMENT',why:'Elle s’agrandit : elle cherche un local pour son nouvel établissement.'},
   {key:'FUSION',why:'Elle vient d’absorber une autre société : ses locaux sont souvent regroupés.'},
  ]},
 {key:'fournisseurs-restauration',label:'Fournisseurs de la restauration (caisse, paiement, équipement)',who:'fournisseur de la restauration (caisse, paiement, équipement)',status:'VALIDE',
  recognise:{naf:['46.66Z','46.69B','66.19B','47.41Z'],keywords:['caisse enregistreuse','terminal de paiement','terminaux de paiement','equipement de cuisine','chr']},
  targets:[t(T.restaurants),t(T.traiteurs),t(T.hotels),t(T.boulangeries)],
  events:[
   {key:'REPRISE',why:'Le restaurant vient de changer de propriétaire : la caisse, le terminal de paiement et l’équipement se choisissent maintenant.'},
   {key:'CREATION',why:'Le restaurant vient d’ouvrir : la caisse, le terminal de paiement et l’équipement se choisissent maintenant.'},
   {key:'ETABLISSEMENT',why:'Un nouvel établissement ouvre : il faut l’équiper (caisse, terminal de paiement, cuisine).'},
  ]},
 // Added by the owner on 6 Dec. 2026, to be read again (A_VALIDER).
 {key:'gestion-patrimoine',label:'Gestion de patrimoine et banque privée',who:'en gestion de patrimoine ou banque privée',status:'A_VALIDER',
  recognise:{naf:['66.19B','66.30Z','70.22Z'],keywords:['gestion de patrimoine','cgp','placement','placements']},
  targets:[t(T.toutes)],
  events:[
   {key:'CEDANT',why:'Le dirigeant vient de vendre son fonds : il a un capital à placer et une société à transformer.'},
   {key:'FUSION',why:'Elle vient d’absorber une autre société : le patrimoine de la société et de son dirigeant est à réorganiser.'},
   {key:'REPRISE',why:'Le dirigeant vient de reprendre un fonds : son financement et sa protection sont à organiser.'},
  ]},
 {key:'avocat-affaires',label:'Avocat d’affaires',who:'avocat d’affaires',status:'A_VALIDER',
  recognise:{naf:['69.10Z'],keywords:['droit des affaires','cession','fusion']},
  targets:[t(T.toutes)],
  events:[
   {key:'FUSION',why:'Elle vient d’absorber une autre société : contrats, baux et salariés sont à reprendre.'},
   {key:'CEDANT',why:'Elle vient de vendre son fonds : garanties et suites de la cession sont à suivre.'},
   {key:'REPRISE',why:'Elle vient de reprendre un fonds : bail, contrats et garanties sont à vérifier.'},
   {key:'CREATION',why:'Elle vient d’être créée : statuts, pacte et premiers contrats sont à écrire.'},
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
