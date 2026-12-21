// « Pourquoi l'appeler » (owner decision, 20 Dec. 2026, trial PR): the first block of a record opened from Today — the
// official event, its date, its source and the trade's reason to call, BEFORE the score and the technical detail.
//
//  GET /prospects/:id/why-call   → {why:WhyCall|null, reason?:'excluded'|'not_verified'}
//
// Runs as the member (RLS: their own organisation's rows only). Nothing is written, nothing is read live.
// Guards (same as the cards):
//  - an excluded company (rule 068: opposed, sole trader, ceased, unknown status) gets NOTHING — no event, no reason;
//  - only an event the automatic verification CONFIRMED for this very notice (notice_reviews.registry.event) is said;
//    an unconfirmed notice gives no block (the event is never guessed from a label);
//  - no executive name: the block is built from the notice, the register's activity code and the trade table only —
//    WhyCall has no field that could carry a person.
import type {SupabaseClient} from '@supabase/supabase-js';
import {z} from 'zod';
import {EVENT_LABEL,EVENT_KEYS,type EventKey} from '../onboarding/target-table.ts';
import {readLeadFacts} from '../transfer-origin/facts.ts';
import {leadLines,dateFr} from '../transfer-origin/lead.ts';
import {noticeIdOf,type Move} from '../transfer-origin/format.ts';

type Json=(data:unknown,status?:number)=>Response;
const uuid=z.string().uuid();

// Exactly what the screen shows — no other field.
export type WhyCall={event:string;date:string|null;source_url:string;why_now:string|null;activity:string|null;move:string|null;verified:string|null};
type Sig={id:string;source_url:string|null;event_date:string|null;published_at:string|null};
type Rev={signal_id:string;action:string;seq:number;registry:{event?:string|null}|null};

const isEvent=(x:unknown):x is EventKey=>typeof x==='string'&&(EVENT_KEYS as readonly string[]).includes(x);
const httpsUrl=(u:string|null)=>{try{const x=new URL(u??'');return x.protocol==='https:'?x.href:null}catch{return null}};

// Pure: the most recent official notice whose LATEST review is a confirmation naming a trade event.
export function confirmedNotice(signals:readonly Sig[],reviews:readonly Rev[]):{signal:Sig;event:EventKey}|null{
 const latest=new Map<string,Rev>();
 for(const r of reviews){const p=latest.get(r.signal_id);if(!p||r.seq>p.seq)latest.set(r.signal_id,r)}
 const at=(s:Sig)=>s.event_date??s.published_at??'';
 for(const s of [...signals].sort((a,b)=>at(b).localeCompare(at(a)))){
  const r=latest.get(s.id);const ev=r?.registry?.event;
  if(r?.action==='CONFIRMED'&&isEvent(ev)&&httpsUrl(s.source_url)&&noticeIdOf(s.source_url))return {signal:s,event:ev};
 }
 return null;
}

export async function handleWhyCall(request:Request,path:string[],db:SupabaseClient,json:Json):Promise<Response|null>{
 if(request.method!=='GET'||path.length!==3||path[0]!=='prospects'||path[2]!=='why-call')return null;
 if(!uuid.safeParse(path[1]).success)return json({error:'Fiche introuvable.'},404);
 const id=path[1]!;
 const p=await db.from('prospects').select('id,project_id,registry_exclusion').eq('id',id).maybeSingle();
 if(p.error)return json({error:'Lecture impossible.'},400);
 if(!p.data)return json({error:'Fiche introuvable.'},404);
 const pr=p.data as {id:string;project_id:string;registry_exclusion:string|null};
 if(pr.registry_exclusion)return json({why:null,reason:'excluded'});
 const s=await db.from('signals').select('id,source_url,event_date,published_at').eq('prospect_id',id).eq('provider','bodacc').limit(50);
 if(s.error)return json({error:'Lecture impossible.'},400);
 const sigs=(s.data??[]) as Sig[];
 if(!sigs.length)return json({why:null,reason:'not_verified'});
 const r=await db.from('notice_reviews').select('signal_id,action,seq,registry').in('signal_id',sigs.map(x=>x.id));
 if(r.error)return json({error:'Lecture impossible.'},400);
 const found=confirmedNotice(sigs,(r.data??[]) as Rev[]);
 if(!found)return json({why:null,reason:'not_verified'});
 const notice=noticeIdOf(found.signal.source_url)!;
 const facts=(await readLeadFacts(db,[{key:'x',prospect_id:id,project_id:pr.project_id,notice_id:notice}])).x;
 let move:Move|null=null;
 if(found.event==='TRANSFERT'){
  try{const t=await db.rpc('transfer_origins',{p_notice_ids:[notice]});if(!t.error&&t.data&&typeof t.data==='object')move=(t.data as Record<string,Move>)[notice]??null}catch{/* no move line */}
 }
 const l=leadLines({name:'',eventLabel:EVENT_LABEL[found.event],naf:facts?.naf??null,move,ageDays:null,tradeKey:facts?.trade_key??null,
  eventKey:found.event,verifiedAt:facts?.verified_at??null});
 const why:WhyCall={event:l.event,date:dateFr(found.signal.event_date??found.signal.published_at),source_url:httpsUrl(found.signal.source_url)!,
  why_now:l.whyNow,activity:l.activity,move:l.move,verified:l.verified};
 return json({why});
}
