// GET /api/v1/projects/<id>/boamp — the open public tenders of a project's watch (migration 081, boamp_for_project): for a
// member of the project's organization only (the database checks it), its trade, its zone, sorted by deadline. Read-only,
// no quota unit (free official source, no AI). Each notice carries the DILA's mention and the link to the official notice
// (owner decision, 12 Dec. 2026: « Source : BOAMP – DILA, avis publié le … » + lien). The buyer is an organisation's name
// only; no person, phone or e-mail exists in the table to be shown.
import type {SupabaseClient} from '@supabase/supabase-js';
import {DEPARTMENTS} from '../discovery/geo-fr.ts';
import {corpsLabel} from './table.ts';

type Json=(data:unknown,status?:number)=>Response;
const UUID=/^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;
const NAMES=new Map(DEPARTMENTS.map(d=>[d.code,d.name]));
export const BOAMP_SOURCE={source:'BOAMP – DILA',licence:'Licence Ouverte',url:'https://www.boamp.fr'};

type ExecRow={cp:string;dep:string;commune:string|null};
type Row={idweb:string;title:string;buyer_org:string;published_on:string;deadline:string;departments:string[];place_known:boolean;
 place_source?:string|null;exec_places?:ExecRow[];pub_departments?:string[];
 contract_types:string[];corps:string[];lots:{num:string|null;title:string;corps:string[]}[];source_url:string;rectified:boolean};
type Feed={supported:boolean;reason?:string;needs_corps?:boolean;trade?:string;corps?:string[]|null;notices?:Row[];neighbours?:Row[]};

const frDate=(iso:string)=>{const [y,m,d]=iso.slice(0,10).split('-');return `${d}/${m}/${y}`};
export const UNPLACED='Publié dans votre département, lieu d’exécution non précisé';
const deptList=(ds:readonly string[])=>ds.map(d=>NAMES.has(d)?`${NAMES.get(d)} (${d})`:d).join(', ');
// « LA QUEUE-EN-BRIE » → « La Queue-en-Brie »: a name written in capitals only is shown in the usual case.
const LOWER=new Set(['en','sur','sous','le','la','les','de','du','des','lès','lez','aux','au','et','d','l']);
export function communeCase(s:string):string{
 if(s!==s.toUpperCase())return s;
 return s.toLowerCase().split(/([ \-'’])/).map((w,i)=>i>0&&LOWER.has(w)?w:w.charAt(0).toUpperCase()+w.slice(1)).join('');
}
/** The place of performance as the notice declares it. Owner decisions (12 Dec. 2026): a notice without a declared place is
 * in the zone only when published in the client's department and says so plainly, after every notice whose place is
 * certain; in « Départements voisins », it names the department where it was published. */
export function placeLabel(departments:string[],exec:readonly ExecRow[]=[],opts:{source?:string|null;pub?:readonly string[];inZone?:boolean}={}):string{
 if(!departments.length){
  if(opts.inZone===false&&opts.pub?.length)return `Département de publication : ${opts.pub.length>3?`${opts.pub.length} départements`:deptList(opts.pub)}, lieu d’exécution non précisé`;
  return UNPLACED;
 }
 const named=[...new Map(exec.filter(p=>p.commune).map(p=>[`${p.dep}|${p.commune!.toLowerCase()}`,`${communeCase(p.commune!)} (${p.cp})`])).values()];
 if(named.length)return named.length>3?`${named.slice(0,3).join(', ')} et ${named.length-3} autres lieux`:named.join(', ');
 if(opts.source==='region')return `${departments.length} départements (région entière)`;
 if(departments.length>3)return `${departments.length} départements`;
 return deptList(departments);
}
export const sourceLine=(publishedOn:string)=>`Source : BOAMP – DILA, avis publié le ${frDate(publishedOn)}`;

/** One notice as the screen shows it: for a BTP client, only the lots of the trades it chose. */
export function present(r:Row,chosen:readonly string[]|null,inZone=true){
 const lots=(chosen?r.lots.filter(l=>l.corps.some(c=>chosen.includes(c))):r.lots).map(l=>({num:l.num,title:l.title,
  trades:l.corps.map(c=>corpsLabel(c)).filter((x):x is string=>!!x)}));
 const corps=(chosen?r.corps.filter(c=>chosen.includes(c)):r.corps).map(c=>corpsLabel(c)).filter((x):x is string=>!!x);
 return {id:r.idweb,title:r.title,buyer:r.buyer_org,deadline:r.deadline,published_on:r.published_on,place:placeLabel(r.departments,r.exec_places??[],{source:r.place_source,pub:r.pub_departments,inZone}),
  place_known:r.place_known,trades:corps,lots,rectified:r.rectified,url:r.source_url,source_line:sourceLine(r.published_on)};
}

// Owner decision (12 Dec. 2026): the « Marchés publics » block of « Aujourd'hui » has its own switch, BOAMP_WATCH_ENABLED
// (« true » or « 1 »), OFF when absent — not TENDERS_ENABLED, which drives the older search panel. Off: the route answers
// 404 BOAMP_WATCH_DISABLED before reading anything, and the block shows nothing. The collection (cron) is not affected.
export const BOAMP_WATCH_DISABLED='BOAMP_WATCH_DISABLED';
export function boampWatchEnabled(env:Record<string,string|undefined>):boolean{
 const v=(env.BOAMP_WATCH_ENABLED??'').trim().toLowerCase();
 return v==='true'||v==='1';
}
export async function handleBoampWatch(request:Request,path:string[],db:SupabaseClient,json:Json,opts:{enabled:boolean}):Promise<Response|null>{
 const [a,b,c]=path;
 if(a!=='projects'||c!=='boamp')return null;
 if(!opts.enabled)return json({error:'Route ou action non disponible',code:BOAMP_WATCH_DISABLED},404);
 if(path.length!==3||request.method!=='GET')return json({error:'Route ou action non disponible'},404);
 if(!b||!UUID.test(b))return json({error:'Identifiant invalide'},400);
 const {data,error}=await db.rpc('boamp_for_project',{p_project:b});
 if(error){if(error.code==='42501'||/Project access required/.test(error.message))return json({error:'Projet introuvable.',code:'NOT_FOUND'},404);throw Error('DATABASE_REQUEST_FAILED')}
 const f=data as Feed;
 if(!f?.supported)return json({supported:false,reason:f?.reason??'TRADE'});
 if(f.needs_corps)return json({supported:true,needs_corps:true,notices:[],neighbours:[],provenance:BOAMP_SOURCE});
 const chosen=f.trade==='btp-second-oeuvre'?f.corps??[]:null;
 // Owner decision (12 Dec. 2026): the zone and the neighbouring departments are two separate lists, never mixed.
 return json({supported:true,needs_corps:false,notices:(f.notices??[]).map(r=>present(r,chosen,true)),
  neighbours:(f.neighbours??[]).map(r=>present(r,chosen,false)),provenance:BOAMP_SOURCE});
}
