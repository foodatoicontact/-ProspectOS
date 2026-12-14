// Catalogue of the self-service prices, monthly AND annual (owner decision, 13 Dec. 2026: annual billing for every offer,
// "2 mois offerts"), and of the self-service company watch (veille en libre-service). Display and server-side checks only:
// nothing here grants anything — a paid plan or a watch is only ever activated by the Stripe webhook, after Stripe has
// confirmed the payment, and only when the price re-read from Stripe matches exactly what is written here.
// plans.ts keeps the historical monthly prices (hash-frozen); this module adds the annual ones next to them.
import {CHECKOUT_PRICES,TEAM_PRICING} from './plans.ts';
import {DEPARTMENTS} from '../discovery/geo-fr.ts';

export type BillingInterval='month'|'year';
export const isBillingInterval=(v:unknown):v is BillingInterval=>v==='month'||v==='year';
export const ANNUAL_BADGE='2 mois offerts';

// Solo and Pro: one fixed price per interval, in cents, EUR.
export const ANNUAL_PRICES:Record<'BETA'|'PRO',number>={BETA:49000,PRO:99000};
export function planUnitAmount(plan:'BETA'|'PRO',interval:BillingInterval):number{
 return interval==='month'?CHECKOUT_PRICES[plan].unitAmount:ANNUAL_PRICES[plan];
}
// Équipe: the same graduated shape (a flat amount for the first 2 accounts, then a price per account), per interval.
export const TEAM_ANNUAL={baseAmount:179000,extraSeatAmount:60000} as const;
export function teamTiers(interval:BillingInterval):{baseAmount:number;extraSeatAmount:number}{
 return interval==='month'?{baseAmount:TEAM_PRICING.baseAmount,extraSeatAmount:TEAM_PRICING.extraSeatAmount}:TEAM_ANNUAL;
}

// The self-service watch: one region, each additional region, or the whole of France. Without exclusivity
// (exclusivity stays quote-only), at most WATCH_WEEKLY_LIMIT companies per region and per week, WATCH_FRANCE_WEEKLY_LIMIT
// for the whole of France, sorted by priority. No minimum volume is promised.
export type WatchPriceKey='WATCH_REGION'|'WATCH_EXTRA'|'WATCH_FRANCE';
export const WATCH_PRICES:Record<WatchPriceKey,Record<BillingInterval,number>>={
 WATCH_REGION:{month:17900,year:179000},
 WATCH_EXTRA:{month:6000,year:60000},
 WATCH_FRANCE:{month:39900,year:399000},
};
export const WATCH_WEEKLY_LIMIT=50;
export const WATCH_FRANCE_WEEKLY_LIMIT=150;
// From this many regions the whole of France is offered instead (it costs less from 5 regions on, monthly and annual).
export const WATCH_FRANCE_SUGGESTED_FROM=5;

// Regions: INSEE codes, with their departments (geo-fr.ts is the single source of the departments).
export const WATCH_REGIONS:readonly {code:string;name:string}[]=[
 {code:'84',name:'Auvergne-Rhône-Alpes'},{code:'27',name:'Bourgogne-Franche-Comté'},{code:'53',name:'Bretagne'},
 {code:'24',name:'Centre-Val de Loire'},{code:'94',name:'Corse'},{code:'44',name:'Grand Est'},{code:'32',name:'Hauts-de-France'},
 {code:'11',name:'Île-de-France'},{code:'28',name:'Normandie'},{code:'75',name:'Nouvelle-Aquitaine'},{code:'76',name:'Occitanie'},
 {code:'52',name:'Pays de la Loire'},{code:'93',name:'Provence-Alpes-Côte d’Azur'},{code:'01',name:'Guadeloupe'},
 {code:'02',name:'Martinique'},{code:'03',name:'Guyane'},{code:'04',name:'La Réunion'},{code:'06',name:'Mayotte'},
];
const REGION_BY_CODE=new Map(WATCH_REGIONS.map(r=>[r.code,r]));
export const isWatchRegion=(v:unknown):v is string=>typeof v==='string'&&REGION_BY_CODE.has(v);
export const regionName=(code:string)=>REGION_BY_CODE.get(code)?.name??null;
export function regionDepartments(code:string):string[]{
 const r=REGION_BY_CODE.get(code);return r?DEPARTMENTS.filter(d=>d.region===r.name).map(d=>d.code):[];
}
export const ALL_DEPARTMENTS=():string[]=>DEPARTMENTS.map(d=>d.code);
export function regionOfDepartment(dep:string):string|null{
 const d=DEPARTMENTS.find(x=>x.code===dep);if(!d)return null;
 return WATCH_REGIONS.find(r=>r.name===d.region)?.code??null;
}

export type WatchScope={scope:'FRANCE'}|{scope:'REGIONS';regions:string[]};
// The Stripe lines of a watch, decided by the server from the regions it stored itself — never from the browser.
export function watchLines(s:WatchScope):{key:WatchPriceKey;quantity:number}[]{
 if(s.scope==='FRANCE')return [{key:'WATCH_FRANCE',quantity:1}];
 const n=s.regions.length;
 if(n<1)throw RangeError('at least one region');
 return n===1?[{key:'WATCH_REGION',quantity:1}]:[{key:'WATCH_REGION',quantity:1},{key:'WATCH_EXTRA',quantity:n-1}];
}
export function watchAmount(s:WatchScope,interval:BillingInterval):number{
 return watchLines(s).reduce((t,l)=>t+WATCH_PRICES[l.key][interval]*l.quantity,0);
}
// Weekly cap of a watch: 50 per region, 150 for the whole of France.
export const watchWeeklyLimit=(s:WatchScope)=>s.scope==='FRANCE'?WATCH_FRANCE_WEEKLY_LIMIT:WATCH_WEEKLY_LIMIT*s.regions.length;
// "1 790 €" — euros, French grouping, no decimals when whole.
export const euros=(cents:number)=>new Intl.NumberFormat('fr-FR',{style:'currency',currency:'EUR',maximumFractionDigits:cents%100?2:0}).format(cents/100);

// Coverage (owner decision, 14 Dec. 2026): « on ne vend jamais une zone qu'on ne lit pas ». A region is offered online only
// when EVERY one of its departments is read (PUBLIC_EVENTS_ENRICH_DEPARTMENTS); the whole of France only when every
// department is. The others stay on quote (« Bientôt disponible, demandez un devis »).
export function coveredRegions(departments:readonly string[]):string[]{
 const read=new Set(departments.map(d=>d.toUpperCase()));
 return WATCH_REGIONS.filter(r=>{const ds=regionDepartments(r.code);return ds.length>0&&ds.every(d=>read.has(d))}).map(r=>r.code);
}
export function franceCovered(departments:readonly string[]):boolean{
 const read=new Set(departments.map(d=>d.toUpperCase()));return ALL_DEPARTMENTS().every(d=>read.has(d));
}
export function scopeCovered(s:WatchScope,departments:readonly string[]):boolean{
 if(s.scope==='FRANCE')return franceCovered(departments);
 const ok=new Set(coveredRegions(departments));return s.regions.length>0&&s.regions.every(r=>ok.has(r));
}
