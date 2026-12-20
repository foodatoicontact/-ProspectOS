// The trial of the watch (owner decisions, 20 Dec. 2026, migration 093): the « Aujourd'hui » banner during the trial and
// on its last two days, and the honest message about the companies the trial brought. Pure: the server reads
// public.trial_fill_status and the departments read each night (PUBLIC_EVENTS_ENRICH_DEPARTMENTS); the screen shows it.
// The watch's price is shown ONLY when every department of the zone lies in a region open to sale (SALE_OPEN_REGIONS);
// elsewhere the region « ouvre bientôt », with the same button. Until the self-service watch (#177) is live, the button is
// « Recevoir une démo et un devis » → /demande-veille with the zone's department prefilled.
import {CREATIONS_DEPARTMENTS,departmentSaleState} from '../domain/company-creations.ts';

// Owner decision (20 Dec. 2026): the automatic fill (at « C'est bon » and the nightly top-up) runs only with
// TRIAL_AUTOFILL_ENABLED. Absent: no fill at all; the raw register columns and the trial texts stay active.
export const trialAutofillEnabled=(env:Record<string,string|undefined>)=>['1','true'].includes((env.TRIAL_AUTOFILL_ENABLED??'').trim().toLowerCase());
export type TrialStatus={trial:boolean;trial_ends_at:string|null;filled:number;departments:string[];zone_notices:number;zone_read:number};
export type FillState='filled'|'few'|'none'|'reading'|'zone_not_read';
export type TrialBanner={days_left:number;ending:boolean;fill:FillState;price:boolean;cta_href:string;title:string;body:string;fill_text:string|null;
 cta:string;secondary:string};
const DAY=86_400_000;
// Fewer than this and the screen says so honestly; under this share of the zone already read, « lecture en cours ».
export const FEW=10,READ_SHARE=0.7;

export function fillState(s:Pick<TrialStatus,'filled'|'departments'|'zone_notices'|'zone_read'>,read:readonly string[]):FillState{
 const set=new Set(read);
 if(s.departments.length&&s.departments.some(d=>!set.has(d)))return 'zone_not_read';
 if(s.filled<FEW&&s.zone_notices>0&&s.zone_read/s.zone_notices<READ_SHARE)return 'reading';
 if(s.filled===0)return 'none';
 return s.filled<FEW?'few':'filled';
}
export function priceShown(departments:readonly string[],read:readonly string[]):boolean{
 if(!departments.length)return false;
 return departments.every(code=>{const d=CREATIONS_DEPARTMENTS.find(x=>x.code===code);return !!d&&departmentSaleState(d,read)==='OPEN'});
}
export const FILL_TEXT:Record<Exclude<FillState,'filled'>,string>={
 zone_not_read:'Votre zone n’est pas encore lue chaque nuit dans les registres officiels : aucune entreprise ne peut encore vous être proposée ici. Demandez une démo, nous vous dirons quand elle ouvre.',
 reading:'La lecture de votre zone dans les registres officiels est en cours : d’autres entreprises arriveront dans les prochains jours.',
 few:'Peu d’entreprises de votre zone correspondent à votre cible ce mois-ci : d’autres arriveront au fil des annonces officielles.',
 none:'Aucune entreprise de votre zone ne correspond encore à votre cible ce mois-ci. Vous pouvez élargir la zone ou les cibles dans « Votre cible ».',
};
export const CTA_DEMO='Recevoir une démo et un devis';
export const CTA_SELF='Je préfère chercher moi-même : Solo ou Pro';
const PRICE='179 € par mois par région, sans engagement.';
const plural=(n:number)=>n>1?'s':'';
export function endingTitle(days:number){return days<=0?'Votre essai se termine aujourd’hui':days===1?'Votre essai se termine demain':`Votre essai se termine dans ${days} jours`}

export function trialBanner(s:TrialStatus,read:readonly string[],now:number):TrialBanner|null{
 if(!s.trial||!s.trial_ends_at)return null;
 const left=Math.max(0,Math.ceil((Date.parse(s.trial_ends_at)-now)/DAY));
 const ending=left<=2,price=priceShown(s.departments,read),fill=fillState(s,read);
 const dep=s.departments[0];
 const title=ending?endingTitle(left):`Votre essai de la veille · encore ${left} jour${plural(left)}`;
 // Texts validated by the owner (20 Dec. 2026): no long dash; the price only where the region is open to sale.
 const body=ending
  ?(price?'Pour continuer à recevoir chaque lundi les entreprises à appeler dans votre zone : la veille, 179 € par mois par région.'
    :'Pour continuer à recevoir chaque lundi les entreprises à appeler dans votre zone : la veille ouvre bientôt dans votre région.')
  // With no company on the screen (zone not read, or none yet), the first sentence would contradict the message below.
  // Owner decision (20 Dec. 2026): « …à appeler, et pourquoi maintenant. », then the price where the region is open.
  :fill==='zone_not_read'||fill==='none'
   ?`Avec la veille, vous recevez chaque lundi les entreprises de votre zone à appeler, et pourquoi maintenant.${price?` ${PRICE}`:''}`
   :`Voici les entreprises de votre zone à appeler en ce moment. Avec la veille, vous en recevez de nouvelles chaque lundi, avec la raison d’appeler.${price?` ${PRICE}`:''}`;
 return {days_left:left,ending,fill,price,cta_href:dep?`/demande-veille?departement=${encodeURIComponent(dep)}`:'/demande-veille',
  title,body,fill_text:fill==='filled'?null:FILL_TEXT[fill],cta:CTA_DEMO,secondary:CTA_SELF};
}
