// Veille en libre-service: a company that refused prospecting never leaves with a list, nor stays in a list already sent
// (owner request, 25 Dec. 2026). Checked three times: when the list is prepared (Monday), when it is sent (« Valider
// l'envoi »), and each time it is opened or downloaded. These lists have no follow-up of their own: the company is left out.
import {exportable} from '../dedicated/prospectable.ts';
import type {ReadFacts,SendCheck} from '../server/opposition.ts';

export type WatchSendCheck=(sirens:string[])=>Promise<SendCheck>;
const NONE:SendCheck={refused:new Set(),unknown:new Set()};

// Monday: neither the refused ones nor those the register did not answer about. The latter stay candidates next Monday
// (each list looks two weeks back).
export async function sendableItems<T extends {siren:string}>(items:T[],check?:WatchSendCheck):Promise<{items:T[];refused:number;unchecked:number}>{
 const c=check&&items.length?await check(items.map(i=>i.siren)):NONE;
 return {items:items.filter(i=>!c.refused.has(i.siren)&&!c.unknown.has(i.siren)),refused:items.filter(i=>c.refused.has(i.siren)).length,unchecked:items.filter(i=>c.unknown.has(i.siren)).length};
}
// The lists of a screen, with the number of companies really shown. An unreadable register names nobody: the count of the
// preparation is kept and the list itself answers « réessayez » when it is opened.
export async function countedNow<T extends {items?:unknown}>(rows:T[],field:'item_count'|'count',read?:ReadFacts):Promise<T[]>{
 const of=(r:T)=>(Array.isArray(r.items)?r.items:[]) as {siren:string}[];
 if(!read||!rows.length)return rows;
 const kept=await exportable(rows.flatMap(of),read).then(k=>new Set(k.map(i=>i.siren))).catch(()=>null);
 return kept?rows.map(r=>{const items=of(r).filter(i=>kept.has(i.siren));return {...r,items,[field]:items.length}}):rows;
}
