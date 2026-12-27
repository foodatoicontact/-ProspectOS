// The empty day of « Aujourd'hui » (owner request, 27 Dec. 2026): « Rien de nouveau aujourd'hui. Nous relisons les annonces chaque
// nuit. », with the date of the last reading.
//
//  GET /projects/:id/last-reading → {read_at, new_today}
//
//  read_at     when the official notices were last collected (public_event_runs, migration 045: written by the nightly run). A
//              date, nothing about a client or a company; read by the server, because members have no access to that journal.
//  new_today   whether something came in for THIS project since midnight, Paris time: a company confirmed by the verification, or a
//              signal still waiting for the client — read as the member (RLS).
// Either is null when it cannot be read: the screen then says nothing about it.
import type {SupabaseClient} from '@supabase/supabase-js';
import {z} from 'zod';
import {parisDay} from '../domain/paris-day.ts';

export type LastReading={read_at:string|null;new_today:boolean|null};
type Json=(data:unknown,status?:number)=>Response;
const TWO_DAYS=2*86_400_000;

export async function handleLastReading(request:Request,path:string[],db:SupabaseClient,json:Json,d:{admin:()=>SupabaseClient;now:()=>Date}):Promise<Response|null>{
 if(request.method!=='GET'||path.length!==3||path[0]!=='projects'||path[2]!=='last-reading')return null;
 const none=()=>json({error:'Projet introuvable.'},404);
 if(!z.string().uuid().safeParse(path[1]).success)return none();
 const p=await db.from('projects').select('id').eq('id',path[1]!).maybeSingle();
 if(p.error)return json({error:'Lecture impossible.'},400);if(!p.data)return none();
 const now=d.now(),today=parisDay(now);
 // The Paris day starts at most a few hours before the UTC one: two days are read, the day is decided in Paris time.
 const since=new Date(now.getTime()-TWO_DAYS).toISOString();
 const last=async(q:()=>PromiseLike<{data:unknown;error:unknown}>):Promise<boolean|null>=>{try{const r=await q();
  return r.error?null:!!r.data&&parisDay(new Date((r.data as {created_at:string}).created_at))===today}catch{return null}};
 const [run,confirmed,waiting]=await Promise.all([
  (async()=>{try{const r=await d.admin().from('public_event_runs').select('created_at').eq('source','bodacc').order('created_at',{ascending:false}).limit(1).maybeSingle();
   return r.error?null:(r.data as {created_at:string}|null)?.created_at??null}catch{return null}})(),
  last(()=>db.from('notice_reviews').select('created_at').eq('project_id',path[1]!).eq('action','CONFIRMED').gte('created_at',since).order('created_at',{ascending:false}).limit(1).maybeSingle()),
  last(()=>db.from('signals').select('created_at').eq('project_id',path[1]!).gte('created_at',since).order('created_at',{ascending:false}).limit(1).maybeSingle()),
 ]);
 const arrived=confirmed||waiting?true:confirmed===null||waiting===null?null:false;
 return json({read_at:run,new_today:arrived} satisfies LastReading);
}
