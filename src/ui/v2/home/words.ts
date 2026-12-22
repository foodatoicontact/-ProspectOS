// Small pure helpers of the homepage: numbers, dates and prices as each language writes them.
import type {Locale} from '../../../i18n/locale.ts';
import {CHECKOUT_PRICES,PLAN_QUOTAS,TEAM_PRICING} from '../../../domain/plans.ts';
import {WATCH_REGION_PRICE_EUR} from '../../../domain/watch-price.ts';
import {HOME_COPY} from './copy.ts';

// French thousands: a full no-break space — the narrow one Intl writes is almost invisible in the page's typeface.
export const count=(n:number,l:Locale)=>new Intl.NumberFormat(l==='en'?'en-GB':'fr-FR').format(n).replace(/\u202f/g,'\u00a0');
export const euros=(eur:number,l:Locale)=>l==='en'?`€${count(eur,l)}`:`${count(eur,l)}\u00a0€`;
const part=(iso:string,l:Locale,o:Intl.DateTimeFormatOptions)=>new Intl.DateTimeFormat(l==='en'?'en-GB':'fr-FR',{timeZone:'UTC',...o}).format(new Date(`${iso}T00:00:00Z`));
export function day(iso:string,l:Locale,month=true):string{
 const d=Number(iso.slice(8)),n=l==='fr'&&d===1?'1er':String(d);
 return month?`${n} ${part(iso,l,{month:'long'})}`:n;
}
// « du 14 au 20 décembre », « du 21 novembre au 20 décembre », « le 20 décembre ».
export function period(from:string,to:string,l:Locale):string{
 if(from===to)return l==='en'?`on ${day(to,l)}`:`le ${day(to,l)}`;
 const a=day(from,l,from.slice(0,7)!==to.slice(0,7));
 return l==='en'?`from ${a} to ${day(to,l)}`:`du ${a} au ${day(to,l)}`;
}
export const plural=(n:number,[one,many]:readonly [string,string],l:Locale)=>(l==='en'?n!==1:n>1)?many:one;
// The four offers of the page, from the plans the checkout itself uses.
export function homePlans(l:Locale){
 const p=HOME_COPY[l].pricing,extra=euros(TEAM_PRICING.extraSeatAmount/100,l);
 const q=(k:'BETA'|'PRO')=>p.volumes(PLAN_QUOTAS[k].discovery,PLAN_QUOTAS[k].analysis);
 return [
  {key:'solo',name:p.plans.solo[0],eur:CHECKOUT_PRICES.BETA.unitAmount/100,text:`${p.plans.solo[1]} ${q('BETA')}`,watch:false},
  {key:'pro',name:p.plans.pro[0],eur:CHECKOUT_PRICES.PRO.unitAmount/100,text:`${p.plans.pro[1]} ${q('PRO')}`,watch:false},
  {key:'team',name:p.plans.team[0],eur:TEAM_PRICING.baseAmount/100,text:`${p.plans.team[1]} ${p.seats(TEAM_PRICING.includedSeats,extra,TEAM_PRICING.maxSeats)}`,watch:false},
  {key:'monday',name:p.plans.monday[0],eur:WATCH_REGION_PRICE_EUR,text:p.plans.monday[1],watch:true},
 ] as const;
}
