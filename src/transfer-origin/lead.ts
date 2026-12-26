// B (owner decision, 12 Dec. 2026): the FIVE elements of a lead, said by ONE formatter for the Today card and the morning
// email, in this order:
//   1. the company's name + the event's label;
//   2. its activity in plain words — the official INSEE label of the code read in the proof « Activité dans vos cibles »;
//   3. « A transféré son siège de … à … · il y a N jours » (src/transfer-origin/format.ts);
//   4. the sentence « pourquoi maintenant » of the project's trade table (table v2, the trade's event);
//   5. « Vérifiée dans les registres officiels le [date] » — the date of the automatic verification.
// Every element comes from what the database already holds; one that is not there is left out, never guessed.
import {nafLabel} from '../domain/naf-labels.ts';
import {TABLE} from '../onboarding/target-table.ts';
import {moveSentence,type Move} from './format.ts';
import {addressFlagSentence,isAddressFlag} from '../nba/address-flags.ts';

// addressFlag (A, owner decision of 12 Dec. 2026): the move's address is a group's administrative move or a probable
// domiciliation — there are no new premises, so the explanation takes the place of the « pourquoi maintenant ».
export type LeadFacts={name:string;eventLabel:string;naf:string|null;move:Move|null;ageDays:number|null;tradeKey:string|null;eventKey:string|null;verifiedAt:string|null;addressFlag?:string|null};
export type LeadLines={name:string;event:string;activity:string|null;move:string|null;whyNow:string|null;verified:string|null};

const line=(v:string,max=200)=>v.replace(/[\u0000-\u001f\u007f\u2028\u2029]+/g,' ').replace(/\s+/g,' ').trim().slice(0,max);
export const ageFr=(d:number)=>d<=0?'aujourd’hui':d===1?'il y a 1 jour':`il y a ${d} jours`;
// The activity code an automatic proof quotes (migrations 076, 080: « activité principale (code NAF) : 56.30Z — … »).
export function activityCodeOf(excerpt:string|null|undefined):string|null{
 return /\(code NAF\) : (\d{2}\.\d{2}[A-Z])\b/.exec(excerpt??'')?.[1]??null;
}
// The trade table's sentence for this event (table v2: the trades' events and sentences are those of v1).
export function whyNowOf(tradeKey:string|null,eventKey:string|null):string|null{
 if(!tradeKey||!eventKey)return null;
 return TABLE.find(t=>t.key===tradeKey)?.events.find(e=>e.key===eventKey)?.why??null;
}
// A date in Paris, in words: « 7 décembre 2026 ».
export function dateFr(iso:string|null):string|null{
 if(!iso)return null;const d=new Date(iso);if(Number.isNaN(d.getTime()))return null;
 return new Intl.DateTimeFormat('fr-FR',{day:'numeric',month:'long',year:'numeric',timeZone:'Europe/Paris'}).format(d);
}
export function leadLines(f:LeadFacts):LeadLines{
 const when=dateFr(f.verifiedAt);
 return {name:line(f.name,120),event:line(f.eventLabel,80),activity:nafLabel(f.naf),
  move:f.move?`${moveSentence(f.move)}${f.ageDays===null?'':` · ${ageFr(f.ageDays)}`}`:null,
  whyNow:(isAddressFlag(f.addressFlag)?addressFlagSentence(f.addressFlag,!!f.move||f.eventKey==='TRANSFERT'):null)??whyNowOf(f.tradeKey,f.eventKey),verified:when?`Vérifiée dans les registres officiels le ${when}`:null};
}
// The same lines, in the email's text order (one per element, in the card's order).
export function leadText(l:LeadLines):string[]{
 return [`${l.name} · ${l.event}`,...[l.activity,l.move,l.whyNow,l.verified].filter((x):x is string=>!!x)];
}
