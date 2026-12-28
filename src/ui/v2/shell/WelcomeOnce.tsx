'use client';
// « Adresse confirmée. Bienvenue dans ProspectOS. » — said once (owner request, 27 Dec. 2026). The page keeps its notice from one
// screen to the next until it is closed; the welcome goes away as soon as the person leaves the first screen that showed it. Any
// other notice is untouched: some are set just before changing screen (« Votre cible est enregistrée. »). Renders nothing.
import {useLayoutEffect,useRef} from 'react';

// The screen the welcome was first shown on, kept while it is displayed; done: it was shown and must go.
export function welcomeStep(first:string|null,shown:boolean,view:string):{first:string|null;done:boolean}{
 if(!shown)return {first:null,done:false};
 return {first:first??view,done:first!==null&&first!==view};
}
export function WelcomeOnce({notice,welcome,view,onDone}:{notice:string;welcome:string;view:string;onDone:()=>void}){
 const first=useRef<string|null>(null),done=useRef(onDone);done.current=onDone;
 useLayoutEffect(()=>{const s=welcomeStep(first.current,notice===welcome,view);first.current=s.first;if(s.done)done.current()},[notice,welcome,view]);
 return null;
}
