// What the signed-in person's organization has of the watch: already theirs, sold online here, or neither. null while it is read, so that no
// screen offers it to someone who already pays for it; not read: 'none', the screen says what it said before.
import {useEffect,useState} from 'react';
export type WatchState='none'|'online'|'mine';
type Api=(path:string)=>Promise<any>;
// The signed-in application lends its reader once (OpenFromAddress): the account's offers, drawn by a component shared with the public
// pages, ask it only when they open. On a public page nobody lends one, and nothing is asked.
let lent:Api|undefined;
export const lendWatchApi=(api:Api)=>{lent=api;return()=>{if(lent===api)lent=undefined}};
export const useAppWatch=()=>useWatchState(lent);
export const useWatchState=(api?:Api):WatchState|null=>useWatch(api)?.state??null;
type Watch={status:string;cancel_at_period_end?:boolean;current_period_end?:string|null}|null|undefined;
export type WatchRead={state:WatchState;open:boolean;noProject:boolean};
// open: the watch is paid, so the daily work stays open after the trial (owner decision, 28 Dec. 2026; the rule of the database,
// watch_in_force, migration 097). An unpaid watch is still « mine », not open; one that has ended is neither.
// noProject, read only when asked and open: nothing to work on in the application, its lists are on « Votre veille ».
export function useWatch(api?:Api,withProjects=false):WatchRead|null{
 const [read,setRead]=useState<WatchRead|null>(api?null:NONE);
 useEffect(()=>{if(!api)return;let on=true;
  readWatch(api,withProjects).then(r=>{if(on)setRead(r)});return()=>{on=false}},[]);// eslint-disable-line react-hooks/exhaustive-deps
 return read;
}
const NONE:WatchRead={state:'none',open:false,noProject:false};
export async function readWatch(api:Api,withProjects=false):Promise<WatchRead>{
 const d=await api('watch').catch(()=>null);if(!d)return NONE;
 const open=watchPaid(d.watch),state=open||d.watch?.status==='PAST_DUE'?'mine':d.offers?.month?'online':'none';
 const projects=open&&withProjects?await api('projects').catch(()=>null):null;
 return {state,open,noProject:Array.isArray(projects)&&!projects.length};
}
export const watchPaid=(w:Watch,now=Date.now())=>
 !!w&&w.status==='ACTIVE'&&!(w.cancel_at_period_end&&!!w.current_period_end&&Date.parse(w.current_period_end)<=now);
