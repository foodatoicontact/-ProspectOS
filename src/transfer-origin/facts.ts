// B (owner decision, 12 Dec. 2026): what the five elements of a lead need, read from the database as it is — no new
// source, no write. The Today card reads as the member (RLS: their own organisation's rows only); the morning recap reads
// with the server client, for the signals morning_digest_signals already chose for that member. A failed read leaves the
// card and the email as they were (an element missing is omitted, never guessed).
import {activityCodeOf} from './lead.ts';
import {noticeIdOf} from './format.ts';
import {zoneProofPlace} from '../autoverify/rules.ts';

// place (12 Dec. 2026, audit of the panel): the address the notice's own zone proof quotes (« Paris 1er »), or null.
// event (Owner decision, 20 Dec. 2026, trial PR): the trade-table event the automatic verification CONFIRMED for this very
// notice (notice_reviews.registry.event, written by auto_verify_official_notice) — a repreneur's « REPRISE », a « CREATION »…
// Absent or revoked: null, and a non-move card keeps its generic text (an event is never guessed from a label).
export type LeadFact={naf:string|null;trade_key:string|null;verified_at:string|null;place?:string|null;event?:string|null};
export type LeadReview={prospect_id:string;signal_id?:string|null;action:string;seq:number;notice:{source_url?:string|null}|null;registry:{event?:string|null}|null};
type Q={data:unknown;error:unknown};
// The smallest client surface used here (Supabase's query builder).
type Db={from:(t:string)=>any};
const CHUNK=100;
const chunks=<T,>(a:T[])=>Array.from({length:Math.ceil(a.length/CHUNK)},(_,i)=>a.slice(i*CHUNK,(i+1)*CHUNK));

// items: one per lead — the prospect, its project and the official notice of its event.
export async function readLeadFacts(db:Db,items:{key:string;prospect_id:string;project_id:string;notice_id:string|null}[]):Promise<Record<string,LeadFact>>{
 const out:Record<string,LeadFact>={};
 if(!items.length)return out;
 try{
  const prospects=[...new Set(items.map(i=>i.prospect_id))],projects=[...new Set(items.map(i=>i.project_id))];
  const ev:{prospect_id:string;excerpt:string|null;source_url:string|null;created_at:string}[]=[];
  for(const c of chunks(prospects)){
   const r=await db.from('evidence').select('prospect_id,excerpt,source_url,created_at').in('prospect_id',c)
    .eq('status','VERIFIED').eq('verification_method','AUTO_OFFICIAL') as Q;
   if(r.error)return out;ev.push(...((r.data??[]) as typeof ev));
  }
  const wp=await db.from('watch_profiles').select('project_id,trade_key').in('project_id',projects) as Q;
  const trade=new Map(((wp.error?[]:wp.data??[]) as {project_id:string;trade_key:string}[]).map(w=>[w.project_id,w.trade_key]));
  const reviews:LeadReview[]=[];
  for(const c of chunks(prospects)){
   const r=await db.from('notice_reviews').select('prospect_id,signal_id,action,seq,notice,registry').in('prospect_id',c) as Q;
   if(r.error)break;reviews.push(...((r.data??[]) as LeadReview[]));
  }
  return leadFactsFrom(items,ev,trade,reviews);
 }catch{/* card and email unchanged */}
 return out;
}
export type LeadEvidence={prospect_id:string;excerpt:string|null;source_url:string|null;created_at:string};
// The same facts from rows already read (the app above; the public demo link 087 reads them in one server call).
export function leadFactsFrom(items:{key:string;prospect_id:string;project_id:string;notice_id:string|null}[],ev:LeadEvidence[],trade:Map<string,string>,reviews:readonly LeadReview[]=[]):Record<string,LeadFact>{
 const out:Record<string,LeadFact>={};
 for(const i of items){
  const mine=ev.filter(e=>e.prospect_id===i.prospect_id);
  const naf=mine.map(e=>activityCodeOf(e.excerpt)).find((x):x is string=>!!x)??null;
  // The automatic verification of THIS event: the proof quoting its own notice; the earliest one is when it was verified.
  const own=i.notice_id?mine.filter(e=>noticeIdOf(e.source_url)===i.notice_id):[];
  const verified=own.map(e=>e.created_at).sort()[0]??null;
  const place=own.map(e=>zoneProofPlace(e.excerpt)).find((x):x is string=>!!x)??null;
  // The LATEST review of this notice decides: confirmed → its event; revoked (or none) → no event. A revocation (075, 080) is
  // written WITHOUT the notice, only its signal: every review of a signal that carries this notice counts.
  const of=reviews.filter(r=>r.prospect_id===i.prospect_id),about=(r:LeadReview)=>noticeIdOf(r.notice?.source_url)===i.notice_id;
  const signals=new Set(i.notice_id?of.filter(about).map(r=>r.signal_id).filter((x):x is string=>!!x):[]);
  const last=i.notice_id?of.filter(r=>about(r)||signals.has(r.signal_id??'')).sort((a,b)=>b.seq-a.seq)[0]:undefined;
  const event=last?.action==='CONFIRMED'&&typeof last.registry?.event==='string'?last.registry.event:null;
  out[i.key]={naf,trade_key:trade.get(i.project_id)??null,verified_at:verified,place,...(event?{event}:{})};
 }
 return out;
}

// The morning recap: the signals morning_digest_signals chose for one member → their prospect and project (server read).
export async function readDigestLeadFacts(db:Db,items:{signal_id:string;notice_id:string}[]):Promise<Record<string,LeadFact>>{
 if(!items.length)return {};
 try{
  const r=await db.from('signals').select('id,prospect_id,project_id').in('id',items.map(i=>i.signal_id)) as Q;
  if(r.error)return {};
  const by=new Map(((r.data??[]) as {id:string;prospect_id:string;project_id:string}[]).map(x=>[x.id,x]));
  return await readLeadFacts(db,items.flatMap(i=>{const s=by.get(i.signal_id);return s?[{key:i.signal_id,prospect_id:s.prospect_id,project_id:s.project_id,notice_id:i.notice_id}]:[]}));
 }catch{return {}}
}
