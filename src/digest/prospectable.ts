// The morning recap never names a company that refused prospecting (owner request, 25 Dec. 2026): just before the e-mail is
// written, the register is read again for every company of the recap that was not read in the last 24 hours. A company that
// refused, or that the register did not answer for, is left out of the e-mail. A record without a SIREN cannot be checked:
// it stays as before (its contact tools are already off in the app).
import type {SupabaseClient} from '@supabase/supabase-js';
import {checkBeforeSending,type ReadFacts,type Refresh} from '../server/opposition.ts';
import type {DigestSignal} from './morning.ts';

export type Prospectable=(signals:DigestSignal[])=>Promise<DigestSignal[]>;
export function digestProspectable(db:SupabaseClient,o:{read:ReadFacts;refresh:Refresh;now:()=>Date}):Prospectable{
 return async signals=>{
  const ids=signals.map(s=>s.signal_id).filter((x):x is string=>!!x);if(!ids.length)return signals;
  const s=await db.from('signals').select('id,prospect_id').in('id',ids);if(s.error)throw Error('DATABASE_REQUEST_FAILED');
  const of=new Map(((s.data??[]) as {id:string;prospect_id:string}[]).map(x=>[x.id,x.prospect_id]));
  const p=await db.from('prospects').select('id,siren,registry_exclusion').in('id',[...new Set(of.values())]);if(p.error)throw Error('DATABASE_REQUEST_FAILED');
  const records=new Map(((p.data??[]) as {id:string;siren:string|null;registry_exclusion:string|null}[]).map(x=>[x.id,x]));
  const {refused,unknown}=await checkBeforeSending([...records.values()].flatMap(x=>x.siren&&!x.registry_exclusion?[x.siren]:[]),o);
  return signals.filter(x=>{
   const r=x.signal_id?records.get(of.get(x.signal_id)??''):undefined;
   if(!r)return !x.signal_id;
   return !r.registry_exclusion&&!(r.siren&&(refused.has(r.siren)||unknown.has(r.siren)));
  });
 };
}
