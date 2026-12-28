// The counts of the department pages, server side (src/analytics/public-events.ts). No migration: each count is one line of the existing
// append-only journal public.events, kept under the administrator's own organization (the journal wants one; the visitor has none), so
// that nobody else can read it. A line holds the kind, the department and the hour: no address, no browser, no account, no text.
// The visitor's address only serves the shared limit (src/server/rate-limit.ts), as a truncated hash erased within two hours.
import type {SupabaseClient} from '@supabase/supabase-js';
import {z} from 'zod';
import {PUBLIC_KINDS,type PublicKind} from '../analytics/public-events.ts';
import {mapPlace} from '../home/map-link.ts';
import {hitForAddress} from './rate-limit.ts';

export const PUBLIC_EVENT_PREFIX='public.';
export const PUBLIC_DAILY_CAP=2000;
export const PUBLIC_RULE={bucket:'public_measure',limit:60,windowSeconds:3600} as const;
// Robots are not visitors. An honest robot says so; the others are held by the limits above.
const ROBOT=/bot\b|bot\/|crawl|spider|slurp|headless|lighthouse|pagespeed|pingdom|uptime|monitor|preview|facebookexternalhit|python|curl|wget|axios|node-fetch|gptbot|chatgpt|claude|perplexity/i;
export const isRobot=(agent:string|null)=>!agent||ROBOT.test(agent);
export const PublicEventBody=z.object({kind:z.enum(PUBLIC_KINDS),department:z.string().max(3).refine(c=>mapPlace(c)!==null)}).strict();
export type PublicOutcome='recorded'|'invalid'|'robot'|'limited'|'capped'|'no_writer'|'failed';

export async function recordPublicEvent(body:unknown,visitor:{agent:string|null;address:string},deps:{admin:()=>SupabaseClient|null;now:()=>Date;log:(line:Record<string,unknown>)=>void}):Promise<PublicOutcome>{
 const parsed=PublicEventBody.safeParse(body);if(!parsed.success)return 'invalid';
 if(isRobot(visitor.agent))return 'robot';
 try{
  const admin=deps.admin();if(!admin)return 'no_writer';
  if(!(await hitForAddress((fn,args)=>admin.rpc(fn,args),PUBLIC_RULE,visitor.address,deps.log)).allowed)return 'limited';
  const {data:owner}=await admin.from('account_entitlements').select('user_id').eq('plan','INTERNAL').eq('status','ACTIVE').order('created_at').limit(1).maybeSingle();
  const user=(owner as {user_id?:string}|null)?.user_id;if(!user)return 'no_writer';
  const {data:member}=await admin.from('memberships').select('organization_id').eq('user_id',user).eq('role','owner').limit(1).maybeSingle();
  const org=(member as {organization_id?:string}|null)?.organization_id;if(!org)return 'no_writer';
  const kind=`${PUBLIC_EVENT_PREFIX}${parsed.data.kind}`,since=new Date(deps.now().getTime()-86400000).toISOString();
  const {count,error:countError}=await admin.from('events').select('id',{count:'exact',head:true}).eq('organization_id',org).eq('kind',kind).gte('created_at',since);
  if(countError)return 'failed';
  if((count??0)>=PUBLIC_DAILY_CAP)return 'capped';
  const {error}=await admin.from('events').insert({organization_id:org,prospect_id:null,actor_id:null,kind,payload:{schema:1,department:parsed.data.department}});
  return error?'failed':'recorded';
 }catch{return 'failed'}
}

// What the cockpit shows: three totals over a period. `db` is the reader's own client: the database shows these lines to the
// administrator only.
export type PublicCounts=Record<PublicKind,number>;
export async function readPublicCounts(db:SupabaseClient,days:number,now:Date):Promise<PublicCounts|null>{
 const since=new Date(now.getTime()-days*86400000).toISOString();
 const all=await Promise.all(PUBLIC_KINDS.map(k=>db.from('events').select('id',{count:'exact',head:true}).eq('kind',`${PUBLIC_EVENT_PREFIX}${k}`).gte('created_at',since)));
 if(all.some(r=>r.error||typeof r.count!=='number'))return null;
 return Object.fromEntries(PUBLIC_KINDS.map((k,i)=>[k,all[i]!.count!])) as PublicCounts;
}
