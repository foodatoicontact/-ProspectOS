// What has just changed, said first and in few words (owner request, 27 Dec. 2026: « L'événement et sa date passent avant tout
// le reste »). One wording for Today and for the record. Only an official event the verification confirmed gets the short words;
// anything else keeps its own label. The date is the official notice's, never said to be the day of the event itself: hence
// « annoncé ». The notice says that the company took over a business, never that it was itself taken over.
import type {EventKey} from '../../onboarding/target-table.ts';

export type Fresh={event:string;place:string|null};
const SAID:Partial<Record<EventKey,string>>={TRANSFERT:'Transfert de siège annoncé',REPRISE:'Reprise de fonds annoncée',CREATION:'Création annoncée'};
// The three events as the record receives them, in words (EVENT_LABEL, src/onboarding/target-table.ts).
const KEY_OF:Record<string,EventKey>={'Transfert de siège':'TRANSFERT','Reprise d’un fonds (repreneur)':'REPRISE','Création':'CREATION'};

export const saidEvent=(k:EventKey):string|null=>SAID[k]??null;
// « Reprise de fonds annoncée le 23 décembre 2026 »; without a date, the event alone.
export function eventOn(label:string,date:string|null):string{
 const said=saidEvent(KEY_OF[label]??'FUSION');
 return said?`${said}${date?` le ${date}`:''}`:`${label}${date?`, ${date}`:''}`;
}
// « A transféré son siège de Lyon 3e à Annecy (74) · il y a 12 jours » → « de Lyon 3e à Annecy (74) ».
export const movePlaces=(move:string|null):string|null=>/^A transféré son siège ((?:de|d’|à|au|aux|vers) ?.+?)(?: · .*)?$/.exec(move??'')?.[1]??null;
// The reason to call without its first half, which repeats the event just above (as on the homepage): « Elle vient de reprendre un
// fonds de commerce : un repreneur revoit souvent… » → « Un repreneur revoit souvent… ». Any other sentence stays whole.
export function reasonOf(why:string|null):string|null{
 const said=/^(?:Elle|La société) [^:]+ : (.+)$/.exec(why??'')?.[1];
 return said?said[0]!.toUpperCase()+said.slice(1):why;
}
