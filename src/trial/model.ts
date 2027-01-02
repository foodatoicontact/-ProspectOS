// The trial of the watch (owner decisions, 20 Dec. 2026, migration 093): the « Aujourd'hui » banner during the trial and
// on its last two days, and the honest message about the companies the trial brought. Pure: the server reads
// public.trial_fill_status and the departments read each night (PUBLIC_EVENTS_ENRICH_DEPARTMENTS); the screen shows it.
// The watch's price is shown ONLY when every department of the zone lies in a region open to sale (SALE_OPEN_REGIONS);
// elsewhere the region « ouvre bientôt », with the same button. Until the self-service watch (#177) is live, the button is
// « Activer la veille <région> » / « Demander la veille de ma région » → /demande-veille with the zone's department prefilled.
import {CREATIONS_DEPARTMENTS,departmentSaleState,regionOnQuote} from '../domain/company-creations.ts';
import {dayNumber,parisDay} from '../domain/paris-day.ts';

// Owner decision (20 Dec. 2026): the automatic fill (at « C'est bon » and the nightly top-up) runs only with
// TRIAL_AUTOFILL_ENABLED. Absent: no fill at all; the raw register columns and the trial texts stay active.
export const trialAutofillEnabled=(env:Record<string,string|undefined>)=>['1','true'].includes((env.TRIAL_AUTOFILL_ENABLED??'').trim().toLowerCase());
// Migration 094 (owner decisions, 20 Dec. 2026): has_profile (a target is saved), the trial's companies verified / still to
// verify, and the last verification run (running, left for the night). Absent (the database before 094): the 093 states.
export type TrialVerify={running:boolean;finished_at:string|null;remaining?:number};
export type TrialStatus={trial:boolean;trial_ends_at:string|null;filled:number;departments:string[];zone_notices:number;zone_read:number;
 has_profile?:boolean;to_verify?:number;verified?:number;verify?:TrialVerify|null};
export type FillState='filled'|'few'|'none'|'reading'|'zone_not_read'|'no_target'|'verifying'|'verify_tonight';
export type TrialBanner={days_left:number;ending:boolean;fill:FillState;price:boolean;cta_href:string;title:string;line:string;body:string;fill_text:string|null;
 cta:string;secondary:string;
 // The words that unfold the line; absent: « Voir l’offre ».
 open?:string;
 // 094: the screen reads the banner again every few seconds while the verification runs, then refreshes « Aujourd'hui ».
 refresh?:true};
// Fewer than this and the screen says so honestly; under this share of the zone already read, « lecture en cours ».
export const FEW=10,READ_SHARE=0.7;

export function fillState(s:Pick<TrialStatus,'filled'|'departments'|'zone_notices'|'zone_read'|'has_profile'|'to_verify'|'verified'|'verify'>,read:readonly string[]):FillState{
 // Owner decision (20 Dec. 2026): no « aucune entreprise » before a target exists.
 if(s.has_profile===false)return 'no_target';
 const set=new Set(read);
 if(s.departments.length&&s.departments.some(d=>!set.has(d)))return 'zone_not_read';
 // 094: the trial's companies are being verified, or the register did not answer and the night takes the rest.
 const toVerify=s.to_verify??0,verified=s.verified??0;
 if(toVerify>0&&s.verify?.running)return 'verifying';
 if(toVerify>0&&verified===0&&(s.verify?.remaining??0)>0)return 'verify_tonight';
 if(s.filled<FEW&&s.zone_notices>0&&s.zone_read/s.zone_notices<READ_SHARE)return 'reading';
 if(s.filled===0)return 'none';
 return s.filled<FEW?'few':'filled';
}
export function priceShown(departments:readonly string[],read:readonly string[]):boolean{
 if(!departments.length)return false;
 return departments.every(code=>{const d=CREATIONS_DEPARTMENTS.find(x=>x.code===code);return !!d&&departmentSaleState(d,read)==='OPEN'});
}
export const FILL_TEXT:Record<Exclude<FillState,'filled'|'no_target'|'verifying'|'verify_tonight'>,string>={
 zone_not_read:'Votre zone n’est pas encore lue chaque nuit dans les registres officiels : aucune entreprise ne peut encore vous être proposée ici. Demandez une démo, nous vous dirons quand elle ouvre.',
 reading:'La lecture de votre zone dans les registres officiels est en cours : d’autres entreprises arriveront dans les prochains jours.',
 few:'Peu d’entreprises de votre zone correspondent à votre cible ce mois-ci : d’autres arriveront au fil des annonces officielles.',
 none:'Aucune entreprise de votre zone ne correspond encore à votre cible ce mois-ci. Vous pouvez élargir la zone ou les cibles dans « Votre cible ».',
};
// Texts of 094, to be shown to the owner on the Preview before the merge (owner decision, 20 Dec. 2026).
export function verifyingText(n:number){return n===1?'Nous vérifions une entreprise de votre zone dans les registres officiels. Elle apparaît ici dans quelques secondes.'
 :`Nous vérifions ${n} entreprises de votre zone dans les registres officiels. Elles apparaissent ici dans quelques secondes.`}
export function tonightText(n:number){return n===1?'Une entreprise n’a pas encore pu être vérifiée dans les registres officiels : la vérification reprend cette nuit ; si elle peut être contactée, elle apparaîtra ici demain matin.'
 :`${n} entreprises n’ont pas encore pu être vérifiées dans les registres officiels : la vérification reprend cette nuit ; celles qui peuvent être contactées apparaîtront ici demain matin.`}
