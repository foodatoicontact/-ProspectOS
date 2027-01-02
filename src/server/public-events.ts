// The counts of the department pages, server side (src/analytics/public-events.ts). No migration: each count is one line of the existing
// append-only journal public.events, kept under the administrator's own organization (the journal wants one; the visitor has none), so
// that nobody else can read it. A line holds the kind, the department and the day: no address, no browser, no account, no text.
// The visitor's address only serves the shared limit (src/server/rate-limit.ts), as a truncated hash erased the following night at the
// latest (app/api/cron/retention/route.ts; some of the hits also erase what is older than two hours, migration 047).
import type {SupabaseClient} from '@supabase/supabase-js';
import {z} from 'zod';
import {BROWSER_KINDS,PUBLIC_KINDS,type PublicKind} from '../analytics/public-events.ts';
import {BETA_OFFER} from '../domain/pricing.ts';
import {mapPlace} from '../home/map-link.ts';
import {sourceFrom} from '../onboarding/home-source.ts';
import {hitForAddress} from './rate-limit.ts';

export const PUBLIC_EVENT_PREFIX='public.';
export const PUBLIC_DAILY_CAP=2000;
export const PUBLIC_RULE={bucket:'public_measure',limit:60,windowSeconds:3600} as const;
export const TRIAL_ONCE={bucket:'trial_counted',limit:1,windowSeconds:3600} as const;
// Robots are not visitors. An honest robot says so; the others are held by the limits above.
const ROBOT=/bot\b|bot\/|crawl|spider|slurp|headless|lighthouse|pagespeed|pingdom|uptime|monitor|preview|facebookexternalhit|python|curl|wget|axios|node-fetch|gptbot|chatgpt|claude|perplexity/i;
export const isRobot=(agent:string|null)=>!agent||ROBOT.test(agent);
export const PublicEventBody=z.object({kind:z.enum(BROWSER_KINDS),department:z.string().max(3).refine(c=>mapPlace(c)!==null)}).strict();
export type PublicOutcome='recorded'|'invalid'|'robot'|'limited'|'capped'|'no_writer'|'failed';

type Deps={admin:()=>SupabaseClient|null;now:()=>Date;log:(line:Record<string,unknown>)=>void};
// The administrator's own organization, where the lines that belong to no customer are kept. Null when there is none.
export async function adminOrganization(admin:SupabaseClient):Promise<string|null>{
 const {data:owner}=await admin.from('account_entitlements').select('user_id').eq('plan','INTERNAL').eq('status','ACTIVE').order('created_at').limit(1).maybeSingle();
 const user=(owner as {user_id?:string}|null)?.user_id;if(!user)return null;
 const {data:member}=await admin.from('memberships').select('organization_id').eq('user_id',user).eq('role','owner').order('created_at').limit(1).maybeSingle();
 return (member as {organization_id?:string}|null)?.organization_id??null;
}
// One line, dated of the day and not of the hour: next to the hour of a new account, it could otherwise be tied to it.
async function write(admin:SupabaseClient,kind:PublicKind,department:string,now:Date):Promise<PublicOutcome>{
 const org=await adminOrganization(admin);if(!org)return 'no_writer';
 const line=`${PUBLIC_EVENT_PREFIX}${kind}`,day=`${now.toISOString().slice(0,10)}T00:00:00.000Z`;
 const {count,error:countError}=await admin.from('events').select('id',{count:'exact',head:true}).eq('organization_id',org).eq('kind',line).gte('created_at',day);
 if(countError)return 'failed';
 if((count??0)>=PUBLIC_DAILY_CAP)return 'capped';
 const {error}=await admin.from('events').insert({organization_id:org,prospect_id:null,actor_id:null,kind:line,payload:{schema:1,department},created_at:day});
 return error?'failed':'recorded';
}
export async function recordPublicEvent(body:unknown,visitor:{agent:string|null;address:string},deps:Deps):Promise<PublicOutcome>{
 const parsed=PublicEventBody.safeParse(body);if(!parsed.success)return 'invalid';
 if(isRobot(visitor.agent))return 'robot';
 try{
  const admin=deps.admin();if(!admin)return 'no_writer';
  if(!(await hitForAddress((fn,args)=>admin.rpc(fn,args),PUBLIC_RULE,visitor.address,deps.log)).allowed)return 'limited';
  return await write(admin,parsed.data.kind,parsed.data.department,deps.now());
 }catch{return 'failed'}
}
// A trial that has just opened (public.activate_trial, asked for once, by an account that had none): counted when the page that asks
// for it still says the visitor came from a department page (?source=dep-66, the confirmation link). `expires`: the end of the access
// the database answered with; one that does not end a full trial from now was already there, and is not counted. Nothing else of the
// account is read here. Never throws: the trial opens whatever happens to the count.
const MINUTE=60000;
export async function countTrialStarted(page:string|null,expires:unknown,deps:Deps):Promise<PublicOutcome|'other'>{
 try{
  const department=page&&URL.canParse(page)?sourceFrom(new URL(page).search):null;if(!department||!mapPlace(department))return 'other';
  if(typeof expires!=='string'||!(Math.abs(Date.parse(expires)-deps.now().getTime()-BETA_OFFER.trialDays*1440*MINUTE)<MINUTE))return 'other';
  const admin=deps.admin();if(!admin)return 'no_writer';
  // The page asks twice at the same instant when the confirmation link opens it, and both answers carry the same end, to the microsecond:
  // that end is the lock (a hash, erased with the shared limits), so that the account itself is never looked at.
  if(!(await hitForAddress((fn,args)=>admin.rpc(fn,args),TRIAL_ONCE,expires,deps.log)).allowed)return 'limited';
  return await write(admin,'dep_trial_started',department,deps.now());
 }catch{return 'failed'}
}

// What the cockpit shows: the totals over a period, asked for after the administrator has been recognised (src/cockpit/api.ts).
export type PublicCounts=Record<PublicKind,number>;
export async function readPublicCounts(db:SupabaseClient,days:number,now:Date):Promise<PublicCounts|null>{
 const since=new Date(now.getTime()-days*86400000).toISOString();
 const all=await Promise.all(PUBLIC_KINDS.map(k=>db.from('events').select('id',{count:'exact',head:true}).eq('kind',`${PUBLIC_EVENT_PREFIX}${k}`).gte('created_at',since)));
 if(all.some(r=>r.error||typeof r.count!=='number'))return null;
 return Object.fromEntries(PUBLIC_KINDS.map((k,i)=>[k,all[i]!.count!])) as PublicCounts;
}
