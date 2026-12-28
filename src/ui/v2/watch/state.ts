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
export function useWatchState(api?:Api):WatchState|null{
 const [state,setState]=useState<WatchState|null>(api?null:'none');
 useEffect(()=>{if(!api)return;let on=true;const set=(w:WatchState)=>{if(on)setState(w)};
  api('watch').then(d=>set(d.watch&&d.watch.status!=='CANCELED'?'mine':d.offers?.month?'online':'none')).catch(()=>set('none'));return()=>{on=false}},[]);// eslint-disable-line react-hooks/exhaustive-deps
 return state;
}