export function fillText(fill:FillState,s:Pick<TrialStatus,'to_verify'|'verify'>):string|null{
 if(fill==='filled'||fill==='no_target')return null;
 if(fill==='verifying')return verifyingText(s.to_verify??0);
 if(fill==='verify_tonight')return tonightText(Math.min(s.to_verify??0,s.verify?.remaining??0)||(s.to_verify??0));
 return FILL_TEXT[fill];
}
// Owner decision (21 Dec. 2026): in a region open to sale the button reads « Activer la veille <région> »; elsewhere
// « Demander la veille de ma région » (no « Être prévenu de l'ouverture » function exists: it is the same request form).
// Until the online watch (#177) is live, both lead to the current watch request (/demande-veille, department prefilled).
export const CTA_ASK='Demander la veille de ma région';
// Owner decision (2 Jan. 2027): a zone in a region sold on quote only (Corse) is told so, never « ouvre bientôt ».
export const zoneOnQuote=(departments:readonly string[])=>departments.some(code=>{const d=CREATIONS_DEPARTMENTS.find(x=>x.code===code);return !!d&&regionOnQuote(d.region)});
export function watchCta(departments:readonly string[],read:readonly string[]):string{
 if(!priceShown(departments,read))return CTA_ASK;
 const region=CREATIONS_DEPARTMENTS.find(x=>x.code===departments[0])?.region;
 return region?`Activer la veille ${region}`:CTA_ASK;
}
export const CTA_SELF='Je préfère chercher moi-même : Solo ou Pro';
const PRICE='179 € par mois par région, sans engagement.';
const plural=(n:number)=>n>1?'s':'';
export function endingTitle(days:number){return days<=0?'Votre essai se termine aujourd’hui':days===1?'Votre essai se termine demain':`Votre essai se termine dans ${days} jours`}

// The banner's one line (owner decision, 22 Dec. 2026): « Essai · encore 5 jours », « Essai · se termine demain ».
export function trialLine(days:number){return `Essai · ${days<=0?'se termine aujourd’hui':days===1?'se termine demain':`encore ${days} jours`}`}

// Owner request (28 Dec. 2026). online: the watch can be bought online here, so « Activer la veille <région> » leads to it instead
// of the request form (owner decision, 20 Dec. 2026: the form only « tant que #177 n'est pas en prod »). subscribed: the organization
// already pays for a watch, so nothing is sold to it again.
export type TrialWatch={online:boolean;subscribed:boolean};
export const WATCH_BODY='Votre veille est active : votre liste arrive chaque lundi, même après l’essai.',WATCH_CTA='Voir ma veille';
export function trialBanner(s:TrialStatus,read:readonly string[],now:number,watch:TrialWatch={online:false,subscribed:false}):TrialBanner|null{
 if(!s.trial||!s.trial_ends_at)return null;
 // Calendar days in Paris: a trial that ends this evening « se termine aujourd’hui », not « demain ».
 const left=Math.max(0,dayNumber(parisDay(new Date(s.trial_ends_at)))-dayNumber(parisDay(new Date(now))));
 const ending=left<=2,price=priceShown(s.departments,read),fill=fillState(s,read);
 const dep=s.departments[0];
 const title=ending?endingTitle(left):`Votre essai de la veille · encore ${left} jour${plural(left)}`;
 // Texts validated by the owner (20 Dec. 2026): no long dash; the price only where the region is open to sale.
 const body=ending
  ?(price?'Pour continuer à recevoir chaque lundi les entreprises à appeler dans votre zone : la veille, 179 € par mois par région.'
    :zoneOnQuote(s.departments)?'Pour continuer à recevoir chaque lundi les entreprises à appeler dans votre zone : la veille, sur devis dans votre région.'
    :'Pour continuer à recevoir chaque lundi les entreprises à appeler dans votre zone : la veille ouvre bientôt dans votre région.')
  // With no company on the screen (zone not read, or none yet), the first sentence would contradict the message below.
  // Owner decision (20 Dec. 2026): « …à appeler, et pourquoi maintenant. », then the price where the region is open.
  // 094: « Voici les entreprises… à appeler » only once one of them is verified, never above an empty screen.
 :fill==='zone_not_read'||fill==='none'||fill==='no_target'||fill==='verifying'||fill==='verify_tonight'||((s.verified??1)===0)
   ?`Avec la veille, vous recevez chaque lundi les entreprises de votre zone à appeler, et pourquoi maintenant.${price?` ${PRICE}`:''}`
   :`Voici les entreprises de votre zone à appeler en ce moment. Avec la veille, vous en recevez de nouvelles chaque lundi, avec la raison d’appeler.${price?` ${PRICE}`:''}`;
 if(watch.subscribed)return {days_left:left,ending,fill,price:false,cta_href:'/veille',title,line:trialLine(left),body:WATCH_BODY,fill_text:fillText(fill,s),cta:WATCH_CTA,secondary:CTA_SELF,open:WATCH_CTA,
  ...(fill==='verifying'?{refresh:true}:{})};
 return {days_left:left,ending,fill,price,cta_href:watch.online&&price?'/veille':dep?`/demande-veille?departement=${encodeURIComponent(dep)}`:'/demande-veille',
  title,line:trialLine(left),body,fill_text:fillText(fill,s),cta:watchCta(s.departments,read),secondary:CTA_SELF,
  ...(fill==='verifying'?{refresh:true}:{})};
}
