// The department named in a one-sentence description (« Je vends … à … dans … »), owner decisions of 20 Dec. 2026:
//  - a town (« à Paris », « à Lyon », « à Meaux »), a department (« en Gironde », « dans le 31 ») anywhere after a place
//    preposition fills the department; the first place found wins;
//  - a town whose name is borne by communes of SEVERAL departments (Saint-Denis 93 / 974, Valence 26 / 82 / 16…) fills
//    nothing: never a guess. A region alone (« en Île-de-France ») fills nothing either: the field stays to be typed;
//  - the towns come from the official list of communes (geo.api.gouv.fr, already read by « Votre cible »); without it,
//    only departments are recognised.
// Pure: the caller passes the communes it already holds.
import {placeNamed} from '../geo/gazetteer.ts';
import {foldName} from '../geo/model.ts';
import type {Commune} from './zone.ts';

const DEP=/^(\d{2}|2a|2b|97[1-6])$/;
const STOP=new Set(['et','ou','pour','avec','aux','des','de','du','qui','que','mais','sur','dans','en','a','au','autour','pres','vers','entre','chez','les','la','le','l']);
// After « à », « en », « dans », « sur », « autour de », « près de », « vers » (an article may follow); « à des / aux » is a
// target, never a place.
// « au Mans » = « à Le Mans »: the article is put back in front of the name.
const PREP=/(?:^|\s)(a|au|en|dans|sur|vers|autour de|pres de)\s+(?:(?:le|la|les|l)\s+)?/g;

export type PhrasePlace={department:string|null;ambiguous:boolean};
export function communeIndex(communes:readonly Commune[]):Map<string,Set<string>>{
 const m=new Map<string,Set<string>>();
 for(const c of communes){const k=foldName(c.nom);const s=m.get(k)??new Set<string>();s.add(c.codeDepartement.toUpperCase());m.set(k,s)}
 return m;
}
function departmentOfName(name:string,index:Map<string,Set<string>>|null):{dep:string|null;ambiguous:boolean;known:boolean}{
 if(DEP.test(name))return {dep:name.toUpperCase(),ambiguous:false,known:true};
 const deps=index?.get(name);
 if(deps&&deps.size>1)return {dep:null,ambiguous:true,known:true};
 if(deps&&deps.size===1)return {dep:[...deps][0]!,ambiguous:false,known:true};
 const p=placeNamed(name);
 // A department by its name (« Gironde », « Haute-Garonne ») or, without the communes list, a prefecture. A region or a
 // country is known but fills nothing.
 if(p?.country==='FR'&&p.admin_area_level_2&&(!p.locality||!index))return {dep:p.admin_area_level_2.replace(/^FR-/,''),ambiguous:false,known:true};
 return {dep:null,ambiguous:false,known:!!p};
}
export function phraseDepartment(text:string,communes:readonly Commune[]|null):PhrasePlace{
 const f=foldName(text).replace(/[^a-z0-9 ]+/g,' ').replace(/\s+/g,' ').trim();
 const index=communes&&communes.length?communeIndex(communes):null;
 for(const m of f.matchAll(PREP)){
  const words:string[]=[];const lead=m[1]==='au'?['le']:[];
  for(const w of f.slice((m.index??0)+m[0].length).split(' ')){if(!w||(words.length&&STOP.has(w)))break;if(!words.length&&STOP.has(w))break;words.push(w);if(words.length>=6)break}
  // The longest name first (« saint denis » before « saint »).
  for(let n=words.length;n>=1;n--){
   const r=departmentOfName([...lead,...words.slice(0,n)].join(' '),index);
   if(r.ambiguous)return {department:null,ambiguous:true};
   if(r.dep)return {department:r.dep,ambiguous:false};
   if(r.known)break;// a region: nothing here, try the next place
  }
 }
 return {department:null,ambiguous:false};
}
