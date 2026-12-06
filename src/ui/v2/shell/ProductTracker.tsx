'use client';
// Product measurement in the signed-in v2 app (src/analytics/product-events.ts). Renders nothing. It reports a record
// opened and the veille opened from the screen it is given; and, from one click listener on the page (capture phase, so
// every screen is covered without wiring each one), a click on an element marked data-product-event (« Préparer le
// message », and the contact sheet's actions of PR B1) and an official BODACC notice opened from any link. Fire and forget: a failure is ignored.
import {useEffect,useMemo,useRef} from 'react';
import {createProductTracker,PRODUCT_EVENT_ATTRIBUTE} from '../../../analytics/product-events.ts';

type Api=(path:string,method?:string,body?:unknown)=>Promise<unknown>;
export function ProductTracker({api,projectId,view,recordId,listSize=0}:{api:Api;projectId:string;view:string;recordId:string|null;listSize?:number}){
 const apiRef=useRef(api);apiRef.current=api;
 const projectRef=useRef(projectId);projectRef.current=projectId;
 const tracker=useMemo(()=>createProductTracker((kind,project)=>{try{void Promise.resolve(apiRef.current('product-events','POST',{kind,project_id:project})).catch(()=>{})}catch{}}),[]);
 useEffect(()=>{if(view==='prospects'&&recordId)tracker.recordOpened(projectId,recordId)},[tracker,projectId,view,recordId]);
 useEffect(()=>{tracker.view(projectId,view)},[tracker,projectId,view]);
 // Étape 1: the list shown with at least one record, once per project (the first one of the account is what the cockpit reads).
 useEffect(()=>{tracker.listShown(projectId,view,listSize)},[tracker,projectId,view,listSize]);
 useEffect(()=>{
  const onClick=(e:MouseEvent)=>{
   if(e.type==='auxclick'&&e.button!==1)return; // a middle click opens the link; a right click does not
   const el=e.target instanceof Element?e.target:null;if(!el)return;
   const marked=el.closest(`[${PRODUCT_EVENT_ATTRIBUTE}]`);
   const marker=marked?.getAttribute(PRODUCT_EVENT_ATTRIBUTE);
   if(marked&&e.type==='click'&&marker==='message_prepare_clicked'&&!(marked as HTMLButtonElement).disabled)tracker.prepareClicked(projectRef.current);
   // PR B1: the contact sheet, a LinkedIn search, a letter copied or printed (a link also counts on a middle click).
   else if(marked&&marker!=='message_prepare_clicked'&&(e.type==='click'||marked.tagName==='A')&&!(marked as HTMLButtonElement).disabled)tracker.clicked(projectRef.current,marker);
   const a=el.closest('a[href]');if(a)tracker.linkClicked(projectRef.current,a.getAttribute('href'));
  };
  document.addEventListener('click',onClick,true);document.addEventListener('auxclick',onClick,true);
  return()=>{document.removeEventListener('click',onClick,true);document.removeEventListener('auxclick',onClick,true)};
 },[tracker]);
 return null;
}
