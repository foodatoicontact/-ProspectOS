// « Pourquoi l'appeler » (owner decision, 20 Dec. 2026, trial PR): the first block of a record opened from Today — the
// official event, its date, its source and the trade's reason to call, BEFORE the score and the technical detail.
//
//  GET /prospects/:id/why-call   → {why:WhyCall|null, reason?:'excluded'|'not_verified'}
//  GET /projects/:id/why-calls   → {events:{[prospect_id]:ListEvent}} — the same two lines on the cards of the Prospects list
//
// Runs as the member (RLS: their own organisation's rows only). Nothing is written, nothing is read live.
// Guards (same as the cards):
//  - an excluded company (rule 068: opposed, sole trader, ceased, unknown status) gets NOTHING — no event, no reason;
//  - only an event the automatic verification CONFIRMED for this very notice (notice_reviews.registry.event) is said;
//    an unconfirmed notice gives no block (the event is never guessed from a label);
//  - a move to a probable domiciliation or inside a group is not « new premises » (owner decision, 12 Dec. 2026, migration
//    086): the same sentence as Today takes the place of the reason to call;
//  - no executive name: the block is built from the notice, the register's activity code and the trade table only —
//    WhyCall has no field that could carry a person.
import type {SupabaseClient} from '@supabase/supabase-js';
import {z} from 'zod';
import {EVENT_LABEL,EVENT_KEYS,type EventKey} from '../onboarding/target-table.ts';
import {ageInParisDays} from '../domain/paris-day.ts';
import {readLeadFacts} from '../transfer-origin/facts.ts';
import {leadLines,dateFr} from '../transfer-origin/lead.ts';
import {noticeIdOf,type Move} from '../transfer-origin/format.ts';
import {readAllPages} from '../server/paged.ts';
import {readAddressFlags} from '../nba/api.ts';

type Json=(data:unknown,status?:number)=>Response;
const uuid=z.string().uuid();

// Exactly what the screen shows — no other field.
// days: the age of the notice on the day the record is opened (Paris), beside its exact date.
export type WhyCall={event:string;date:string|null;days:number|null;source_url:string;why_now:string|null;activity:string|null;move:string|null;verified:string|null};
type Sig={id:string;provider?:string|null;source_url:string|null;event_date:string|null;published_at:string|null};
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

export async function handleWhyCall(request:Request,path:string[],db:SupabaseClient,json:Json,now:Date=new Date()):Promise<Response|null>{
 if(request.method!=='GET'||path.length!==3||path[0]!=='prospects'||path[2]!=='why-call')return null;
 if(!uuid.safeParse(path[1]).success)return json({error:'Fiche introuvable.'},404);
 const id=path[1]!;
 const p=await db.from('prospects').select('id,project_id,registry_exclusion').eq('id',id).maybeSingle();
 if(p.error)return json({error:'Lecture impossible.'},400);
 if(!p.data)return json({error:'Fiche introuvable.'},404);
 const pr=p.data as {id:string;project_id:string;registry_exclusion:string|null};
 if(pr.registry_exclusion)return json({why:null,reason:'excluded'});
 const s=await db.from('signals').select('id,provider,source_url,event_date,published_at').eq('prospect_id',id).eq('provider','bodacc').limit(50);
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
 const flag=found.event==='TRANSFERT'?(await readAddressFlags(db,[found.signal]))?.[found.signal.id]??null:null;
 const l=leadLines({name:'',eventLabel:EVENT_LABEL[found.event],naf:facts?.naf??null,move,ageDays:null,tradeKey:facts?.trade_key??null,
  eventKey:found.event,verifiedAt:facts?.verified_at??null,addressFlag:flag});
 const on=found.signal.event_date??found.signal.published_at;
 const why:WhyCall={event:l.event,date:dateFr(on),days:ageInParisDays(on,now),source_url:httpsUrl(found.signal.source_url)!,
  why_now:l.whyNow,activity:l.activity,move:l.move,verified:l.verified};
 return json({why});
}

