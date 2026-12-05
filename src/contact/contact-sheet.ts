// PR B1 — « Joindre le décideur » (owner decision, 5 Dec. 2026). What the record shows to reach a company that may be
// prospected: its executives (natural persons) and head office, read LIVE from the public register by the server
// (src/contact/contact-api.ts) and never stored; a LinkedIn people-search link the person opens themselves; a postal
// letter built from the message draft. This module is shared by the server and the browser: it never fetches anything,
// never writes anything, and never sends anything.
//  - LinkedIn: only a search address built here, in the browser, and opened by the person. ProspectOS never calls, reads
//    or scrapes LinkedIn (tests/registry-contact.test.ts).
//  - The letter ends with the register mention validated by the owner (provisionally, under review by their lawyer): where
//    the details come from, and how to object to any new letter, in writing. Owner decision (5 Dec. 2026): the STOP line
//    (« répondez STOP ») is for digital messages only (e-mail, LinkedIn) — it is taken out of the letter.
import {OPT_OUT_LINE} from '../outreach/compose.ts';
import {isBodaccHref} from '../analytics/product-events.ts';

export type ContactPerson={first_names:string;last_name:string;role:string};
export type ContactSheet={siren:string;name:string;address:string|null;people:ContactPerson[];source_url:string};
export type Locale='fr'|'en';

// Owner text (5 Dec. 2026, provisionally validated, under review by their lawyer). The sender's address replaces the
// bracket once the person has typed it; until then the bracket stays visible and the letter cannot be copied or printed.
export const SENDER_PLACEHOLDER={fr:'[adresse de l’expéditeur]',en:'[sender’s address]'} as const;
export const LETTER_MENTION={
 fr:(sender:string)=>`Vos coordonnées proviennent du registre public des entreprises. Vous pouvez vous opposer à tout nouveau courrier en écrivant à ${sender}.`,
 en:(sender:string)=>`Your details come from the public business register. You can object to any further letter by writing to ${sender}.`,
} as const;

const clean=(s:string)=>s.replace(/\s+/g,' ').trim();
// « JEAN PIERRE » → « Jean Pierre », « DUPONT-MARTIN » → « Dupont-Martin »: the register writes names in capitals.
export const properCase=(s:string)=>clean(s).toLocaleLowerCase('fr-FR').replace(/(^|[\s\-'’])(\p{L})/gu,(_,sep:string,ch:string)=>sep+ch.toLocaleUpperCase('fr-FR'));
export const personName=(p:ContactPerson)=>clean(`${properCase(p.first_names)} ${properCase(p.last_name)}`);
// The first given name only: « Jean Pierre Marie » is « Jean » on a profile.
const firstGiven=(p:ContactPerson)=>properCase(p.first_names).split(' ')[0]??'';

// A LinkedIn PEOPLE SEARCH (not a profile: ProspectOS does not know which profile is theirs), opened by the person.
export function linkedinSearchUrl(p:ContactPerson,company:string):string{
 const keywords=clean(`${firstGiven(p)} ${properCase(p.last_name)} ${company}`);
 return `https://www.linkedin.com/search/results/people/?keywords=${encodeURIComponent(keywords)}`;
}

export type LetterInput={sheet:ContactSheet;person:ContactPerson|null;sender:string;body:string;locale:Locale;date:Date};
// The letter, as plain text (copied, or printed). The body is the draft WITHOUT its STOP line (a digital-message sentence);
// the written objection mention always closes the letter.
const STOP_LINES:readonly string[]=[...Object.values(OPT_OUT_LINE.fr),...Object.values(OPT_OUT_LINE.en)];
export const withoutStopLine=(body:string)=>body.split('\n').filter(l=>!STOP_LINES.includes(l.trim())).join('\n').replace(/\n{3,}/g,'\n\n').trim();
export function letterText(i:LetterInput):string{
 const sender=i.sender.split('\n').map(clean).filter(Boolean);
 const senderInline=sender.join(', ')||SENDER_PLACEHOLDER[i.locale];
 const attention=i.person?(i.locale==='en'?`For the attention of ${personName(i.person)}, ${clean(i.person.role)}`:`À l’attention de ${personName(i.person)}, ${clean(i.person.role)}`):null;
 const recipient=[i.sheet.name,attention,...(i.sheet.address?[i.sheet.address]:[])].filter((l):l is string=>!!l);
 const day=i.date.toLocaleDateString(i.locale==='en'?'en-GB':'fr-FR',{day:'numeric',month:'long',year:'numeric'});
 const body=withoutStopLine(i.body);
 return [sender.join('\n'),'',recipient.join('\n'),'',i.locale==='en'?day:`Le ${day}`,'',body,'',LETTER_MENTION[i.locale](senderInline)].join('\n').replace(/^\n+/,'');
}
// The letter can leave the page only once it names who to write to in order to object.
export const letterReady=(sender:string,body:string)=>sender.split('\n').some(l=>clean(l).length>=5)&&body.trim().length>0;

// The day of the prospect's latest official BODACC notice among its signals (event date, else publication), or null.
export function latestBodaccDate(rows:ReadonlyArray<{source_url?:string|null;event_date?:string|null;published_at?:string|null}>):string|null{
 let best:string|null=null;
 for(const r of rows){if(!isBodaccHref(r.source_url))continue;const d=(r.event_date??r.published_at??'').slice(0,10);if(/^\d{4}-\d{2}-\d{2}$/.test(d)&&(!best||d>best))best=d}
 return best;
}
