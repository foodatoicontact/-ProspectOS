// Prospects 2.0 bench data (/ui-v2/prospects, Preview only) and test fixture. Fictitious companies, .example domains.
// Dates are relative to `now` so the 90-day evidence window of scoreProspect / estimateFit always holds.
import type {Criterion,Evidence,Prospect} from '../../../domain/core.ts';
import type {RowEvents} from './model.ts';

export const BENCH_CRITERIA:Criterion[]=[
 {key:'target_fit',label:'Restauration avec point de vente physique en Occitanie',weight:35},
 {key:'local_decision',label:'Décision d’achat locale',weight:25},
 {key:'need_fit',label:'Besoin d’un canal direct',weight:25},
 {key:'contactability',label:'Canal de contact professionnel documenté',weight:15},
];
const day=86400000;
const iso=(now:Date,daysAgo:number)=>new Date(now.getTime()-daysAgo*day).toISOString();
const ev=(now:Date,o:Partial<Evidence>&Pick<Evidence,'id'|'criterion'|'status'>&{note?:string|null}):Evidence=>({value:true,source_url:'',excerpt:'',observed_at:iso(now,3),verified_by:null,...o});

export function benchProspects(now:Date):Prospect[]{
 const P=(o:Partial<Prospect>&Pick<Prospect,'id'|'name'>):Prospect=>({website:`https://${o.id}.example`,city:'',status:'À analyser',project_id:'bench',organization_id:'org',evidence:[],channels:[],...o});
 return [
  // Verified + declared by the person + a source to check + nothing on contactability.
  P({id:'cantine',name:'Cantine Exemple',...({siren:'000000001'} as Partial<Prospect>),city:'Toulouse',status:'À contacter',evidence:[
   ev(now,{id:'k-v',criterion:'target_fit',status:'VERIFIED',verified_by:'u',source_url:'https://presse.example/cantine',excerpt:'Cantine Exemple ouvre un second restaurant à Toulouse.'}),
   ev(now,{id:'k-d',criterion:'local_decision',status:'USER_DECLARED',note:'Le gérant décide seul, vu au salon.'}),
   ev(now,{id:'k-n',criterion:'need_fit',status:'NOT_VERIFIED',source_url:'https://cantine.example/commande',excerpt:'Commandez directement sur notre site.'}),
  ],channels:[{kind:'linkedin',value:'https://reseau.example/cantine',source_url:'https://cantine.example',verified:true},{kind:'email',value:'contact@cantine.example',source_url:'https://cantine.example',verified:false}]}),
  // Only a declaration: estimated, never "Vérifié".
  P({id:'burger',name:'Burger Fictif',city:'Montpellier',evidence:[
   ev(now,{id:'m-d',criterion:'target_fit',status:'USER_DECLARED'}),
   ev(now,{id:'m-f',criterion:'local_decision',status:'USER_DECLARED',value:false,note:'Groupe avec achats centralisés.'}),
  ]}),
  // Nothing documented.
  P({id:'rotisserie',name:'Rôtisserie Exemple',...({siren:'000000002'} as Partial<Prospect>),status:'Contacté'}),
  // Fully verified.
  P({id:'pizzeria',name:'Pizzeria Exemple',...({siren:'000000003'} as Partial<Prospect>),city:'Nîmes',status:'Intéressé',evidence:[
   ev(now,{id:'p-1',criterion:'target_fit',status:'VERIFIED',verified_by:'u',source_url:'https://presse.example/pizzeria',excerpt:'Pizzeria Exemple, à Nîmes.'}),
   ev(now,{id:'p-2',criterion:'contactability',status:'VERIFIED',verified_by:'u',source_url:'https://pizzeria.example/contact',excerpt:'Téléphone : 04 00 00 00 00.'}),
  ]}),
  // Added and worked on, then opposed to prospecting: apart, with its history (owner request, 25 Dec. 2026).
  P({id:'primeur',name:'Primeur Fictif',city:'Lyon',status:'Réponse',...({siren:'123456782',registry_exclusion:'OPPOSED',registry_excluded_at:now.toISOString(),registry_opposition_at:now.toISOString()} as Partial<Prospect>),evidence:[
   ev(now,{id:'v-v',criterion:'target_fit',status:'VERIFIED',verified_by:'u',source_url:'https://presse.example/primeur',excerpt:'Primeur Fictif rouvre après travaux.'}),
  ],channels:[{kind:'phone',value:'04 00 00 00 00',source_url:'https://primeur.example',verified:true}]}),
  // An inference to check, and a long name for 320 px.
  P({id:'brasserie',name:'Brasserie Fictive du Grand Marché Couvert de Perpignan',...({siren:'000000004'} as Partial<Prospect>),city:'Perpignan',evidence:[
   ev(now,{id:'b-i',criterion:'need_fit',status:'INFERRED_UNCONFIRMED',source_url:'https://annuaire.example/brasserie',excerpt:'Livraison via plateformes uniquement.'}),
  ]}),
 ];
}

// The confirmed events of these companies, as GET projects/:id/why-calls gives them (dates fixed: nothing is computed from them).
export const BENCH_EVENTS:Record<string,NonNullable<RowEvents[string]>&{days:number}>={
 cantine:{event:'Transfert de siège',date:'18 décembre 2026',days:9,move:'A transféré son siège de Blagnac à Toulouse',why_now:'Quand une entreprise transfère son siège, elle revoit souvent ses prestataires.'},
 rotisserie:{event:'Création',date:'21 décembre 2026',days:6,move:null,why_now:'Elle vient d’être créée : elle choisit souvent ses premiers prestataires maintenant.'},
 pizzeria:{event:'Reprise d’un fonds (repreneur)',date:'16 décembre 2026',days:11,move:null,why_now:'Elle vient de reprendre un fonds de commerce : un repreneur revoit souvent les contrats en place.'},
};
