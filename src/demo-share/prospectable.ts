// The public demo pages, checked again when the link is opened (owner request, 25 Dec. 2026): read_demo_share and
// read_demo_today already leave out the companies marked as refusing prospecting; here the register's latest reading is
// asked too, so a refusal read since the record was marked never shows on a page anyone can open.
// The register's record that cannot be read leaves the database's filter alone in charge.
import type {SupabaseClient} from '@supabase/supabase-js';
import {readAllPages} from '../server/paged.ts';
import {markedNow,isRefused,type Listed,type ReadFacts} from '../server/opposition.ts';
import type {DemoView} from './view.ts';

type Rec=Listed&{id:string;name:string;city:string|null};
async function recordsOf(admin:SupabaseClient,tokenHash:string):Promise<Rec[]>{
 const s=await admin.from('demo_shares').select('project_id,organization_id').eq('token_hash',tokenHash).maybeSingle();
 const share=s.data as {project_id:string;organization_id:string}|null;if(s.error||!share)return [];
 return (await readAllPages<Rec>((from,to)=>admin.from('prospects').select('id,name,city,siren,registry_exclusion').eq('project_id',share.project_id)
  .eq('organization_id',share.organization_id).order('id').range(from,to))).rows;
}
const key=(p:{name:string;city?:string|null})=>`${p.name}\u0000${p.city??''}`;

// The page « liste »: its rows carry a name and a city, no identifier — a refused company's name and city are left out.
export async function demoListNow(admin:SupabaseClient,tokenHash:string,view:DemoView,read:ReadFacts):Promise<DemoView>{
 try{
  const all=await recordsOf(admin,tokenHash);const refused=(await markedNow(all,read)).filter(isRefused);
  const known=new Set(all.filter(isRefused).map(p=>p.id));const fresh=refused.filter(p=>!known.has(p.id));
  if(!fresh.length)return view;
  const out=new Set(fresh.map(key));const prospects=view.prospects.filter(p=>!out.has(key(p)));
  return {...view,prospects,excluded_opposed:view.excluded_opposed+fresh.filter(p=>p.registry_exclusion==='OPPOSED').length};
 }catch{return view}
}
// The page « Aujourd'hui »: its rows carry the record's identifier.
export async function demoTodayNow(admin:SupabaseClient,tokenHash:string,raw:unknown,read:ReadFacts):Promise<unknown>{
 const d=raw as {rows?:{prospect_id:string}[]}|null;if(!d?.rows?.length)return raw;
 try{
  const refused=new Set((await markedNow(await recordsOf(admin,tokenHash),read)).filter(isRefused).map(p=>p.id));
  return refused.size?{...d,rows:d.rows.filter(r=>!refused.has(r.prospect_id))}:raw;
 }catch{return raw}
}
