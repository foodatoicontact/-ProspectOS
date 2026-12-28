// A paid watch keeps the daily work open after the trial (owner decision, 28 Dec. 2026, migration 102): « Aujourd'hui », the
// records and the follow-up. The searches, the analyses, the monitoring, the AI and another target stay in Solo, Pro and Équipe.
// The database applies the same rule to direct writes (write_access_open / plan_access_open).
import type {SupabaseClient} from '@supabase/supabase-js';
import {requireActiveEntitlement} from './entitlement.ts';

export const WATCH_PLAN_ONLY='WATCH_PLAN_ONLY';
// A closed list: a new action asks for a plan until someone decides otherwise. None of these uses a unit of a plan,
// calls an AI or starts a search: they are what a person writes or decides on a record they already have.
export function dailyWork(method:string,path:readonly string[]):boolean{
 const [resource,id,action,sub]=path,m=method.toUpperCase();
 if(resource==='next-best-actions'||resource==='evidence'||resource==='channels'||resource==='outreach'||resource==='public-content')return true;
 if(resource==='signals')return m==='POST'&&['review','confirm-notice','revoke-notice'].includes(action??'');
 if(resource==='projects')return m==='POST'&&action==='next-best-actions'&&(sub==='compute'||sub==='ensure-fresh');
 if(resource==='prospects')return !!id&&(m==='PATCH'&&!action||m==='POST'&&['observations','signals','public-content'].includes(action??''));
 return false;
}
// true: opened by the watch alone, without a trial nor a plan. Refused like before for everyone else.
export async function requireBusinessAccess(db:SupabaseClient,userId:string,method:string,path:readonly string[]):Promise<boolean>{
 try{await requireActiveEntitlement(db,userId);return false}
 catch(e){
  if(!(e instanceof Error)||e.message!=='BETA_ACCESS_EXPIRED'&&e.message!=='ENTITLEMENT_REQUIRED')throw e;
  // Before migration 102, or not read: closed, as it was.
  const {data,error}=await db.rpc('watch_access_open');
  if(error||data!==true)throw e;
  if(!dailyWork(method,path))throw Error(WATCH_PLAN_ONLY);
  return true;
 }
}
