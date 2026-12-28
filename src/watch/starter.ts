// « En attendant, voici les entreprises à appeler dès aujourd'hui » (owner request, 28 Dec. 2026): between the payment and the
// first Monday list, « Votre veille » shows the first companies of the very query that will prepare it. Pure functions.
// Nothing is recorded: a company shown here can come back in Monday's list.
import {activityWord} from '../domain/activity-words.ts';
import {dayNumber,parisDay} from '../domain/paris-day.ts';
import {EVENT_LABEL,tradeByKey,defaultTargets,type EventKey} from '../onboarding/target-table.ts';
import {eventShown} from '../onboarding/event-sources.ts';
import {eventSince,reasonOf} from '../ui/v2/fresh.ts';
import {mapsSearchUrl} from '../contact/maps.ts';
import {regionDepartments,regionName} from '../domain/billing-catalog.ts';
import {placeLabel} from '../autoverify/rules.ts';
export const STARTER_LIMIT=3,STARTER_DAYS=14;

export type StarterCompany={name:string;event:string;detail:string|null;why:string|null;note:string|null;notice:string;phone:string|null};
type Item={name:string;kind:string;event_on:string;source_url:string;naf:string|null;department:string|null;commune:string|null;why:string;note:string|null};
const KIND_KEY:Record<string,EventKey>={TRANSFERT_SIEGE:'TRANSFERT',VENTE_FONDS:'REPRISE',CREATION:'CREATION'};
const https=(u:string)=>/^https:\/\/[^\s"<>]+$/.test(u);
export const starterSince=(now:Date)=>{const d=new Date(`${parisDay(now)}T00:00:00Z`);d.setUTCDate(d.getUTCDate()-STARTER_DAYS);return d.toISOString().slice(0,10)};
// A company without a name, an event we have no words for or a notice without its address is not shown.
export function starterCompanies(items:(Item&{named:boolean})[],now:Date):StarterCompany[]{
 return items.filter(i=>i.named&&KIND_KEY[i.kind]&&https(i.source_url)).slice(0,STARTER_LIMIT).map(i=>{
  const days=Math.max(0,dayNumber(parisDay(now))-dayNumber(i.event_on.slice(0,10)));
  const place=placeLabel({commune:i.commune,department:i.department,postal_code:null} as Parameters<typeof placeLabel>[0]);
  return {name:i.name,event:eventSince(EVENT_LABEL[KIND_KEY[i.kind]!],days),detail:[activityWord(i.naf),place].filter(Boolean).join(', ')||null,
   why:reasonOf(i.why)||null,note:i.note,notice:i.source_url,phone:mapsSearchUrl(i.name,i.commune)};
 });
}

// « Aujourd'hui » for someone whose only purchase is the watch: the first project takes the trade and the zone just paid for,
// instead of asking for them again. The screen takes 20 departments at most (src/onboarding/api.ts): whole regions, as many as fit.
export const TODAY_DEPARTMENTS=20;
export function todayTarget(w:{scope:string;regions:readonly string[];trade_key:string}):{profile:{source:'QUESTIONS';client_siren:null;trade_key:string;targets:string[];
 departments:string[];communes:[];postal_codes:[];radius_km:0;centre_label:null;events:EventKey[]};regions:string[];all:boolean}|null{
 const trade=tradeByKey(w.trade_key);if(!trade||w.scope==='FRANCE')return null;
 const departments:string[]=[],regions:string[]=[];
 for(const r of w.regions){const d=regionDepartments(r);if(d.length&&departments.length+d.length<=TODAY_DEPARTMENTS){departments.push(...d);regions.push(regionName(r)??r)}}
 const targets=defaultTargets(trade).map(t=>t.key),events=trade.events.map(e=>e.key).filter(eventShown);
 if(!departments.length||!targets.length||!events.length)return null;
 return {profile:{source:'QUESTIONS',client_siren:null,trade_key:trade.key,targets,departments,communes:[],postal_codes:[],radius_km:0,centre_label:null,events},regions,all:regions.length===w.regions.length};
}
