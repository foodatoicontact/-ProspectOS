// Étape 1 (mesure, owner decision of 6 Dec. 2026, migration 071): the cockpit's 48-hour indicator — pure helpers.
// The database returns counts only (public.admin_activation): accounts created in the period, how many are left out (test
// accounts, the administrator's own), not measured yet (created before the first event of the measure), in progress
// (younger than 48 hours), and among the others how many opened a record / saw a first list within 48 hours.
// Small volumes: the raw numbers are always shown next to a percentage, never a percentage alone.
export type Activation={days:number;measure_from:string|null;list_measure_from:string|null;created:number;excluded:number;not_measured:number;
 in_progress:number;eligible:number;opened_48h:number;list_eligible:number;listed_48h:number};

const pct=(n:number,d:number)=>d>0?`${Math.round(100*n/d)} %`:'—';
const plural=(n:number,one:string,many:string)=>`${n} ${n>1?many:one}`;

export type ActivationLine={label:string;value:string;detail:string};
export function activationLines(a:Activation):ActivationLine[]{
 return [
  {label:'Comptes créés',value:String(a.created),detail:`sur ${a.days} jours · ${plural(a.excluded,'exclu','exclus')} (test ou administrateur)`},
  {label:'Fiche ouverte en moins de 48 h',value:`${a.opened_48h} / ${a.eligible}`,detail:a.eligible?pct(a.opened_48h,a.eligible):'aucun compte mesurable sur la période'},
  {label:'Première liste en moins de 48 h',value:`${a.listed_48h} / ${a.list_eligible}`,detail:a.list_eligible?pct(a.listed_48h,a.list_eligible):'aucun compte mesurable sur la période'},
 ];
}
// What the figures leave aside, said plainly (so a small denominator is never mistaken for a result).
export function activationNote(a:Activation):string{
 const parts:string[]=[];
 if(a.in_progress)parts.push(`${plural(a.in_progress,'compte','comptes')} de moins de 48 h, en cours`);
 if(a.not_measured)parts.push(`${plural(a.not_measured,'compte créé','comptes créés')} avant le début de la mesure, non mesuré${a.not_measured>1?'s':''}`);
 return parts.join(' · ');
}
