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

// The self-service watch: one region and each additional region. Metropolitan France is on quote (below). Without exclusivity
// (exclusivity stays quote-only), at most WATCH_WEEKLY_LIMIT companies per region and per week, WATCH_FRANCE_WEEKLY_LIMIT
// for metropolitan France, sorted by priority. No minimum volume is promised.
export type WatchPriceKey='WATCH_REGION'|'WATCH_EXTRA'|'WATCH_FRANCE';
export const WATCH_PRICES:Record<WatchPriceKey,Record<BillingInterval,number>>={
 WATCH_REGION:{month:17900,year:179000},
 WATCH_EXTRA:{month:6000,year:60000},
 WATCH_FRANCE:{month:59900,year:599000},
};
export const WATCH_WEEKLY_LIMIT=50;
// Owner decision (2 Jan. 2027): « France métropolitaine », Corsica included, overseas excluded, from 599 € a month (5 990 € a
// year), as many companies as 8 regions, ON QUOTE for now: never paid online (startWatchCheckout refuses it), shown with a
// link to the quote form. From 8 regions on it costs the same or less, so it is suggested from there.
export const WATCH_FRANCE_WEEKLY_LIMIT=400;
export const WATCH_FRANCE_SUGGESTED_FROM=8;
export const WATCH_FRANCE_NAME='France métropolitaine';
export const WATCH_FRANCE_QUOTE_HREF='/demande-veille?zone=france-metropolitaine';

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
// « France métropolitaine »: the 13 regions of the mainland and Corsica, without the 5 overseas ones.
const OVERSEAS=new Set(['01','02','03','04','06']);
export const FRANCE_REGIONS=WATCH_REGIONS.filter(r=>!OVERSEAS.has(r.code));
export const FRANCE_DEPARTMENTS=():string[]=>{const names=new Set(FRANCE_REGIONS.map(r=>r.name));return DEPARTMENTS.filter(d=>names.has(d.region)).map(d=>d.code)};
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
// Weekly cap of a watch: 50 per region, 400 for metropolitan France.
export const watchWeeklyLimit=(s:WatchScope)=>s.scope==='FRANCE'?WATCH_FRANCE_WEEKLY_LIMIT:WATCH_WEEKLY_LIMIT*s.regions.length;
// "1 790 €" — euros, French grouping, no decimals when whole.
export const euros=(cents:number)=>new Intl.NumberFormat('fr-FR',{style:'currency',currency:'EUR',maximumFractionDigits:cents%100?2:0}).format(cents/100);
// The one sentence for metropolitan France, everywhere (owner's words, 2 Jan. 2027).
export const franceQuote=(interval:BillingInterval='month')=>`Toute la ${WATCH_FRANCE_NAME}, à partir de ${euros(WATCH_PRICES.WATCH_FRANCE[interval])} ${interval==='year'?'par an':'par mois'} : parlons-en`;
// What the regions chosen cost next to it: nothing said under 8 regions, and never « moins cher » when the price is the same.
export function franceCompared(regions:number,interval:BillingInterval='month'):'le même prix'|'moins cher'|null{
 if(regions<WATCH_FRANCE_SUGGESTED_FROM)return null;
 const chosen=WATCH_PRICES.WATCH_REGION[interval]+WATCH_PRICES.WATCH_EXTRA[interval]*(regions-1),france=WATCH_PRICES.WATCH_FRANCE[interval];
 return france<chosen?'moins cher':france===chosen?'le même prix':null;
}

// Coverage (owner decision, 14 Dec. 2026): « on ne vend jamais une zone qu'on ne lit pas ». A region is offered online only
// when EVERY one of its departments is read (PUBLIC_EVENTS_ENRICH_DEPARTMENTS); metropolitan France only when every one of its
// departments is. The others stay on quote (« Bientôt disponible, demandez un devis »).
export function coveredRegions(departments:readonly string[]):string[]{
 const read=new Set(departments.map(d=>d.toUpperCase()));
 return WATCH_REGIONS.filter(r=>{const ds=regionDepartments(r.code);return ds.length>0&&ds.every(d=>read.has(d))}).map(r=>r.code);
}
export function franceCovered(departments:readonly string[]):boolean{
 const read=new Set(departments.map(d=>d.toUpperCase()));return FRANCE_DEPARTMENTS().every(d=>read.has(d));
}
export function scopeCovered(s:WatchScope,departments:readonly string[]):boolean{
 if(s.scope==='FRANCE')return franceCovered(departments);
 const ok=new Set(coveredRegions(departments));return s.regions.length>0&&s.regions.every(r=>ok.has(r));
}
