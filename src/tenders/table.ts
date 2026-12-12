// Table BOAMP v1 — public tenders matched to the trades of ProspectOS (owner decisions, 7 and 12 Dec. 2026). Deterministic,
// no AI: a notice (or one of its lots) belongs to a trade by its official purchase code (CPV) and by the words the buyer
// wrote in its title. Four trades: fire safety, cleaning, insurance brokerage, building works (16 trades of the building,
// matched lot by lot). A change to this table is a new BOAMP_TABLE_VERSION; tests/boamp-watch.test.ts pins the choices.
//
// Rules frozen with the table:
//  - insurance brokerage: the CPV code (66.51 — insurance services, brokerage included) or the expressions « contrat(s)
//    d'assurance » / « prestations d'assurance ». The word « assurance » alone NEVER suffices (« assurance qualité »);
//  - building, a notice divided into lots: each lot on its own. The lot's title names a trade → that trade; else a precise
//    CPV code; a generic code (« travaux de construction ») and a title naming nothing → no trade. Only works or building
//    maintenance lots are read (CPV 45, 50.70–50.73, or no code): a supply or study lot never belongs to the building;
//  - building, a notice without lots: its principal trade (precise CPV, or a title naming exactly one trade); otherwise a
//    works notice is « Entreprise générale ».
// v1.1 (12 Dec. 2026, from the first real collection, reported to the owner): guarding services (CPV 79.71) are never
// « sécurité incendie » even when a lot names SSIAP agents; « Entreprise générale » by default only for the general codes of
// the building (a sewer or a road is civil engineering, not a building); « VRD » → Terrassement – VRD, « éclairage » → Électricité.
// v1.2 (owner decision, 12 Dec. 2026): « Entreprise générale » is the building only; public works and civil engineering
// (sports grounds, cemeteries, hydraulic works, roads, networks) match no trade of the table; a title naming several
// trades gives those trades. Measured on the first collection replayed (1,107 notices): Entreprise générale 20 → 8.
export const BOAMP_TABLE_VERSION='boamp-v1.3-2026-12-12';

