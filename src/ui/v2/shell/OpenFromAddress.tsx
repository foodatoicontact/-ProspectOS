'use client';
// Opens what the address asks for, once, in the signed-in application (src/ui/v2/shell/address.ts): a screen, a part of the account
// or a project, coming from « Votre veille » or « Abonnement »; and someone who has just signed in from « Souscrire la veille » goes straight
// back there. Renders nothing. `ready`: the projects are read and the application has chosen its own first screen.
import {useEffect,useRef} from 'react';
import {lendWatchApi} from '../watch/state.ts';
import {comesFromWatch,placeFrom,type AppPlace} from './address.ts';
export function OpenFromAddress({api,ready,onOpen}:{api:(path:string)=>Promise<any>;ready:boolean;onOpen:(p:AppPlace)=>void}){
 const done=useRef(false),open=useRef(onOpen),read=useRef(api);
 useEffect(()=>{open.current=onOpen;read.current=api});
 useEffect(()=>lendWatchApi(path=>read.current(path)),[]);
 useEffect(()=>{if(comesFromWatch(window.location.search))window.location.replace('/veille')},[]);
 useEffect(()=>{
  if(!ready||done.current)return;
  const place=placeFrom(window.location.hash);if(!place){done.current=true;return}
  // After the application's own choice of a first screen, made in the same moment.
  const t=setTimeout(()=>{done.current=true;window.history.replaceState(null,'',window.location.pathname+window.location.search);open.current(place)},60);
  return()=>clearTimeout(t)},[ready]);
 return null;
}
