// What has just changed, said first and in few words (owner request, 27 Dec. 2026: « L'événement et sa date passent avant tout
// le reste »). One wording for Today and for the record. Only an official event the verification confirmed gets the short words;
// anything else keeps its own label. The date is the official notice's, never said to be the day of the event itself: hence
// « annoncé ». « Reprise », not « reprise de fonds » (« n'est clair que pour un comptable »). The notice says that the company took
// over a business, never that it was itself taken over.
import type {EventKey} from '../../onboarding/target-table.ts';

export type Fresh={event:string;place:string|null};
const SAID:Partial<Record<EventKey,string>>={TRANSFERT:'Transfert de siège annoncé',REPRISE:'Reprise annoncée',CREATION:'Création annoncée'};
// The three events as the record receives them, in words (EVENT_LABEL, src/onboarding/target-table.ts).
const KEY_OF:Record<string,EventKey>={'Transfert de siège':'TRANSFERT','Reprise d’un fonds (repreneur)':'REPRISE','Création':'CREATION'};

export const saidEvent=(k:EventKey):string|null=>SAID[k]??null;
const since=(days:number)=>days<=0?'aujourd’hui':days===1?'il y a 1 jour':`il y a ${days} jours`;
// « Transfert de siège annoncé il y a 9 jours »: the age on the day the page is opened. The exact date is beside the official
// notice. Without a date, the event alone.
export function eventSince(label:string,days:number|null):string{
 const said=saidEvent(KEY_OF[label]??'FUSION');
 return days===null?said??label:said?`${said} ${since(days)}`:`${label}, ${since(days)}`;
}
// The same words for a line of Activité, which knows its event by the type of the signal: a head-office move, a takeover or
// a creation that the verification confirmed. Any other event has no short words here (null).
const KEY_OF_TYPE:Record<string,EventKey>={TRANSFERT_SIEGE:'TRANSFERT',REPRISE_FONDS:'REPRISE',CREATION:'CREATION'};
export function confirmedSince(type:string|null,days:number|null):string|null{
 const said=type?saidEvent(KEY_OF_TYPE[type]??'FUSION'):null;
 return said?(days===null?said:`${said} ${since(days)}`):null;
}
export const capital=(s:string):string=>s?s[0]!.toLocaleUpperCase('fr-FR')+s.slice(1):s;
// « A transféré son siège de Lyon 3e à Annecy (74) · il y a 12 jours » → « de Lyon 3e à Annecy (74) ».
export const movePlaces=(move:string|null):string|null=>/^A transféré son siège ((?:de|d’|à|au|aux|vers) ?.+?)(?: · .*)?$/.exec(move??'')?.[1]??null;
// The reason to call without its first half, which repeats the event just above (as on the homepage): « Elle vient de reprendre un
// fonds de commerce : un repreneur revoit souvent… » → « Un repreneur revoit souvent… ». Any other sentence stays whole.
export function reasonOf(why:string|null):string|null{
 const said=/^(?:Elle|La société) [^:]+ : (.+)$/.exec(why??'')?.[1];
 return said?capital(said):why;
}
