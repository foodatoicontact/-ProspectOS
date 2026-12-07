// The activity codes sent to watch_preview for the counts of « Votre cible » — the same classification as the automatic
// verification (src/autoverify/rules.ts activityTarget), table v2 included (owner decisions, 7 Dec. 2026):
//  - a bakery-pastry shop (10.71C, 10.71D) counts in « boulangeries », else « commerces », else « toutes » — never in
//    « industrie » or « artisans », whose code prefixes cover it;
//  - distance selling (47.91A, 47.91B) is NEVER a priority target, for every trade, nettoyage and BTP included, even where
//    « bureaux » is a priority target: a priority target supposes premises that are almost certain, distance selling does
//    not. It counts in the secondary « bureaux / entrepôt » (the office target when chosen, else « toutes »), never in
//    « commerces » whose prefix 47 covers it.
// watch_preview matches by prefix (naf like p||'%'), so a covering prefix is split into its children minus the code.
import {TABLE_RECLASS,type Trade} from './target-table.ts';

const DIGITS='0123456789'.split(''),LETTERS='ABCDEFGHIJKLMNOPQRSTUVWXYZ'.split('');
const DIVISIONS=Array.from({length:99},(_,i)=>String(i+1).padStart(2,'0'));
// NAF codes: DD → DD.D → DD.DD → DD.DDL.
const children=(p:string)=>p.length===2?DIGITS.map(d=>`${p}.${d}`):p.length===4?DIGITS.map(d=>p+d):p.length===5?LETTERS.map(l=>p+l):[];
function without(prefixes:readonly string[],code:string):string[]{
 const out:string[]=[];
 for(const p of prefixes){
  if(!code.startsWith(p))out.push(p);
  else if(p!==code)out.push(...without(children(p),code));
 }
 return out;
}

type T=Trade['targets'][number];
// The target a reclassified code belongs to, among the chosen ones — exactly activityTarget's rule.
function resolve(code:string,chosen:readonly T[]):{key:string;distance:boolean}|null{
 const distance=TABLE_RECLASS.secondary.naf.includes(code);
 const list=distance?TABLE_RECLASS.secondary.targets:TABLE_RECLASS.shop.targets;
 const key=list.find(k=>chosen.some(t=>t.key===k))??chosen.find(t=>!t.naf.length)?.key??null;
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
 const open=subset.some(t=>!t.naf.length);
 if(open&&codes.every(include))return [];
 let naf=open?[...DIVISIONS]:[...new Set(subset.flatMap(t=>t.naf))];
 for(const c of codes)naf=without(naf,c);
 for(const c of codes)if(include(c))naf.push(c);
 return naf.length?[...new Set(naf)]:[NO_CODE];
}
