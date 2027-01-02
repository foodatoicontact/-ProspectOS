// GET /projects/:id/trial-banner — the « Aujourd'hui » banner of the watch's trial (migration 093). Runs as the member
// (public.trial_fill_status checks membership). Nothing for an account that is not on trial.
import {z} from 'zod';
import type {SupabaseClient} from '@supabase/supabase-js';
import {enrichDepartments} from '../collect/config.ts';
import {trialBanner,type TrialStatus} from './model.ts';
type Json=(data:unknown,status?:number)=>Response;
const uuid=z.string().uuid();
export async function handleTrial(request:Request,path:string[],db:SupabaseClient,json:Json,env:Record<string,string|undefined>=process.env,now=Date.now(),online:()=>boolean=()=>false):Promise<Response|null>{
 const [a,b,c]=path;
 if(a!=='projects'||c!=='trial-banner'||request.method!=='GET')return null;
 if(!uuid.safeParse(b).success)return json({error:'Identifiant invalide'},400);
 const {data,error}=await db.rpc('trial_fill_status',{p_project:b});
 if(error){if(/Project access required/.test(error.message))return json({error:'Projet introuvable.',code:'NOT_FOUND'},404);throw Error('DATABASE_REQUEST_FAILED')}
 // RLS: the watch of the member's own organization. Not read: the banner stays the one of a trial without a watch.
 const w=await db.from('watch_subscriptions').select('id').in('status',['ACTIVE','PAST_DUE']).limit(1);
 return json({banner:trialBanner(data as TrialStatus,enrichDepartments(env),now,{online:online(),subscribed:!w.error&&!!w.data?.length})});
}
