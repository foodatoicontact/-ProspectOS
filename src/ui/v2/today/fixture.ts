// Frozen NBA rows for the /ui-v2/today bench (Preview only) and the tests. "canary": the three 6XPOS recommendations as
// stored on staging (NBA v1.3, rule INCOMPLETE_FIT_FRESH_SIGNAL). "all": the same plus synthetic rows covering every
// ZF1.1 action (CONTACT, ENGAGE, WATCH with a signal to check, WATCH with nothing to do, WAIT) — clearly fictitious names.
import type {TodayRow} from '../../../nba/today.ts';
import type {Statement} from '../../../nba/engine.ts';

const MISSING=['Indépendant ou petit réseau : décision d’achat locale (pas une grande chaîne aux achats centralisés)',
 'Commande directe, click & collect, fidélité, moindre dépendance aux plateformes','Un canal de contact professionnel documenté'];
const SUPPORTING=['Restauration avec point de vente physique en Occitanie'];
// The 6XPOS ICP behind these labels (UI-4: the criteria a declaration without a source can complete on the bench).
export const BENCH_CRITERIA=[{key:'target_fit',label:SUPPORTING[0]!},{key:'local_decision',label:MISSING[0]!},{key:'need_fit',label:MISSING[1]!},{key:'contactability',label:MISSING[2]!}];
const fact=(text:string,url:string|null=null,kind:'signal'|'evidence'|'public_content'='signal'):Statement=>({kind:'fact',text,refs:url?[{kind,id:`ref-${text.length}`,source_url:url}]:[]});

function row(o:{id:string;name:string;action:TodayRow['recommended_action'];type:string|null;place:string|null;age:number|null;status?:string|null;
 kind?:'signal'|'conversation'|null;opp:number;fit:number|null;intent:number;timing:number;fresh:number;eq:number;cov:number;state:string;
 supporting?:string[];missing?:string[];url?:string|null;rule:string;proof?:string;siren?:string|null}):TodayRow{
 const proof=o.proof??(o.type?`${o.name} : ${o.type==='EXPANSION'?'ouverture d’un nouveau restaurant':'nouvelle implantation'} annoncée.`:'');
 return {id:o.id,prospect_id:`p-${o.id}`,recommended_action:o.action,rule:o.rule,state:'PENDING',opportunity_score:o.opp,fit_score:o.fit,fit_basis:'mixed',
  intent_score:o.intent,timing_score:o.timing,freshness_score:o.fresh,evidence_quality_score:o.eq,primary_kind:o.kind===undefined?(o.type?'signal':null):o.kind,
  primary_signal_type:o.type,primary_evidence_status:o.status===undefined?'VERIFIED':o.status,signal_age_days:o.age,
  primary_detail:{signal_id:`s-${o.id}`,geo_relevance:o.place?'MATCH':undefined,place:o.place},
  scores:{fit:{profile:{state:o.state,coverage:o.cov,supporting:o.supporting??SUPPORTING,missing:o.missing??MISSING}}},target:null,
  explanation:{why_this_account:[fact('Restauration avec point de vente physique en Occitanie.',o.url??null,'evidence')],why_now:o.type?[fact(proof,o.url??null)]:o.kind==='conversation'?[fact(`${o.name} : conversation publique.`,o.url??null,'public_content')]:[],
   why_this_action:[{kind:'rule',text:`Règle ${o.rule}.`,refs:[]}],inferred:[],unknown:[]},computed_at:'2026-10-17T08:00:00Z',prospects:{name:o.name,...(o.siren!==undefined?{siren:o.siren}:{})}};
}

