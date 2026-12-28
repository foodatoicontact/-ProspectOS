// Owner decision (23 Dec. 2026): the age said on a recommendation is the age on the day the page is OPENED, Paris time.
//
// Why: a stored recommendation keeps the age it had when it was first computed (signal_age_days, and the same age inside its
// sentences). « Recalculer » does not refresh it: save_nba_actions keeps the stored row when the new one has the same
// fingerprint (version:action:signal). The Seine-et-Marne demo still said « il y a 9 jours » eleven days later.
//
// Here: read the stored rows, say the age of the day, leave out what is past its limit. Nothing is written, no score and no
// action changes. The engine counts ages in UTC days (engine.ts dateOf), so the days elapsed since the computation, from its
// UTC day to today's Paris day, are the same for every date it wrote.
import {dayNumber,parisDay} from '../domain/paris-day.ts';
import {noticeIdOf} from '../transfer-origin/format.ts';
import {TRADE_EVENT_V14} from './engine.ts';
import {asCreation} from './creation-rows.ts';

const DAY=86_400_000;
type Statement={kind:string;text:string;refs:{kind:string;id?:string;source_url:string|null}[]};
// The expiry as saved: the end of the recommendation's last day, in UTC days like the ages. The engine's own value is the hour
// of the computation on that day, so on the last day itself it equals computed_at: the table refuses that row
// (expires_at > computed_at) and, with it, the whole list. Real case, 26 Dec. 2026: a trial with 16 companies found was empty.
export const expiryToSave=(expiresAt:string)=>new Date((Math.floor(Date.parse(expiresAt)/DAY)+1)*DAY).toISOString();
export type AgedRow={state?:string;computed_at?:string|null;expires_at?:string|null;signal_age_days:number|null;explanation?:Record<string,Statement[]>|null};

export function daysSinceComputed(computedAt:string|null|undefined,now:Date):number{
 const t=Date.parse(computedAt??'');
 return Number.isFinite(t)?Math.max(0,dayNumber(parisDay(now))-dayNumber(new Date(t).toISOString().slice(0,10))):0;
}
const say=(d:number)=>d<=0?'aujourd’hui':d===1?'il y a 1 jour':`il y a ${d} jours`;
const AGE=/aujourd’hui|il y a (\d{1,4}) jours?(?![\p{L}])/gu;
const shift=(s:string,days:number)=>s.replace(AGE,(_,n?:string)=>say((n?Number(n):0)+days));
// The engine quotes the source between « » and writes the age outside: a quotation is never touched.
export function sentenceToday(text:string,days:number):string{
 if(days<=0)return text;
 const from=text.indexOf('«'),to=text.lastIndexOf('»');
 return from<0||to<from?shift(text,days):`${shift(text.slice(0,from),days)}${text.slice(from,to+1)}${shift(text.slice(to+1),days)}`;
}
// The official notice (BODACC) the recommendation rests on, if any.
const onNotice=(r:AgedRow)=>(r.explanation?.why_now??[]).some(s=>(s.refs??[]).some(x=>x.kind==='signal'&&!!noticeIdOf(x.source_url)));
// The oldest age the recommendation may be shown at. A project with a watch profile (tradeLimit) shows an official notice for
// 30 days at most, a company creation included: the engine gives transfers and takeovers that limit, creations kept a
// general one of 180 days. Otherwise the limit the engine stored: expires_at = computed_at + (limit - age) days.
// What is saved is the end of that last day (expiryToSave): less than a day more, so no day is added.
export function ageLimit(r:AgedRow,tradeLimit:boolean):number|null{
 if(r.signal_age_days===null)return null;
 const c=Date.parse(r.computed_at??''),e=Date.parse(r.expires_at??'');
 const stored=Number.isFinite(c)&&Number.isFinite(e)?r.signal_age_days+Math.floor((e-c)/DAY):null;
 const trade=tradeLimit&&onNotice(r)?TRADE_EVENT_V14.decay.maxAgeDays:null;
 return stored===null?trade:trade===null?stored:Math.min(stored,trade);
}
export function rowToday<T extends AgedRow>(stored:T,now:Date):T{
 const r=asCreation(stored);// its name too is the one of the day: « Création » for a creation notice
 const days=daysSinceComputed(r.computed_at,now);
 if(!days)return r;
 const explanation=r.explanation&&Object.fromEntries(Object.entries(r.explanation).map(([k,list])=>[k,Array.isArray(list)?list.map(s=>typeof s?.text==='string'?{...s,text:sentenceToday(s.text,days)}:s):list]));
 return {...r,signal_age_days:r.signal_age_days===null?null:r.signal_age_days+days,...(explanation?{explanation}:{})};
}
// The rows as of today. Only an open recommendation leaves the list with age: a closed one is history.
const OPEN=new Set(['PENDING','SNOOZED',undefined]);
export function rowsToday<T extends AgedRow>(rows:readonly T[],now:Date,tradeLimit:(r:T)=>boolean):T[]{
 return rows.flatMap(r=>{
  const today=rowToday(r,now),limit=OPEN.has(r.state)?ageLimit(r,tradeLimit(r)):null;
  return limit!==null&&today.signal_age_days!==null&&today.signal_age_days>limit?[]:[today];
 });
}
