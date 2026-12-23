// Owner decision (23 Dec. 2026) — ONE definition of an age in days, everywhere one is shown (Today, the fiche, « À faire »,
// the demo link, the morning recap): the number of calendar days, in Paris, between the day of the notice and the day the page
// is opened. A notice published on the 3rd is « il y a 1 jour » on the 4th from midnight, Paris time, whatever the hour.
const DAY=86_400_000;
const PARIS=new Intl.DateTimeFormat('en-CA',{timeZone:'Europe/Paris',year:'numeric',month:'2-digit',day:'2-digit'});
// The Paris calendar day of an instant, YYYY-MM-DD.
export const parisDay=(at:Date)=>PARIS.format(at);
export const dayNumber=(day:string)=>Math.round(Date.parse(`${day}T00:00:00Z`)/DAY);
// The day a stored date stands for. A date alone is that day; the BODACC's « published_at » is that day at midnight UTC,
// the same day in Paris.
export function dayOf(iso:string):string|null{
 if(/^\d{4}-\d{2}-\d{2}$/.test(iso))return Number.isNaN(Date.parse(iso))?null:iso;
 const d=new Date(iso);return Number.isNaN(d.getTime())?null:parisDay(d);
}
// Never negative: a notice dated tomorrow is « aujourd’hui ». null when the date cannot be read.
export function ageInParisDays(iso:string|null|undefined,now:Date):number|null{
 const day=iso?dayOf(iso):null;
 return day===null?null:Math.max(0,dayNumber(parisDay(now))-dayNumber(day));
}
