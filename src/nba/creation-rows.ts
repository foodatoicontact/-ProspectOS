// Owner decision (27 Dec. 2026): an official creation notice reads « Création », never « Nouvelle implantation ».
//
// The engine now gives such a notice its own type (CREATION, src/nba/registry.ts). A recommendation already stored keeps the type
// it was given, and « Recalculer » does not rewrite it (same reason as src/nba/current-age.ts): it is named here when it is read.
// Nothing is written, no score and no action changes. Without the proof that its notice is a creation, a row keeps its words:
// some of those old rows are head-office moves.
import {isCreationNotice,isOfficialNotice,type NoticeWords} from '../domain/creation-notice.ts';
import {REGISTRY} from './registry.ts';

type Ref={kind?:string;id?:string;source_url?:string|null};
type Statement={text:string;refs?:Ref[]};
type Line={label?:string;ref?:{id?:string}};
type Scores={intent?:{lines?:Line[]};timing?:{lines?:Line[]}};
export type NamedRow={primary_signal_type?:string|null;signal_age_days?:number|null;explanation?:Record<string,Statement[]>|null;scores?:unknown};
// The two types a creation notice could be given before: the general one, and « Nouveau marché » when its activity said « export ».
const BEFORE=['NEW_LOCATION','NEW_MARKET'] as const;
const label=(t:string)=>REGISTRY.find(e=>e.type===t)!.label.fr;
const NEW=label('CREATION'),OLD=BEFORE.map(label).join('|');
// Where the engine writes the label of a signal. Everything else in a sentence may be the source's words: never touched.
const NAMED=new RegExp(`^(?:${OLD})(?= : )|(?<=^Type « )(?:${OLD})(?= » déduit )|(?<=^Signal non compté : )(?:${OLD})(?=, )|(?<=\\()(?:${OLD})(?=, (?:aujourd’hui|il y a \\d+ jours?)\\))`);
const AGE=/(?:aujourd’hui|il y a \d+ jours?)(?=\))/;
const say=(d:number)=>d<=0?'aujourd’hui':d===1?'il y a 1 jour':`il y a ${d} jours`;

const statements=(r:NamedRow)=>Object.values(r.explanation??{}).flatMap(l=>Array.isArray(l)?l:[]).filter(s=>typeof s?.text==='string');
const noticeOf=(s:Statement)=>(s.refs??[]).find(x=>x.kind==='signal'&&!!x.id&&isOfficialNotice(x.source_url));
// The official notice the recommendation rests on, when its type is one of the two.
const primaryOf=(r:NamedRow)=>(BEFORE as readonly string[]).includes(r.primary_signal_type??'')
 ?(Array.isArray(r.explanation?.why_now)?r.explanation.why_now:[]).flatMap(s=>(s.refs??[]).filter(x=>x.kind==='signal'))[0]:undefined;
// The official notices a row names with an old label: the one it rests on, or one it only mentions (« Le signal le plus récent (…) »).
function noticesOf(r:NamedRow):Ref[]{
 const p=primaryOf(r),named=statements(r).flatMap(s=>{const x=noticeOf(s);return x&&NAMED.test(s.text)?[x]:[]});
 return [...new Map([...(p?.id&&isOfficialNotice(p.source_url)?[p]:[]),...named].map(x=>[x.id!,x])).values()];
}
// The words of a notice kept in the row itself: its title among the score's lines, its text quoted in « why now ».
function ownWords(r:NamedRow,x:Ref):NoticeWords|null{
 const lines=(r.scores as Scores|null|undefined)?.intent?.lines;
 const title=Array.isArray(lines)?lines.find(l=>l.ref?.id===x.id)?.label:null;
 const said=statements(r).find(s=>s.refs?.some(y=>y.id===x.id)&&s.text.includes('« '))?.text??'';
 return title?{title,excerpt:/« (.*) »/.exec(said)?.[1]??null,source_url:x.source_url}:null;
}
// notices: the notices read from the database, by signal id, when the row alone does not say (withCreations, src/nba/api.ts).
export function asCreation<T extends NamedRow>(r:T,notices:Readonly<Record<string,NoticeWords>>={}):T{
 const proven=new Set(noticesOf(r).filter(x=>{const w=notices[x.id!]??ownWords(r,x);return !!w&&isCreationNotice(w)}).map(x=>x.id!));
 if(!proven.size)return r;
 const p=primaryOf(r),primary=!!p?.id&&proven.has(p.id);
 // « Pourquoi cette action » names a signal without saying which: it is the notice when the age beside the label is its age. A page
 // of a website mentioned there keeps its words.
 const ages=new Set<string>(primary&&typeof r.signal_age_days==='number'?[say(r.signal_age_days)]:[]);
 for(const s of statements(r)){const x=noticeOf(s),age=x&&proven.has(x.id!)&&NAMED.test(s.text)?AGE.exec(s.text)?.[0]:null;if(age)ages.add(age)}
 const reword=(s:Statement):string=>{
  const x=noticeOf(s);
  if(!(x?proven.has(x.id!):!s.refs?.length&&ages.has(AGE.exec(s.text)?.[0]??'')))return s.text;
  const text=s.text.replace(NAMED,NEW);
  return text!==s.text&&text.startsWith('Type « ')?`Type « ${NEW} » déduit de l’annonce officielle.`:text;
 };
 const explanation=r.explanation&&Object.fromEntries(Object.entries(r.explanation).map(([k,list])=>[k,Array.isArray(list)?list.map(s=>typeof s?.text==='string'?{...s,text:reword(s)}:s):list]));
 return {...r,...(primary?{primary_signal_type:'CREATION'}:{}),...(explanation?{explanation}:{})};
}
// The notices to read: those a row names with an old label without carrying their title.
export const unnamed=(rows:readonly NamedRow[]):string[]=>[...new Set(rows.flatMap(r=>noticesOf(r).filter(x=>!ownWords(r,x)).map(x=>x.id!)))];
