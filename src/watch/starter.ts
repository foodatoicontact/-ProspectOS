// « En attendant, voici les entreprises à appeler dès aujourd'hui » (owner request, 28 Dec. 2026): between the payment and the
// first Monday list, « Votre veille » shows the first companies of the very query that will prepare it. Pure functions.
// Nothing is recorded: a company shown here can come back in Monday's list.
import {activityWord} from '../domain/activity-words.ts';
import {dayNumber,parisDay} from '../domain/paris-day.ts';
import {EVENT_LABEL,tradeByKey,defaultTargets,type EventKey} from '../onboarding/target-table.ts';
import {eventShown} from '../onboarding/event-sources.ts';
import {eventSince,reasonOf} from '../ui/v2/fresh.ts';
import {mapsSearchUrl} from '../contact/maps.ts';
import {FRANCE_DEPARTMENTS,regionDepartments,regionOfDepartment} from '../domain/billing-catalog.ts';
import {placeLabel} from '../autoverify/rules.ts';
export const STARTER_LIMIT=3,STARTER_DAYS=14;

export type StarterCompany={name:string;event:string;detail:string|null;why:string|null;note:string|null;notice:string;phone:string|null};
type Item={name:string;kind:string;event_on:string;source_url:string;naf:string|null;department:string|null;commune:string|null;why:string;note:string|null};
const KIND_KEY:Record<string,EventKey>={TRANSFERT_SIEGE:'TRANSFERT',VENTE_FONDS:'REPRISE',CREATION:'CREATION'};
const https=(u:string)=>/^https:\/\/[^\s"<>]+$/.test(u);
export const starterSince=(now:Date)=>{const d=new Date(`${parisDay(now)}T00:00:00Z`);d.setUTCDate(d.getUTCDate()-STARTER_DAYS);return d.toISOString().slice(0,10)};
// One company of each region paid for before a second one of the same region (owner request, 2 Jan. 2027).
const regionsInTurn=<T extends {department:string|null}>(items:readonly T[]):T[]=>{
 const seen=new Map<string,number>();
 return items.map(i=>{const r=i.department?regionOfDepartment(i.department)??'':'';const turn=seen.get(r)??0;seen.set(r,turn+1);return {i,turn}}).sort((a,b)=>a.turn-b.turn).map(x=>x.i);
};
// A company without a name, an event we have no words for or a notice without its address is not shown.
export function starterCompanies(items:(Item&{named:boolean})[],now:Date):StarterCompany[]{
 return regionsInTurn(items.filter(i=>i.named&&KIND_KEY[i.kind]&&https(i.source_url))).slice(0,STARTER_LIMIT).map(i=>{
  const days=Math.max(0,dayNumber(parisDay(now))-dayNumber(i.event_on.slice(0,10)));
  const place=placeLabel({commune:i.commune,department:i.department,postal_code:null} as Parameters<typeof placeLabel>[0]);
  return {name:i.name,event:eventSince(EVENT_LABEL[KIND_KEY[i.kind]!],days),detail:[activityWord(i.naf),place].filter(Boolean).join(', ')||null,
   why:reasonOf(i.why)||null,note:i.note,notice:i.source_url,phone:mapsSearchUrl(i.name,i.commune)};
 });
}

// « Aujourd'hui » for someone who has just paid for a watch: a project takes the trade and the whole zone paid for, instead of asking
// for them again. Owner request (2 Jan. 2027): two regions, five regions or the whole of France, never a region left aside.
export const WATCH_PROJECT='Ma veille';
export type TodayProfile={source:'QUESTIONS';client_siren:null;trade_key:string;targets:string[];
 departments:string[];communes:[];postal_codes:[];radius_km:0;centre_label:null;events:EventKey[]};
export function todayTarget(w:{scope:string;regions:readonly string[];trade_key:string}):TodayProfile|null{
 const trade=tradeByKey(w.trade_key);if(!trade)return null;
 const departments=w.scope==='FRANCE'?FRANCE_DEPARTMENTS():[...new Set(w.regions.flatMap(regionDepartments))];
 const targets=defaultTargets(trade).map(t=>t.key),events=trade.events.map(e=>e.key).filter(eventShown);
 if(!departments.length||!targets.length||!events.length)return null;
 return {source:'QUESTIONS',client_siren:null,trade_key:trade.key,targets,departments,communes:[],postal_codes:[],radius_km:0,centre_label:null,events};
}
// The project to open: one that already has this trade and every department paid for; else the watch's own project, whose zone
// follows the watch; else none yet (it is created). A project the person made with another zone is never changed.
export type KnownProject={id:string;name:string;profile?:{trade_key?:string|null;zone?:{departments?:readonly string[]|null}|null}|null};
export function projectForWatch(projects:readonly KnownProject[],t:TodayProfile):{open:string}|{save:string}|null{
 const covers=projects.find(p=>p.profile?.trade_key===t.trade_key&&t.departments.every(d=>p.profile!.zone?.departments?.includes(d)));
 if(covers)return {open:covers.id};
 const own=projects.find(p=>p.name===WATCH_PROJECT);return own?{save:own.id}:null;
}