export const CANARY_ROWS:TodayRow[]=[
 row({id:'restauration',name:'Restauration Fictive',action:'WATCH',type:'EXPANSION',place:'Hérault (34)',age:25,opp:45,fit:35,intent:10,timing:64,fresh:68,eq:50,cov:35,state:'INCOMPLETE',
  url:'https://example.org/article-1',rule:'INCOMPLETE_FIT_FRESH_SIGNAL'}),
 row({id:'burger',name:'Burger Fictif',action:'WATCH',type:'NEW_LOCATION',place:'Toulouse',age:6,opp:44,fit:35,intent:7,timing:55,fresh:91,eq:50,cov:35,state:'INCOMPLETE',
  url:'https://example.org/article-2',rule:'INCOMPLETE_FIT_FRESH_SIGNAL'}),
 row({id:'rotisserie',name:'Rôtisserie Exemple',action:'WATCH',type:'NEW_LOCATION',place:'Carcassonne',age:6,opp:44,fit:35,intent:7,timing:55,fresh:91,eq:50,cov:35,state:'INCOMPLETE',
  url:'https://example.org/article-3',rule:'INCOMPLETE_FIT_FRESH_SIGNAL'}),
];

export const ALL_STATES_ROWS:TodayRow[]=[
 row({id:'contact',name:'Exemple Contact (fictif)',action:'CONTACT',type:'NEW_LOCATION',place:'Montpellier',age:3,opp:78,fit:80,intent:40,timing:70,fresh:95,eq:80,cov:100,
  state:'SUFFICIENT',supporting:[...SUPPORTING,'Décision d’achat locale'],missing:[],url:'https://example.org/annonce',rule:'FRESH_SIGNAL_FIT_SUFFICIENT'}),
 ...CANARY_ROWS,
 row({id:'inferred',name:'Exemple Signal à vérifier (fictif)',action:'WATCH',type:'NEW_LOCATION',place:'Nîmes',age:2,status:'INFERRED',opp:40,fit:50,intent:5,timing:60,fresh:97,eq:20,cov:60,
  state:'PARTIAL',missing:[],url:'https://example.org/article',rule:'INFERRED_SIGNAL_NEEDS_REVIEW'}),
 row({id:'engage',name:'Exemple Conversation (fictif)',action:'ENGAGE',type:null,kind:'conversation',place:null,age:1,opp:50,fit:60,intent:30,timing:65,fresh:90,eq:60,cov:70,
  state:'PARTIAL',missing:[],url:'https://example.org/discussion',rule:'PUBLIC_CONVERSATION_FIT'}),
 row({id:'watch',name:'Exemple Veille (fictif)',action:'WATCH',type:'PRODUCT_LAUNCH',place:'Perpignan',age:40,opp:20,fit:70,intent:3,timing:20,fresh:30,eq:60,cov:90,
  state:'SUFFICIENT',missing:[],url:'https://example.org/lancement',rule:'WEAK_TIMING_WATCH'}),
 row({id:'wait',name:'Exemple Attente (fictif)',action:'WAIT',type:null,place:null,age:null,opp:10,fit:20,intent:0,timing:0,fresh:0,eq:10,cov:20,state:'UNKNOWN',rule:'NO_TIMING'}),
];

// Owner decision (6 Dec. 2026): the Today screen of the demo — the companies to contact first, the companies not identified
// yet in one folded block. Fictitious names, example.org links, SIREN-shaped placeholders that are not real numbers.
export const DEMO_ROWS:TodayRow[]=[
 row({id:'d1',name:'Exemple Brasserie du Canal (fictif)',action:'CONTACT',type:'NEW_LOCATION',place:'Meaux',age:4,opp:80,fit:82,intent:40,timing:72,fresh:94,eq:80,cov:100,
  state:'SUFFICIENT',supporting:['Restaurant dans votre zone','Établissement recevant du public'],missing:[],url:'https://example.org/annonce-1',rule:'FRESH_SIGNAL_FIT_SUFFICIENT',siren:'000000001'}),
 row({id:'d2',name:'Exemple Hôtel des Remparts (fictif)',action:'CONTACT',type:'NEW_LOCATION',place:'Chelles',age:6,opp:76,fit:78,intent:35,timing:68,fresh:90,eq:80,cov:100,
  state:'SUFFICIENT',supporting:['Hôtel dans votre zone','Établissement recevant du public'],missing:[],url:'https://example.org/annonce-2',rule:'FRESH_SIGNAL_FIT_SUFFICIENT',siren:'000000002'}),
 row({id:'d3',name:'Exemple Entrepôts de la Marne (fictif)',action:'CONTACT',type:'EXPANSION',place:'Lagny-sur-Marne',age:9,opp:70,fit:75,intent:30,timing:60,fresh:85,eq:80,cov:100,
  state:'SUFFICIENT',supporting:['Entrepôt dans votre zone'],missing:[],url:'https://example.org/annonce-3',rule:'FRESH_SIGNAL_FIT_SUFFICIENT',siren:'000000003'}),
 ...['d4','d5','d6','d7'].map((id,i)=>row({id,name:`Exemple Société ${i+1} (fictif)`,action:'WATCH',type:'NEW_LOCATION',place:'Seine-et-Marne (77)',age:9,status:'INFERRED',opp:40-i,fit:null,intent:5,timing:55,fresh:90,eq:20,cov:0,
  state:'UNKNOWN',missing:[],url:`https://example.org/annonce-${4+i}`,rule:'UNKNOWN_FIT_FRESH_SIGNAL',siren:null})),
];

