import {FOODATOI_CRITERIA,type Prospect,type Evidence} from './core.ts';
import {FICTIONAL} from './to-identify.ts';
export const DEMO_ORG='demo-organization';
// Owner decision (26 Dec. 2026): « exemples fictifs, avec « Exemple fictif » visible sur chaque fiche. Aucun nom, adresse ou
// SIREN réel, même proche. » The five businesses below do not exist: a common noun and a letter for a name, no street, no
// phone, no SIREN, and a site under « exemple-fictif.example »: « .example » is reserved for examples, nobody can own it (RFC 2606).
export const DEMO_PROJECT={id:'demo-exemples-fictifs',organization_id:DEMO_ORG,name:'Exemple · Restaurants',offer:'Exemple fictif : vous proposez aux restaurants une carte en ligne et une caisse simple pour les commandes à retirer, avec un abonnement fixe.',criteria:FOODATOI_CRITERIA};
function facts(source:string,items:[string,boolean,string][]):Evidence[]{return items.map(([criterion,value,excerpt],i)=>({id:`${source}-${i}`,criterion,value,excerpt,source_url:source,observed_at:'2026-12-01',status:'NOT_VERIFIED',verified_by:null}))}
const fictional=(id:string,name:string,items:[string,boolean,string][]):Prospect=>({id:`exemple-${id}`,project_id:DEMO_PROJECT.id,organization_id:DEMO_ORG,name,city:'Ville fictive',website:`https://${id}.exemple-fictif.example/`,status:'À analyser',evidence:facts(`https://${id}.exemple-fictif.example/`,items),channels:[]});
export const DEMO_PROSPECTS:Prospect[]=[
 fictional('restaurant-a','Restaurant fictif A',[['food',true,'Le site présente un restaurant de quartier.'],['region',true,'Le site situe le restaurant en Occitanie.'],['phone_orders',true,'La page propose de commander par téléphone.'],['platforms',true,'La page renvoie vers une plateforme de livraison.']]),
 fictional('restaurant-b','Restaurant fictif B',[['food',true,'Le site présente une offre de restauration rapide.'],['region',true,'Le site situe le restaurant en Occitanie.'],['platforms',true,'La page renvoie vers deux plateformes de livraison.']]),
 fictional('pizzeria-c','Pizzeria fictive C',[['food',true,'Le site présente une pizzeria.'],['region',true,'Le site situe la pizzeria en Occitanie.'],['phone_orders',true,'La page propose de commander par téléphone ou par SMS.']]),
 fictional('restaurant-d','Restaurant fictif D',[['food',true,'Le site présente une carte de burgers.'],['region',true,'Le site situe le restaurant en Occitanie.'],['platforms',true,'La page annonce une livraison par une plateforme.']]),
 fictional('salon-e','Salon de thé fictif E',[['food',true,'Le site présente des pâtisseries à emporter ou à commander en ligne.'],['region',true,'Le site situe le salon de thé en Occitanie.']]),
];
export const DEMO_NOTES:Record<string,string>={'exemple-restaurant-a':'Un lien de commande en ligne existe déjà : à vérifier avant d’appeler.','exemple-restaurant-b':'Une solution de commande est déjà en place : le besoin reste à confirmer.','exemple-pizzeria-c':'Un panier en ligne existe : ne pas présenter la pizzeria comme sans solution.','exemple-restaurant-d':'Commande et retrait sont proposés : aucun manque établi.','exemple-salon-e':'Commande en ligne et retrait déjà annoncés : vérifier le besoin réel avant d’appeler.'};
export const DEMO_NOTES_EN:Record<string,string>={'exemple-restaurant-a':'An online ordering link already exists: check it before calling.','exemple-restaurant-b':'An ordering solution is already in place: the need still has to be confirmed.','exemple-pizzeria-c':'An online cart exists: do not present the pizzeria as having no solution.','exemple-restaurant-d':'Ordering and pickup are offered: no established gap.','exemple-salon-e':'Online ordering and pickup already advertised: check the real need before calling.'};
// A device that opened the demo before 26 Dec. 2026 kept five real restaurants in its own storage: they are forgotten at the
// next visit of the home page, the only door of the demo. What the visitor did in the new demo is kept.
const REAL_BEFORE=['newschool','ofuzion','lombezienne','pimpmyburger','bapz'];
export function forgetRealDemo(given?:Pick<Storage,'getItem'|'removeItem'>):boolean{
 try{const storage=given??window.localStorage;const raw=storage.getItem('prospectos-demo-v1');if(!raw)return false;
  let kept:{projects?:{id?:string}[];prospects?:{id?:string}[]}|null=null;try{kept=JSON.parse(raw)}catch{/* unreadable: forgotten too */}
  if(kept&&!kept.projects?.some(p=>p.id==='foodatoi-demo')&&!kept.prospects?.some(p=>REAL_BEFORE.includes(String(p.id))))return false;
  storage.removeItem('prospectos-demo-v1');
  for(const id of REAL_BEFORE)for(const kind of ['observations','signals'])storage.removeItem(`prospectos-${kind}:${id}`);// they quote the real names
  return true;
 }catch{return false}// no storage on this device: nothing was kept
}
// Shown once when a visitor enters the demo — explains the evidence-first mechanics before they see a
// 0/100 score, so that state reads as "nothing reviewed yet" instead of "the engine is broken". Kept to
// exactly the 7 factual steps of the product's own mechanism — no marketing language, nothing a human
// reviewer hasn't actually done in this demo's own UI.
export const DEMO_ONBOARDING_STEPS:string[]=[
 'ProspectOS découvre une entreprise.',
 'Il collecte des observations depuis des sources publiques.',
 'Les observations ne deviennent pas automatiquement des preuves.',
 'L’humain vérifie.',
 'Le score est estimé automatiquement, puis confirmé par les preuves vérifiées.',
 'ProspectOS prépare ensuite l’approche.',
 'L’envoi reste humain.',
];
// English sibling of DEMO_ONBOARDING_STEPS for the FR/EN interface switcher (i18n bloc) — same 7
// factual steps, never a different or embellished sequence.
export const DEMO_ONBOARDING_STEPS_EN:string[]=[
 'ProspectOS discovers a business.',
 'It collects observations from public sources.',
 'Observations don’t automatically become evidence.',
 'A human verifies.',
 'The score is estimated automatically, then confirmed by verified evidence.',
 'ProspectOS then prepares the outreach.',
 'Sending stays human.',
];
// Short visual titles for the 7 onboarding steps above (same order, same count). Presentation only: the
// step sentences themselves stay exactly the factual text of DEMO_ONBOARDING_STEPS.
export const DEMO_ONBOARDING_TITLES:string[]=['Découverte','Observations','Statut','Vérification','Score','Approche','Action'];
export const DEMO_ONBOARDING_TITLES_EN:string[]=['Discovery','Observations','Status','Verification','Score','Outreach','Action'];
// The marker of each of the five records, said by the page's badge (the name of the constant is older than the decision above;
// app/page.tsx, frozen before the new interface, reads it).
export const DEMO_REAL_LABEL=FICTIONAL.fr;
export const DEMO_REAL_LABEL_EN=FICTIONAL.en;
// Read alongside DEMO_ONBOARDING_STEPS. States plainly what this public demo does and does not run live, so nobody concludes
// from the 5 fictional examples or from a fixture "Analyser le site" run that a web search or a site analysis happened.
export const DEMO_LIVE_LIMITATIONS:string[]=[
 'Les 5 restaurants de cette démo sont des exemples fictifs : ils n’existent pas, et personne n’est à contacter.',
 '« Trouver des prospects » fonctionne uniquement sur des exemples TEST synthétiques dans cette démo — aucune recherche web réelle n’est jamais lancée.',
 'L’extraction ou l’analyse d’un site réel en direct n’est pas exécutée dans cette démo publique.',
 'Cette capacité est disponible dans l’espace bêta connecté, selon les droits applicables.',
];
// English sibling of DEMO_LIVE_LIMITATIONS — same 4 disclosures, never a different claim about what
// this public demo does or doesn't run live.
export const DEMO_LIVE_LIMITATIONS_EN:string[]=[
 'The 5 restaurants of this demo are fictional examples: they do not exist, and there is nobody to contact.',
 '"Find prospects" only works on synthetic TEST examples in this demo — no real web search is ever run.',
 'Live extraction or analysis of a real website is not performed in this public demo.',
 'This capability is available in the connected beta workspace, subject to applicable access.',
];
