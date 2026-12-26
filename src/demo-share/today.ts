import {z} from 'zod';
import {todayV2,eventSourceUrl,ageText,type V2Card} from '../ui/v2/today/model.ts';
import type {TodayRow} from '../nba/today.ts';
import {attachTransfers,attachLeadFacts,leadItemsOf} from '../nba/api.ts';
import {leadFactsFrom,type LeadReview} from '../transfer-origin/facts.ts';
import type {Move} from '../transfer-origin/format.ts';
import {rowsToday,type AgedRow} from '../nba/current-age.ts';
import {presentFeed,type PresentedTender} from '../tenders/watch-api.ts';
// The demo link « Aujourd'hui » (migration 087, owner decisions of 13 Dec. 2026): what read_demo_today returns, turned into
// the SAME cards as the Today screen — the same model (todayV2), the same formatter of the lead (leadLines: « A transféré
// son siège de X à Y », the activity, the « pourquoi maintenant », the date of the automatic verification) and the same
// presentation of the public tenders (presentFeed). Nothing is recomputed and nothing is written: the rows are those the
// project's Today shows; their age is the one of the day the link is opened (owner decision, 23 Dec. 2026).
const Row=z.object({id:z.string(),project_id:z.string(),prospect_id:z.string()}).passthrough();
// Migration 098 (owner decision, 22 Dec. 2026): the event the verification CONFIRMED for a shown company and its notice's
// address — what lets a creation or a repreneur's purchase say its event and why to call, as a move already does. Absent (before
// the migration) or unreadable: the card keeps its sentence, the page is never refused for it.
const Confirmation=z.object({prospect_id:z.string(),event:z.string(),source_url:z.string()});
const Evidence=z.object({prospect_id:z.string(),excerpt:z.string().nullable(),source_url:z.string().nullable(),created_at:z.string()});
export const DemoTodaySchema=z.object({
 project:z.object({name:z.string()}),expires_at:z.string(),trade_key:z.string().nullable().optional(),
 rows:z.array(Row).max(500).default([]),evidence:z.array(Evidence).default([]),
 transfers:z.record(z.string(),z.unknown()).default({}),tenders:z.unknown().optional(),
 confirmations:z.array(Confirmation).catch([]).default([]),
});
export type DemoToday=z.infer<typeof DemoTodaySchema>;
export type DemoTodayCard={section:'contact'|'confirm'|'watch';name:string;lead:V2Card['lead'];age:string|null;explanation:string;url:string|null};
export type DemoTodayView={projectName:string;expiresAt:string;tradeKey?:string|null;contact:DemoTodayCard[];confirm:DemoTodayCard[];watch:DemoTodayCard[];identify:number;
 tenders:{notices:PresentedTender[];neighbours:PresentedTender[]}|null};

const isMove=(m:unknown):m is Move=>!!m&&typeof m==='object'&&['FOUND','NOT_FOUND'].includes(String((m as {status?:unknown}).status));
export function demoTodayView(raw:unknown,now:Date=new Date()):DemoTodayView|null{
 const p=DemoTodaySchema.safeParse(raw);if(!p.success)return null;
 const d=p.data;
 const moves=Object.fromEntries(Object.entries(d.transfers).filter(([,m])=>isMove(m))) as Record<string,Move>;
 const trade=new Map(d.trade_key?d.rows.map(r=>[r.project_id,d.trade_key!] as const):[]);
 let rows=attachTransfers(rowsToday(d.rows as unknown as AgedRow[],now,()=>!!d.trade_key) as unknown as (TodayRow&{project_id:string})[],moves);
 const reviews:LeadReview[]=d.confirmations.map(c=>({prospect_id:c.prospect_id,action:'CONFIRMED',seq:0,notice:{source_url:c.source_url},registry:{event:c.event}}));
 rows=attachLeadFacts(rows,leadFactsFrom(leadItemsOf(rows),d.evidence,trade,reviews));
 const m=todayV2(rows as TodayRow[],'fr');
 const byId=new Map(rows.map(r=>[r.id,r]));
 const card=(section:DemoTodayCard['section'])=>(c:V2Card):DemoTodayCard=>{const r=byId.get(c.id);
  return {section,name:c.name,lead:c.lead,age:ageText(r?.signal_age_days??null,'fr'),explanation:c.explanation,url:r?eventSourceUrl(r as TodayRow):null}};
 // The sections the screen shows (owner decision, 13 Dec. 2026): « à contacter », « à confirmer », « en veille ».
 const t=d.tenders===undefined||d.tenders===null?null:presentFeed(d.tenders as Parameters<typeof presentFeed>[0]);
 return {projectName:d.project.name,expiresAt:d.expires_at,tradeKey:d.trade_key??null,
  contact:m.cards.filter(c=>c.section==='contact').map(card('contact')),
  confirm:m.cards.filter(c=>c.section==='verify').map(card('confirm')),
  watch:m.watched.map(card('watch')),identify:m.identify.length,
  tenders:t&&t.supported&&!t.needs_corps?{notices:t.notices,neighbours:t.neighbours}:null};
}