// The style of the application (owner request, 27 Dec. 2026): confirmed official events in French — a takeover, two moves, a
// creation, one company to confirm, one with nothing to do for now. Fictitious names, example.org links, no real number.
const lead=(event:string,naf:string,o:Partial<TodayRow>={}):Partial<TodayRow>=>({lead:{naf,trade_key:'nettoyage',verified_at:'2026-12-27T04:00:00Z',event},...o});
const place=(commune:string,postal_code:string)=>({commune,postal_code,department:postal_code.slice(0,2)});
const example=(id:string,name:string,type:string,city:string,age:number,url:string,more:Partial<TodayRow>,opp:number):TodayRow=>{
 const r=row({id,name,action:'CONTACT',type,place:city,age,opp,fit:80,intent:30,timing:70,fresh:90,eq:80,cov:100,state:'SUFFICIENT',missing:[],supporting:['Entreprise dans votre zone'],url,
  rule:'FRESH_SIGNAL_FIT_SUFFICIENT',siren:'000000001'});
 return {...r,...more,prospects:{...r.prospects!,city}};
};
export const EXAMPLE_ROWS:TodayRow[]=[
 example('e1','Bistrot Exemple','REPRISE_FONDS','Lyon 3e',4,'https://example.org/annonce-1',lead('REPRISE','56.10A'),90),
 example('e2','Garage Test','REPRISE_FONDS','Villeurbanne',9,'https://example.org/annonce-2',lead('REPRISE','45.20A'),85),
 example('e3','Hôtel Fictif','TRANSFERT_SIEGE','Annecy',12,'https://example.org/annonce-3',
  lead('TRANSFERT','55.10Z',{transfer:{status:'FOUND',former:place('Lyon','69003'),new:place('Annecy','74000')}}),80),
 example('e4','Boulangerie Modèle','NEW_LOCATION','Valence',15,'https://example.org/annonce-4',lead('CREATION','10.71C'),75),
 row({id:'e5',name:'Atelier Fictif',action:'WATCH',type:'NEW_LOCATION',place:'Chambéry',age:3,status:'INFERRED',opp:40,fit:50,intent:5,timing:60,fresh:97,eq:20,cov:60,
  state:'PARTIAL',missing:[],url:'https://example.org/annonce-5',rule:'INFERRED_SIGNAL_NEEDS_REVIEW',siren:'000000005'}),
 row({id:'e6',name:'Librairie Fictive',action:'WATCH',type:'PRODUCT_LAUNCH',place:'Grenoble',age:25,opp:20,fit:70,intent:3,timing:20,fresh:30,eq:60,cov:90,
  state:'SUFFICIENT',missing:[],url:'https://example.org/annonce-6',rule:'WEAK_TIMING_WATCH',siren:'000000006'}),
];
// A day without a new company: the same companies, all arrived before today; and nobody left to call.
export const CALM_ROWS:TodayRow[]=EXAMPLE_ROWS.map(r=>r.lead?{...r,lead:{...r.lead,verified_at:'2026-12-20T04:00:00Z'}}:r);