// The Prospects list (owner decision, 22-23 Dec. 2026: « en 5 secondes, l'utilisateur sait qui appeler, pourquoi »): the
// confirmed event of each company and the reason to call, in one reading of the project. Same guards as the record: only
// an event the verification confirmed, nothing for an excluded company, no field that could carry a person.
// days: the age of the notice on the day the list is opened (Paris), as on the record.
export type ListEvent={event:string;date:string|null;days:number|null;move:string|null;why_now:string|null};
const some=<T,>(a:T[],n:number)=>Array.from({length:Math.ceil(a.length/n)},(_,i)=>a.slice(i*n,(i+1)*n));
export async function handleWhyCalls(request:Request,path:string[],db:SupabaseClient,json:Json,now:Date=new Date()):Promise<Response|null>{
 if(request.method!=='GET'||path.length!==3||path[0]!=='projects'||path[2]!=='why-calls')return null;
 if(!uuid.safeParse(path[1]).success)return json({error:'Projet introuvable.'},404);
 const id=path[1]!;
 type Row=Sig&{prospect_id:string};
 let sigs:Row[],excluded:Set<string>;const reviews:Rev[]=[];
 try{
  excluded=new Set((await readAllPages<{id:string}>((from,to)=>db.from('prospects').select('id').eq('project_id',id).not('registry_exclusion','is',null).order('id').range(from,to))).rows.map(p=>p.id));
  sigs=(await readAllPages<Row>((from,to)=>db.from('signals').select('id,prospect_id,provider,source_url,event_date,published_at').eq('project_id',id).eq('provider','bodacc').order('id').range(from,to))).rows.filter(s=>!excluded.has(s.prospect_id));
  for(const c of some(sigs,100)){
   const r=await db.from('notice_reviews').select('signal_id,action,seq,registry').in('signal_id',c.map(s=>s.id));
   if(r.error)throw Error('DATABASE_REQUEST_FAILED');reviews.push(...(r.data??[]) as Rev[]);
  }
 }catch{return json({error:'Lecture impossible.'},400)}
 const mine=new Map<string,Row[]>();for(const s of sigs)mine.set(s.prospect_id,[...(mine.get(s.prospect_id)??[]),s]);
 const rev=new Map<string,Rev[]>();for(const r of reviews)rev.set(r.signal_id,[...(rev.get(r.signal_id)??[]),r]);
 const found=[...mine].flatMap(([prospect_id,list])=>{const f=confirmedNotice(list,list.flatMap(s=>rev.get(s.id)??[]));return f?[{prospect_id,...f,notice:noticeIdOf(f.signal.source_url)!}]:[]});
 const w=found.length?await db.from('watch_profiles').select('trade_key').eq('project_id',id).limit(1):null;
 const tradeKey=(w?.data as {trade_key:string}[]|null|undefined)?.[0]?.trade_key??null;
 const moves:Record<string,Move>={};
 for(const c of some(found.filter(f=>f.event==='TRANSFERT').map(f=>f.notice),200))
  try{const t=await db.rpc('transfer_origins',{p_notice_ids:c});if(!t.error&&t.data&&typeof t.data==='object')Object.assign(moves,t.data)}catch{/* no move line */}
 const flags=await readAddressFlags(db,found.filter(f=>f.event==='TRANSFERT').map(f=>f.signal))??{};
 const events:Record<string,ListEvent>={};
 for(const f of found){
  const l=leadLines({name:'',eventLabel:EVENT_LABEL[f.event],naf:null,move:f.event==='TRANSFERT'?moves[f.notice]??null:null,ageDays:null,tradeKey,eventKey:f.event,verifiedAt:null,addressFlag:flags[f.signal.id]??null});
  const on=f.signal.event_date??f.signal.published_at;
  events[f.prospect_id]={event:l.event,date:dateFr(on),days:ageInParisDays(on,now),move:l.move,why_now:l.whyNow};
 }
 return json({events});
}
