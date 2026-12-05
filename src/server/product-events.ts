// Product measurement, server side (src/analytics/product-events.ts): written in every environment, production included,
// whatever the UX A/B experiment says. In the existing append-only public.events table (no migration):
// - organization_id comes from a project the user can read with their own RLS client; nothing else from the body is used;
// - actor_id stays NULL (a measurement is not business activity: beta_analytics reads events.actor_id) and no user id,
//   prospect, URL or text is stored: payload = {schema:1};
// - at most DAILY_CAP events per account and kind per day, so a script cannot fill the table;
// - best effort: the route always answers 202, a failure never breaks the page.
import type {SupabaseClient} from '@supabase/supabase-js';
import {z} from 'zod';
import {PRODUCT_KINDS} from '../analytics/product-events.ts';

export const PRODUCT_EVENT_PREFIX='product.';
export const DAILY_CAP=500;
export const ProductEventBody=z.object({kind:z.enum(PRODUCT_KINDS),project_id:z.string().uuid()}).strict();
export type ProductOutcome='recorded'|'invalid'|'not_found'|'capped'|'no_writer'|'failed';

export async function recordProductEvent(body:unknown,db:SupabaseClient,deps:{admin:()=>SupabaseClient|null;now:()=>Date}):Promise<ProductOutcome>{
 const parsed=ProductEventBody.safeParse(body);if(!parsed.success)return 'invalid';
 try{
  const {data:project}=await db.from('projects').select('organization_id').eq('id',parsed.data.project_id).maybeSingle();
  const org=(project as {organization_id?:string}|null)?.organization_id;if(!org)return 'not_found';
  const admin=deps.admin();if(!admin)return 'no_writer';
  const kind=`${PRODUCT_EVENT_PREFIX}${parsed.data.kind}`;
  const since=new Date(deps.now().getTime()-86400000).toISOString();
  const {count,error:countError}=await admin.from('events').select('id',{count:'exact',head:true}).eq('organization_id',org).eq('kind',kind).gte('created_at',since);
  if(countError)return 'failed';
  if((count??0)>=DAILY_CAP)return 'capped';
  const {error}=await admin.from('events').insert({organization_id:org,prospect_id:null,actor_id:null,kind,payload:{schema:1}});
  return error?'failed':'recorded';
 }catch{return 'failed'}
}

export async function handleProductEvent(body:unknown,db:SupabaseClient,deps:{admin:()=>SupabaseClient|null;now:()=>Date;log:(line:Record<string,unknown>)=>void}):Promise<ProductOutcome>{
 const outcome=await recordProductEvent(body,db,deps);
 const kind=ProductEventBody.safeParse(body);
 deps.log({component:'product-events',kind:kind.success?kind.data.kind:null,outcome});
 return outcome;
}