export const fold=(s:string)=>s.normalize('NFD').replace(/[\u0300-\u036f]/g,'').replace(/[œŒ]/g,'oe').replace(/[’`]/g,"'").toLowerCase().replace(/\s+/g,' ').trim();

export type CorpsKey='demolition'|'terrassement'|'gros-oeuvre'|'charpente-couverture'|'etancheite'|'facade'|'menuiserie'|'serrurerie'|'platrerie'
 |'isolation'|'carrelage'|'sols'|'peinture'|'electricite'|'cvc-plomberie'|'entreprise-generale';
type Corps={key:CorpsKey;label:string;cpv:readonly string[];words:readonly string[]};
// CPV prefixes (exact prefixes of the official list) and title words of each trade of the building.
export const CORPS:readonly Corps[]=Object.freeze([
 {key:'demolition',label:'Démolition – désamiantage – curage',cpv:['451111','451113','45262660'],words:['demolition','demolitions','desamiantage','curage des batiments','curage interieur','deconstruction']},
 {key:'terrassement',label:'Terrassement – VRD',cpv:['45112000','45112100','45112200','45112300','45112400','45112500','45112600'],words:['terrassement','terrassements','vrd','voirie et reseaux divers','voiries et reseaux divers']},
 {key:'gros-oeuvre',label:'Gros œuvre – maçonnerie – béton',cpv:['452232','452235','452622','452623','452625','45262620'],words:['gros oeuvre','gros-oeuvre','maconnerie','maconneries','beton arme','fondations']},
 {key:'charpente-couverture',label:'Charpente – couverture – zinguerie',cpv:['452611','452612','452613','452619','45422'],words:['charpente','charpentes','ossature bois','ossatures bois','couverture','couvertures','zinguerie','toiture','toitures']},
 {key:'etancheite',label:'Étanchéité',cpv:['452614'],words:['etancheite','etancheites']},
 {key:'facade',label:'Façades – ravalement – bardage',cpv:['45443','45262650','45452'],words:['facade','facades','ravalement','ravalements','bardage','bardages']},
 {key:'menuiserie',label:'Menuiseries intérieures et extérieures',cpv:['45420000','45421000','45421100','45421110','45421111','45421112','45421120','45421130','45421131','45421132','45421142','45421143','45421144','45421145','45421150','45421151','45421153'],words:['menuiserie','menuiseries','portes et fenetres','agencement','agencements']},
 {key:'serrurerie',label:'Serrurerie – métallerie',cpv:['45421140','45421147','45421148','45421160','45262670','45341','45342'],words:['serrurerie','serrureries','metallerie','metalleries','ferronnerie','garde-corps']},
 {key:'platrerie',label:'Plâtrerie – cloisons – faux plafonds',cpv:['45410','45324','45421141','45421146','45421152'],words:['platrerie','platreries','cloison','cloisons','doublage','doublages','faux plafond','faux plafonds','faux-plafond','faux-plafonds','plafonds']},
 {key:'isolation',label:'Isolation',cpv:['45320','45321','45323'],words:['isolation']},
 {key:'carrelage',label:'Carrelage – faïence',cpv:['45431'],words:['carrelage','carrelages','faience','faiences']},
 {key:'sols',label:'Sols souples – parquets',cpv:['454321'],words:['sols souples','sol souple','revetement de sol','revetements de sol','revetements de sols','revetement de sols','parquet','parquets']},
 {key:'peinture',label:'Peinture – revêtements muraux – vitrerie',cpv:['45442','45432200','45432210','45432220','45441'],words:['peinture','peintures','revetements muraux','revetement mural','vitrerie','papier peint']},
 {key:'electricite',label:'Électricité – courants forts et faibles',cpv:['45311','45312200','45312300','45314','45315','45316','45317','45310000'],words:['electricite','courant fort','courants forts','courant faible','courants faibles','cfo','cfa','eclairage',
  // v1.3 (owner decision, 12 Dec. 2026): a nurse-call system is low-voltage electrical work, never « entreprise générale ».
  'appel malade','appel-malade','appels malades','appel infirmiere','appel infirmieres']},
 {key:'cvc-plomberie',label:'Plomberie – chauffage – ventilation – climatisation',cpv:['4533'],words:['plomberie','sanitaire','sanitaires','chauffage','ventilation','climatisation','cvc']},
 {key:'entreprise-generale',label:'Entreprise générale – tous corps d’état',cpv:[],words:["tous corps d'etat",'tous corps d etat','tce','entreprise generale']},
]);
export const CORPS_KEYS=CORPS.map(c=>c.key);
export const corpsLabel=(k:string)=>CORPS.find(c=>c.key===k)?.label??null;
// Generic building codes: they name no trade.
const GENERIC=['45000000','45200000','4521','45300000','45400000','45450000','45453','45454','45262690','45262700','45262800'];
// Building works and the maintenance of building installations.
const WORKS=['45','5070','5071','5072','5073'];

export type TradeKey='securite-incendie'|'nettoyage'|'courtage-assurance'|'btp-second-oeuvre';
export const BOAMP_TRADES:readonly TradeKey[]=['securite-incendie','nettoyage','courtage-assurance','btp-second-oeuvre'];
const OTHER:Record<Exclude<TradeKey,'btp-second-oeuvre'>,{cpv:readonly string[];words:readonly string[];notCpv?:readonly string[]}>={
 'securite-incendie':{notCpv:['7971'],cpv:['3511','316251','316252','45312100','45343','50413200'],words:['securite incendie','ssi','detection incendie','desenfumage','extincteur','extincteurs','moyens de secours']},
 nettoyage:{cpv:['90911','90919','90910000'],words:['nettoyage des locaux','nettoyage de locaux','proprete des locaux','nettoyage des batiments','entretien des locaux','nettoyage des vitres']},
 // Owner decision (12 Dec. 2026): never the word « assurance » alone.
 'courtage-assurance':{cpv:['6651'],words:["contrat d'assurance","contrats d'assurance","contrat d assurance","contrats d assurance","prestations d'assurance","prestations d assurance","prestation d'assurance","prestation d assurance"]},
};

const cpvOk=(c:string|null|undefined):c is string=>typeof c==='string'&&/^\d{8}(-\d)?$/.test(c);
const has=(text:string,word:string)=>{
 const f=' '+fold(text).replace(/[^a-z0-9' -]/g,' ').replace(/\s+/g,' ')+' ';
 return new RegExp(`(?<![a-z])${word.replace(/[.*+?^${}()|[\]\\]/g,'\\$&')}(?![a-z])`).test(f);
};
export const isGeneric=(c:string)=>GENERIC.some(g=>c.startsWith(g));
export const isWorks=(c:string|null|undefined)=>!cpvOk(c)||WORKS.some(w=>c.startsWith(w));
export const corpsByCpv=(c:string|null|undefined):Set<CorpsKey>=>cpvOk(c)?new Set(CORPS.filter(k=>k.cpv.some(p=>c.startsWith(p))).map(k=>k.key)):new Set();
export const corpsByTitle=(t:string):Set<CorpsKey>=>new Set(CORPS.filter(k=>k.words.some(w=>has(t,w))).map(k=>k.key));

/** One lot of a notice divided into lots. */
export function lotCorps(cpv:string|null|undefined,title:string):Set<CorpsKey>{
 if(!isWorks(cpv))return new Set();
 const t=corpsByTitle(title);if(t.size)return t;
 return !cpvOk(cpv)||isGeneric(cpv)?new Set():corpsByCpv(cpv);
}
// v1.2 (owner decision, 12 Dec. 2026): « Entreprise générale » is the BUILDING only. Public works and civil engineering
// (sports grounds, cemeteries, hydraulic works, roads, networks) are never attached to any trade of the table — buyers
// also file them under building codes (a football pitch in 45212221, a cemetery in 45215400), so the title is read too.
const BUILDING_CPV=['4521','45262690','45262700','45262800'];
const CIVIL_CPV=['45215400','4511','4512','4522','4523','4524','4525'];
const BUILDING_WORDS=['batiment','batiments','bati','ecole','ecoles','groupe scolaire','college','colleges','lycee','lycees','creche','creches',
 'logement','logements','residence','immeuble','immeubles','gymnase','vestiaire','vestiaires','salle polyvalente','salle des fetes','salle de sport',
 'mairie','hotel de ville','mediatheque','bibliotheque','ehpad','maison de sante','maison de retraite','locaux','theatre','musee','hopital',
 'caserne','gendarmerie','universite','batiment modulaire','dojo','urgences','piscine','palais des sports','local','chaufferie','tous corps d\'etat','tous corps d etat','entreprise generale'];
const CIVIL_WORDS=['terrain de football','terrain de foot','terrains de football','terrain de sport','terrains de sport','terrain synthetique',
 'plateau sportif','stade','piste','cimetiere','cimetieres','caveau','caveaux','cavurne','cavurnes','concessions funeraires','columbarium',
 'barrage','digue','digues','ouvrage hydraulique','ouvrages hydrauliques','mur de soutenement','voirie','chaussee','trottoir','trottoirs',
 'assainissement','reseau','reseaux','eau potable','eaux pluviales','canalisation','canalisations','pont','ouvrage d\'art','ouvrages d\'art',
 'giratoire','rond-point','parking','espaces publics','espaces verts','enrobes','vrd','amenagement de la place','itineraire cyclable',
 'piste cyclable','genie civil','reservoir','reservoirs','points d\'apports volontaires','points d\'apport volontaire','talus','ruisseau','circuit'];
// Outdoor works around a building stay civil engineering, even when the title names the building.
const OUTDOOR_WORDS=['carrefour','abords','cour','parvis','amenagements exterieurs','amenagement exterieur','amenagements paysagers','amenagement paysager'];
// v1.3 (owner decisions, 12 Dec. 2026) — outside the WHOLE table, every trade included:
//  - historic monuments (restoration of a « monument historique », code 45212314): attached to no trade;
//  - stage machinery (« cintres », scenic machinery of a theatre): not building work, attached to no trade.
const EXCLUDED_CPV=['45212314'];
const EXCLUDED_WORDS=['monument historique','monuments historiques','monument national','monuments nationaux','monument classe','monument inscrit',
 'cintres','cintre','machinerie scenique','machineries sceniques','machinerie de scene','machinerie theatrale','equipements sceniques','equipement scenique',
 'mecanique de scene','dessus de scene','dessous de scene'];
export function isExcluded(n:{title:string;cpv:string|null|undefined;lots?:readonly {title:string;cpv:string|null}[]}):boolean{
 const codes=[n.cpv,...(n.lots??[]).map(l=>l.cpv)].filter(cpvOk);
 return codes.some(c=>EXCLUDED_CPV.some(p=>c.startsWith(p)))||EXCLUDED_WORDS.some(w=>has(n.title,w));
}
export const namesBuilding=(title:string)=>BUILDING_WORDS.some(w=>has(title,w));
/** Public works / civil engineering: never a trade of the table, unless the title names a building. */
// byCode: the purchase code counts too (a notice without lots); a notice divided into lots is judged on its title only —
// a hospital extension or a dojo filed under a site or sports code keeps its building lots.
export function isCivil(cpv:string|null|undefined,title:string,byCode=true):boolean{
 if(OUTDOOR_WORDS.some(w=>has(title,w)))return true;
 if(namesBuilding(title))return false;
 return CIVIL_WORDS.some(w=>has(title,w))||(byCode&&cpvOk(cpv)&&CIVIL_CPV.some(p=>cpv.startsWith(p)));
}
/** « Entreprise générale »: a building code, or — when the code is absent or general — a title that names a building;
 *  never civil engineering. A precise code of something else (lifts, landscaping, maintenance…) is never a building. */
export const isBuilding=(cpv:string|null|undefined,title:string)=>!isCivil(cpv,title)&&(
 (cpvOk(cpv)&&BUILDING_CPV.some(p=>cpv.startsWith(p)))||((!cpvOk(cpv)||isGeneric(cpv))&&namesBuilding(title)));

/** A notice without lots: its principal trade only. */
export function noticeCorps(cpv:string|null|undefined,title:string):Set<CorpsKey>{
 if(!isWorks(cpv)||isCivil(cpv,title))return new Set();
 if(cpvOk(cpv)&&!isGeneric(cpv)){const s=corpsByCpv(cpv);if(s.size)return s}
 const t=corpsByTitle(title);
 // v1.2: the trades the title names, each one (several trades named are not « entreprise générale » by themselves).
 if(t.size)return t;
 return isBuilding(cpv,title)?new Set<CorpsKey>(['entreprise-generale']):new Set();
}

export type ParsedLot={num:string|null;title:string;cpv:string|null};
export type ParsedNotice={title:string;cpv:string|null;lots:ParsedLot[];types:string[]};
export type Matched={trades:TradeKey[];lots:{num:string|null;title:string;corps:CorpsKey[]}[];corps:CorpsKey[]};

/** The trades of a notice, and for the building the trades of each lot. Pure. */
export function matchNotice(n:ParsedNotice):Matched{
 if(isExcluded(n))return {trades:[],lots:[],corps:[]};
 const trades=new Set<TradeKey>();
 const codes=[n.cpv,...n.lots.map(l=>l.cpv)].filter(cpvOk);
  for(const [k,v] of Object.entries(OTHER) as [Exclude<TradeKey,'btp-second-oeuvre'>,typeof OTHER[keyof typeof OTHER]][])
  {const ok=(c:string)=>!(v.notCpv??[]).some(p=>c.startsWith(p));
   // A text is read only when its own code (or the notice's) is not excluded: an SSIAP lot of a guarding contract is guarding.
   const own=[{t:n.title,c:n.cpv},...n.lots.map(l=>({t:l.title,c:l.cpv??n.cpv}))];
   if(codes.some(c=>ok(c)&&v.cpv.some(p=>c.startsWith(p)))||own.some(x=>(!cpvOk(x.c)||ok(x.c))&&v.words.some(w=>has(x.t,w))))trades.add(k)}
 const lots:Matched['lots']=[];const corps=new Set<CorpsKey>();
 // Without a CPV code (small notices, MAPA), the title is read only when the notice is a works contract (or states no
 // type): a supply of paint is never « peinture ». With a code, the code says whether it is works or maintenance.
 const worksType=!n.types.length||n.types.some(t=>/TRAVAUX/i.test(t));
 const readable=(c:string|null)=>cpvOk(c)||worksType;
 // v1.2: a public-works / civil-engineering notice is attached to no building trade, lot by lot included.
 if(isCivil(n.cpv,n.title,n.lots.length<2)){}
 else if(n.lots.length>=2){
  for(const l of n.lots){const c=l.cpv??null;if(!readable(c))continue;
   const s=[...lotCorps(c,l.title)];if(s.length){lots.push({num:l.num,title:l.title,corps:s});s.forEach(x=>corps.add(x))}}
 }else{
  const c=n.lots[0]?.cpv??n.cpv;
  if(readable(c))noticeCorps(c,n.title).forEach(x=>corps.add(x));
 }
 if(corps.size)trades.add('btp-second-oeuvre');
 return {trades:[...trades].sort(),lots,corps:[...corps].sort()};
}
