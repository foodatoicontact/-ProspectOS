// The public demo pages, checked again when the link is opened (owner request, 25 Dec. 2026): read_demo_share and
// read_demo_today already leave out the companies marked as refusing prospecting; here the register's latest reading is
// asked too, so a refusal read since the record was marked never shows on a page anyone can open.
// Owner request (26 Dec. 2026): a company without a SIREN cannot be checked at all, so it is on no demo page either. A missing
// reading of the register leaves the marks in charge. Records that cannot be read refuse the page (the visitor reads
// « indisponible »): never a list that could name one of these companies.
import type {SupabaseClient} from '@supabase/supabase-js';
import {readAllPages} from '../server/paged.ts';
import {markedNow,isRefused,type Listed,type ReadFacts} from '../server/opposition.ts';
import type {DemoView} from './view.ts';

type Rec=Listed&{id:string;name:string;city:string|null};
async function recordsOf(admin:SupabaseClient,tokenHash:string):Promise<Rec[]>{
 const s=await admin.from('demo_shares').select('project_id,organization_id').eq('token_hash',tokenHash).maybeSingle();
 const share=s.data as {project_id:string;organization_id:string}|null;if(s.error||!share)throw Error('DATABASE_REQUEST_FAILED');
 return (await readAllPages<Rec>((from,to)=>admin.from('prospects').select('id,name,city,siren,registry_exclusion').eq('project_id',share.project_id)
  .eq('organization_id',share.organization_id).order('id').range(from,to))).rows;
}
const identified=(p:Rec)=>/^\d{9}$/.test(p.siren??'');
const key=(p:{name:string;city?:string|null})=>`${p.name}\u0000${p.city??''}`;

// The page « liste »: its rows carry a name and a city, no identifier — a company left out is found by its name and city.
export async function demoListNow(admin:SupabaseClient,tokenHash:string,view:DemoView,read:ReadFacts):Promise<DemoView>{
 const all=await recordsOf(admin,tokenHash),now=await markedNow(all,read);
 const known=new Set(all.filter(isRefused).map(p=>p.id));// already left out, and counted, by read_demo_share
 const fresh=now.filter(p=>isRefused(p)&&!known.has(p.id)),out=new Set([...fresh,...now.filter(p=>!known.has(p.id)&&!identified(p))].map(key));
 if(!out.size)return view;
 return {...view,prospects:view.prospects.filter(p=>!out.has(key(p))),excluded_opposed:view.excluded_opposed+fresh.filter(p=>p.registry_exclusion==='OPPOSED').length};
}
// The page « Aujourd'hui »: its rows carry the record's identifier.
export async function demoTodayNow(admin:SupabaseClient,tokenHash:string,raw:unknown,read:ReadFacts):Promise<unknown>{
 const d=raw as {rows?:{prospect_id:string}[]}|null;if(!d?.rows?.length)return raw;
 const shown=new Set((await markedNow(await recordsOf(admin,tokenHash),read)).filter(p=>!isRefused(p)&&identified(p)).map(p=>p.id));
 return {...d,rows:d.rows.filter(r=>shown.has(r.prospect_id))};
}
