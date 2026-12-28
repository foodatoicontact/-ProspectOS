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
export function useWatchState(api?:Api):WatchState|null{const read=useWatch(api);return read&&!read.failed?read.state:null}
// open: the daily work stays open after the trial because the watch is paid (owner decision, 28 Dec. 2026; the database's own answer,
// migration 102). unpaid: the last payment did not go through. noProject, read only when asked and open: nothing to work on in the
// application, its lists are on « Votre veille ». failed: not read, so nothing may be concluded.
export type WatchRead={state:WatchState;open:boolean;unpaid:boolean;noProject:boolean;failed:boolean};
const NONE:WatchRead={state:'none',open:false,unpaid:false,noProject:false,failed:false};
export function useWatch(api?:Api,withProjects=false):WatchRead|null{
 const [read,setRead]=useState<WatchRead|null>(api?null:NONE);
 useEffect(()=>{if(!api)return;let on=true;
  readWatch(api,withProjects,undefined,()=>on).then(r=>{if(on)setRead(r)});return()=>{on=false}},[]);// eslint-disable-line react-hooks/exhaustive-deps
 return read;
}
export async function readWatch(api:Api,withProjects=false,waits=[1000,3000],wanted=()=>true):Promise<WatchRead>{
 try{
  const d=await api('watch'),open=d.access_open===true,status=d.watch?.status;
  return {state:open||status==='ACTIVE'||status==='PAST_DUE'?'mine':d.offers?.month?'online':'none',open,unpaid:!open&&status==='PAST_DUE',
   noProject:open&&withProjects&&!(await api('projects')).length,failed:false};
 }catch{
  if(waits.length)await new Promise(r=>setTimeout(r,waits[0]));
  // A screen that has closed (signed out meanwhile) asks nothing more.
  return waits.length&&wanted()?readWatch(api,withProjects,waits.slice(1),wanted):{...NONE,failed:true};
 }
}
