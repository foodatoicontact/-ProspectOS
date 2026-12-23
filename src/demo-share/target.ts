import {z} from 'zod';
import {tradeByKey,EVENT_KEYS,EVENT_LABEL,type EventKey} from '../onboarding/target-table.ts';
import {eventHasSource} from '../onboarding/event-sources.ts';
import {proposalSentence} from '../onboarding/proposal.ts';
import type {DemoCompany} from './view.ts';
import {CREATIONS_REGIONS} from '../domain/company-creations.ts';
// « Votre cible », read-only, on the public demo link (owner decision, 7 Dec. 2026, migration 077 read_demo_target).
// The visitor gets the identification sentence and the counts per event — never a company list, a SIREN or a name: the
// schema below has no place for one, and anything else the database might send is dropped (strict parse of known keys).
const Count=z.number().int().min(0).max(1_000_000);
export const DemoTargetSchema=z.object({
 trade_key:z.string().regex(/^[a-z0-9-]{1,40}$/),
 targets:z.array(z.string().regex(/^[a-z-]{1,30}$/)).min(1).max(30),
 events:z.array(z.enum(EVENT_KEYS)).min(1).max(6),
 zone:z.object({departments:z.array(z.string().regex(/^(\d{2,3}|2[AB])$/)).max(20),radius_km:z.number().int().min(0).max(100),centre_label:z.string().max(80).nullable()}),
 days:z.literal(30),
 total:Count,
 counts:z.partialRecord(z.enum(EVENT_KEYS),Count),
});
export type DemoTarget=z.infer<typeof DemoTargetSchema>;
export type DemoTargetView={sentence:string;days:number;total:number;shown?:boolean;tradeKey?:string;rows:{key:EventKey;label:string;count:number}[]};

// The data → what the page shows. null when the trade is unknown (a table changed since): the section is simply left out.
// Owner decision (20 Dec. 2026): a personal demo may carry a target sentence of its own, keyed by the demo project's exact
// name (no migration). It replaces only « Vous êtes … »; the rest of the sentence is built as for any project.
export const PROJECT_WHO:Readonly<Record<string,string>>=Object.freeze({
 'Démo, Outils internes et applis web, Normandie':'Vous développez des outils internes et des applications web pour les TPE et PME.',
 // Owner decision (20 Dec. 2026): the same demo for Pays de la Loire and Bretagne, same target sentence.
 'Démo, Outils internes et applis web, Pays de la Loire et Bretagne':'Vous développez des outils internes et des applications web pour les TPE et PME.',
 // Owner decision (20 Dec. 2026): La Deux Cinq demo (beverage trade, table v6).
 'Démo, Bières légères, Auvergne-Rhône-Alpes':'Vous vendez vos bières aux bars, restaurants et cavistes.',
 // Owner decision (22 Dec. 2026): Axians demo (network, telecom and IT-security integrator, table v7).
 'Démo, Réseau, télécoms et sécurité, Île-de-France':'Vous équipez les entreprises en réseau, téléphonie et sécurité informatique.'});
// Owner decision (20 Dec. 2026): the counts are those of the companies the page shows — creation, takeover, head-office
// transfer only (never a merger) — and the total is the number of companies shown.
const SHOWN_EVENTS=['CREATION','REPRISE','TRANSFERT'] as const;
// Owner decision (20 Dec. 2026): a demo that covers exactly one whole region names it with its number of departments
// (« en Auvergne-Rhône-Alpes, 12 départements »); a partial selection keeps the list of codes.
export function demoZoneText(departments:readonly string[]):string|null{
 const set=new Set(departments);
 const r=CREATIONS_REGIONS.find(x=>x.departments.length===set.size&&x.departments.every(d=>set.has(d.code)));
 return r?`${r.in}, ${r.departments.length} ${r.departments.length>1?'départements':'département'}`:null;
}
export function demoTargetView(raw:unknown,o:{projectName?:string|null;shown?:readonly Pick<DemoCompany,'event'>[]}={}):DemoTargetView|null{
 const p=DemoTargetSchema.safeParse(raw);if(!p.success)return null;
 const t=p.data;const trade=tradeByKey(t.trade_key);if(!trade)return null;
 const chosen=new Set(t.targets);const targets=trade.targets.filter(x=>chosen.has(x.key));
 if(!targets.length)return null;
 // Only the events whose source is connected are named and counted (src/onboarding/event-sources.ts), in the trade's order.
 let events=trade.events.map(e=>e.key).filter(k=>t.events.includes(k)&&eventHasSource(k));
 const shown=o.shown?Object.fromEntries(SHOWN_EVENTS.map(k=>[k,o.shown!.filter(c=>c.event===k).length])) as Record<typeof SHOWN_EVENTS[number],number>:null;
 // Owner decision (20 Dec. 2026): in the trade's own order (takeovers first for a beverage supplier), zero rows hidden.
 if(shown)events=trade.events.map(e=>e.key).filter((k):k is typeof SHOWN_EVENTS[number]=>(SHOWN_EVENTS as readonly string[]).includes(k)&&shown[k as typeof SHOWN_EVENTS[number]]>0);
 if(!events.length)return null;
 const who=o.projectName?PROJECT_WHO[o.projectName]:undefined;
 const zone={departments:t.zone.departments,radius_km:t.zone.radius_km,centre_label:t.zone.centre_label,communes:[],postal_codes:[]};
 const zoneText=shown?demoZoneText(t.zone.departments):null;
 const sentence=proposalSentence({trade,city:t.zone.centre_label,targets,zone,events,...(who?{who}:{}),...(shown?{eventsJoin:'ou' as const}:{}),...(zoneText?{zoneText}:{})});
 if(shown)return {sentence,days:t.days,total:o.shown!.length,shown:true,tradeKey:t.trade_key,
  rows:(events as (typeof SHOWN_EVENTS[number])[]).map(k=>({key:k,label:k==='REPRISE'?'Reprise de fonds de commerce':EVENT_LABEL[k],count:shown[k]}))};
 return {sentence,days:t.days,total:t.total,
  rows:events.map(k=>({key:k,label:EVENT_LABEL[k],count:t.counts[k]??0}))};
}
