// The morning recap never names a company that refused prospecting (owner request, 25 Dec. 2026): just before the e-mail is
// written, the register is read again for every company of the recap that was not read in the last 24 hours. A company that
// refused, or that the register does not know, is left out of the e-mail. Owner request (26 Dec. 2026): when the register does not
// answer, the whole e-mail waits for the next morning (nothing recorded, nothing lost) — as long as it is down; and one
// morning at most when it fails on a company alone, which is then left out (it stays on screen). A record without a SIREN
// cannot be checked: it reads « Entreprise à identifier », with no contact tool in the app.
import type {SupabaseClient} from '@supabase/supabase-js';
import {checkBeforeSending,type ReadFacts,type Refresh} from '../server/opposition.ts';
import type {DigestSignal} from './morning.ts';
import {TO_IDENTIFY} from '../domain/to-identify.ts';

export const WAIT_FOR_ONE_MS=24*3600_000;
export type Prospectable=(signals:DigestSignal[])=>Promise<DigestSignal[]>;
export function digestProspectable(db:SupabaseClient,o:{read:ReadFacts;refresh:Refresh;now:()=>Date}):Prospectable{
 return async signals=>{
  const ids=signals.map(s=>s.signal_id).filter((x):x is string=>!!x);if(!ids.length)return signals;
  const s=await db.from('signals').select('id,prospect_id,created_at').in('id',ids);if(s.error)throw Error('DATABASE_REQUEST_FAILED');
  const found=(s.data??[]) as {id:string;prospect_id:string;created_at:string}[];const of=new Map(found.map(x=>[x.id,x.prospect_id]));
  const p=await db.from('prospects').select('id,siren,registry_exclusion').in('id',[...new Set(of.values())]);if(p.error)throw Error('DATABASE_REQUEST_FAILED');
  const records=new Map(((p.data??[]) as {id:string;siren:string|null;registry_exclusion:string|null}[]).map(x=>[x.id,x]));
  const {refused,unknown,silent,down}=await checkBeforeSending([...records.values()].flatMap(x=>x.siren&&!x.registry_exclusion?[x.siren]:[]),o);
  const recent=(x:{prospect_id:string;created_at:string})=>silent.has(records.get(x.prospect_id)?.siren??'')&&o.now().getTime()-Date.parse(x.created_at)<WAIT_FOR_ONE_MS;
  if(down||found.some(recent))throw Error('REGISTER_NOT_ANSWERING');
  const recordOf=(x:DigestSignal)=>x.signal_id?records.get(of.get(x.signal_id)??''):undefined;
  return signals.filter(x=>{
   const r=recordOf(x);
   if(!r)return !x.signal_id;
   return !r.registry_exclusion&&!(r.siren&&(refused.has(r.siren)||unknown.has(r.siren)));
  }).map(x=>{
   // company_key: the same company followed in two projects is one company of the recap; two companies of the same name are two.
   const r=recordOf(x);if(!r)return x;
   return {...x,company_key:r.siren??r.id,...(r.siren?{}:{prospect_name:`${x.prospect_name} (${TO_IDENTIFY.fr.toLowerCase()})`})};
  });
 };
}
