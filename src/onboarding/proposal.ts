// The confirmation screen of C1, in plain words (owner decision, 6 Dec. 2026):
//   « Vous êtes [métier] à [ville]. On vous propose les entreprises de [cibles] autour de [zone] qui viennent de [événements]. »
// and the score explained in plain words. Never the words ICP, NAF or poids on screen (guard: FORBIDDEN_WORDS, tested).
import {EVENT_PHRASE,type EventKey,type Target,type Trade,defaultTargets} from './target-table.ts';
import {eventShown} from './event-sources.ts';

export const FORBIDDEN_WORDS=/\b(ICP|NAF|APE|poids|pond[ée]ration|weight)\b/i;
// « de » before a vowel is written « d’ » (« autour d’Annet-sur-Marne »).
export const de=(w:string)=>/^[aeiouyàâéèêîôûh]/i.test(w)?`d’${w}`:`de ${w}`;
const list=(xs:string[],and='et')=>xs.length<=1?(xs[0]??''):`${xs.slice(0,-1).join(', ')} ${and} ${xs[xs.length-1]}`;

export type Zone={departments:string[];radius_km:number;centre_label:string|null;communes:string[];postal_codes:string[]};
export function zoneLabel(z:Pick<Zone,'departments'|'radius_km'|'centre_label'>):string{
 const deps=z.departments.length?`dans ${z.departments.length>1?'les départements':'le département'} ${list(z.departments)}`:'';
 const ring=z.centre_label&&z.radius_km>0?`à ${z.radius_km} km autour ${de(z.centre_label)}`:'';
 return [ring,deps].filter(Boolean).join(' et ')||'votre secteur';
}
// Owner decision (21 Dec. 2026), « Votre cible »: we do not detect mergers and « déménager » promises new premises. The
// sentence names only what the notices say, transfers first: « de transférer leur siège, d’être reprises ou créées ».
// A takeover on either side (repreneur or cédant) reads « être reprises »; a merger or a new establishment is never named.
export function appEventsPhrase(events:readonly EventKey[]):string{
 const live=events.filter(eventShown);
 const parts:string[]=[];
 if(live.includes('TRANSFERT'))parts.push('de transférer leur siège');
 const rep=live.includes('REPRISE')||live.includes('CEDANT'),cre=live.includes('CREATION');
 if(rep&&cre)parts.push('d’être reprises ou créées');else if(rep)parts.push('d’être reprises');else if(cre)parts.push('d’être créées');
 if(parts.length===2&&!(rep&&cre))return `${parts[0]} ou ${parts[1]}`;
 return parts.join(', ');
}
// Owner decision (20 Dec. 2026), demo pages only: the events joined by « ou » (a company has one of them, not all) and a
// zone text of its own (« en Auvergne-Rhône-Alpes, 12 départements »). The app's confirmation screen is unchanged.
export function proposalSentence(p:{trade:Trade;city:string|null;targets:Target[];zone:Zone;events:EventKey[];who?:string;eventsJoin?:'et'|'ou';zoneText?:string}):string{
 // A trade outside the list (OTHER_TRADE) has no « Vous êtes … ».
 const who=p.who??(p.trade.who?`Vous êtes ${p.trade.who}${p.city?` à ${p.city}`:''}.`:'');
 const targets=list(p.targets.map(x=>x.label));
 // Owner decision (7 Dec. 2026): an event whose source is not connected yet is not named (src/onboarding/event-sources.ts).
 // Owner decision (20 Dec. 2026): each event gets its own « de », elided before a vowel (« d’être créées, de reprendre… »).
 const events=p.eventsJoin?list(p.events.filter(eventShown).map(e=>de(EVENT_PHRASE[e])),p.eventsJoin)
  :appEventsPhrase(p.events);
 // Owner decision (20 Dec. 2026): « de » is elided before a vowel (« qui viennent d’être créées »).
 return `${who} On vous propose les entreprises (${targets}) ${p.zoneText??zoneLabel(p.zone)}, qui viennent ${events}.`.trim();
}
// The default proposal of a trade: its default targets, its events in its own order.
export const defaultProposal=(trade:Trade)=>({targets:defaultTargets(trade),events:trade.events.map(e=>e.key)});

// The score, in plain words. The order of the trade's events and the priority of the target decide; a recent notice
// counts a little more; a probable domiciliation lowers it (never an exclusion). Returned as sentences, no number shown.
export type ScoreInput={trade:Trade;event:EventKey;targetPriority:1|2;daysAgo:number;domiciliation?:boolean};
export function score(i:ScoreInput):{value:number;reasons:string[]}{
 const rank=i.trade.events.findIndex(e=>e.key===i.event);
 if(rank<0)return {value:0,reasons:[]};
 let v=60-rank*8;const reasons:string[]=[];
 reasons.push(rank===0?'C’est l’événement le plus utile pour votre métier.':`C’est le ${rank+1}ᵉ événement le plus utile pour votre métier.`);
 if(i.targetPriority===1){v+=25;reasons.push('Elle fait partie des entreprises que vous visez en premier.')}else{v+=5;reasons.push('Elle fait partie des entreprises que vous visez ensuite.')}
 if(i.daysAgo<=7){v+=15;reasons.push('L’annonce date de moins d’une semaine.')}else if(i.daysAgo<=15){v+=8;reasons.push('L’annonce date de moins de quinze jours.')}
 if(i.domiciliation){v-=25;reasons.push('Sa nouvelle adresse accueille beaucoup d’entreprises : c’est probablement une domiciliation, pas de vrais locaux.')}
 return {value:Math.max(0,Math.min(100,v)),reasons};
}
