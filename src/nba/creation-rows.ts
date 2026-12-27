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
export type NamedRow={primary_signal_type?:string|null;explanation?:Record<string,Statement[]>|null;scores?:unknown};
// The two types a creation notice could be given before: the general one, and « Nouveau marché » when its activity said « export ».
const BEFORE=new Set(['NEW_LOCATION','NEW_MARKET']);
const label=(t:string)=>REGISTRY.find(e=>e.type===t)!.label.fr;

// The official notice behind a stored row that may be a creation.
export function candidateOf(r:NamedRow):{id:string;source_url:string}|null{
 if(!BEFORE.has(r.primary_signal_type??''))return null;
 const ref=(r.explanation?.why_now??[]).flatMap(s=>s.refs??[]).find(x=>x.kind==='signal');
 return ref?.id&&isOfficialNotice(ref.source_url)?{id:ref.id,source_url:ref.source_url!}:null;
}
// The words of that notice kept in the row itself: its title among the score's lines, its text quoted in « why now ».
function ownWords(r:NamedRow,c:{id:string;source_url:string}):NoticeWords|null{
 const lines=(r.scores as {intent?:{lines?:Line[]}}|null|undefined)?.intent?.lines;
 const title=Array.isArray(lines)?lines.find(l=>l.ref?.id===c.id)?.label:null;
 const said=(r.explanation?.why_now??[]).find(s=>s.refs?.some(x=>x.id===c.id))?.text??'';
 return title?{title,excerpt:/« (.*) »/.exec(said)?.[1]??null,source_url:c.source_url}:null;
}
const NEW=label('CREATION');
function reword(text:string,old:string):string{
 // The source is quoted after « Label : »: only the label is ours. The other sentences quote our own label.
 if(text.startsWith(`Type « ${old} » déduit `))return `Type « ${NEW} » déduit de l’annonce officielle.`;
 return text.startsWith(`${old} : `)?NEW+text.slice(old.length):text.replaceAll(`« ${old} »`,`« ${NEW} »`).replaceAll(`(${old}, `,`(${NEW}, `);
}
// notices: the notices read from the database, by signal id, when the row alone does not say (withCreations, src/nba/api.ts).
export function asCreation<T extends NamedRow>(r:T,notices:Readonly<Record<string,NoticeWords>>={}):T{
 const c=candidateOf(r);if(!c)return r;
 const words=notices[c.id]??ownWords(r,c);
 if(!words||!isCreationNotice(words))return r;
 const old=label(r.primary_signal_type!);
 const explanation=r.explanation&&Object.fromEntries(Object.entries(r.explanation).map(([k,list])=>[k,Array.isArray(list)?list.map(s=>typeof s?.text==='string'?{...s,text:reword(s.text,old)}:s):list]));
 return {...r,primary_signal_type:'CREATION',...(explanation?{explanation}:{})};
}
// The rows whose notice has to be read: possible creations that do not carry its title.
export const unnamed=(rows:readonly NamedRow[]):string[]=>[...new Set(rows.flatMap(r=>{const c=candidateOf(r);return c&&!ownWords(r,c)?[c.id]:[]}))];
