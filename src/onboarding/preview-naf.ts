// The activity codes sent to watch_preview for the counts of « Votre cible » — the same classification as the automatic
// verification (src/autoverify/rules.ts activityTarget), table v2 included (owner decisions, 7 Dec. 2026):
//  - a bakery-pastry shop (10.71C, 10.71D) counts in « boulangeries », else « commerces », else « toutes », else in the target
//    that names its exact code (food shops) — never in « industrie » or « artisans », whose code prefixes cover it;
//  - distance selling (47.91A, 47.91B) is NEVER a priority target, for every trade, nettoyage and BTP included, even where
//    « bureaux » is a priority target: a priority target supposes premises that are almost certain, distance selling does
//    not. It counts in the secondary « bureaux / entrepôt » (the office target when chosen, else « toutes »), never in
//    « commerces » whose prefix 47 covers it.
// watch_preview matches by prefix (naf like p||'%'), so a covering prefix is split into its children minus the code.
import {TABLE_RECLASS,type Trade} from './target-table.ts';

const DIGITS='0123456789'.split(''),LETTERS='ABCDEFGHIJKLMNOPQRSTUVWXYZ'.split('');
const DIVISIONS=Array.from({length:99},(_,i)=>String(i+1).padStart(2,'0'));
// NAF codes: DD → DD.D → DD.DD → DD.DDL.
const children=(p:string)=>p.length===1?DIGITS.map(d=>p+d):p.length===2?DIGITS.map(d=>`${p}.${d}`):p.length===4?DIGITS.map(d=>p+d):p.length===5?LETTERS.map(l=>p+l):[];
function without(prefixes:readonly string[],code:string):string[]{
 const out:string[]=[];
 for(const p of prefixes){
  if(!code.startsWith(p))out.push(p);
  else if(p!==code)out.push(...without(children(p),code));
 }
 return out;
}

type T=Trade['targets'][number];
// « Toutes les sociétés » as an explicit list of activity codes (owner request, 26 Dec. 2026): every activity except the
// companies without an activity of their own to equip, insure or advise — holdings (64.2), fund management (66.3), property
// rental companies such as SCI (68.2) and group head offices (70.10).
export const NO_OWN_ACTIVITY=Object.freeze(['64.2','66.3','68.2','70.10']);
export const EVERY_ACTIVITY:readonly string[]=Object.freeze(NO_OWN_ACTIVITY.reduce<string[]>((naf,c)=>without(naf,c),[...DIGITS]));
// The client only chose « toutes les sociétés » (no target with activity codes beside it).
const openOnly=(chosen:readonly {naf:readonly string[]}[])=>chosen.length>0&&chosen.every(t=>!t.naf.length);
/** The targets a watch profile keeps. The trial (migration 093) selects by the codes kept here: a profile whose only target
 *  had none brought no company at all, for the six trades that propose « toutes les sociétés ». With other targets beside it,
 *  nothing changes: the trial keeps the precise ones. */
export const storedTargets=(targets:readonly T[]):{key:string;naf:string[]}[]=>targets.map(t=>({key:t.key,naf:openOnly(targets)?[...EVERY_ACTIVITY]:t.naf}));
// The target a reclassified code belongs to, among the chosen ones — activityTarget's rule, and the targets that name the code.
function resolve(code:string,chosen:readonly T[]):{key:string;distance:boolean}|null{
 const distance=TABLE_RECLASS.secondary.naf.includes(code);
 const list=distance?TABLE_RECLASS.secondary.targets:TABLE_RECLASS.shop.targets;
 // Owner decision (26 Dec. 2026): a target that names the code itself (food shops: 10.71C, 10.71D) counts its bakeries.
 const key=list.find(k=>chosen.some(t=>t.key===k))??chosen.find(t=>!t.naf.length)?.key??(distance?null:chosen.find(t=>t.naf.includes(code))?.key)??null;
 return key?{key,distance}:null;
}

// A list that matches no activity code (an empty list means « no filter » to watch_preview).
export const NO_CODE='none';
/** part 'all': every chosen target; 'priority': the chosen targets of priority 1 — never distance selling. [] = no filter. */
export function previewNaf(trade:Trade,keys:readonly string[],part:'all'|'priority'):string[]{
 const s=new Set(keys),chosen=trade.targets.filter(t=>s.has(t.key));
 const subset=part==='all'?chosen:chosen.filter(t=>t.priority===1);
 const codes=[...TABLE_RECLASS.shop.naf,...TABLE_RECLASS.secondary.naf];
 const include=(code:string)=>{const r=resolve(code,chosen);return !!r&&subset.some(t=>t.key===r.key)&&!(part==='priority'&&r.distance)};
 const open=subset.some(t=>!t.naf.length),only=openOnly(chosen);
 // Only « toutes les sociétés »: the count shows what the trial can bring, the same list.
 if(only&&part==='all')return [...EVERY_ACTIVITY];
 if(open&&codes.every(include))return [];
 let naf=only?[...EVERY_ACTIVITY]:open?[...DIVISIONS]:[...new Set(subset.flatMap(t=>t.naf))];
 for(const c of codes)naf=without(naf,c);
 for(const c of codes)if(include(c))naf.push(c);
 return naf.length?[...new Set(naf)]:[NO_CODE];
}
