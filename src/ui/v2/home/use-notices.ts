'use client';
// The figures of the page, read from our own route (app/api/public/carte), one region at a time and once each. Without them the page still says everything
// it has to say: the lines that need a figure simply stay out.
import {useEffect,useRef,useState} from 'react';
import {HOME_REGION,regionOpen,type MapRegion} from '../../../home/map-regions.ts';
import {sumNotices,type NoticesPayload} from '../../../home/notices-map.ts';

export type Notices={state:'loading'|'ready'|'failed'|'soon';data:NoticesPayload|null};
const LOADING:Notices={state:'loading',data:null},SOON:Notices={state:'soon',data:null};
export function useNotices(region:MapRegion):Notices{
 const [n,setN]=useState<{slug:string;notices:Notices}>({slug:region.slug,notices:LOADING});
 const kept=useRef(new Map<string,Notices>());const open=regionOpen(region);
 useEffect(()=>{const slug=region.slug,had=kept.current.get(slug);if(!open||had){if(had)setN({slug,notices:had});return}let on=true;
  const done=(notices:Notices)=>{if(notices.data)kept.current.set(slug,notices);if(on)setN({slug,notices})};
  fetch(slug===HOME_REGION.slug?'/api/public/carte':`/api/public/carte/${slug}`).then(r=>r.ok?r.json() as Promise<NoticesPayload>:Promise.reject(Error(String(r.status))))
   .then(data=>done({state:'ready',data}),()=>done({state:'failed',data:null}));
  return ()=>{on=false}},[region,open]);
 // Never the figures of the region just left.
 return !open?SOON:n.slug===region.slug?n.notices:LOADING;
}
// Takeovers, new companies and moves of a zone ('' = the whole region) between two days of the window.
export function zoneCounts(p:NoticesPayload,zone:string,from:number,to:number):[number,number,number]{
 const n:[number,number,number]=[0,0,0];
 for(const key in p.towns)if(!zone||key.startsWith(`${zone}|`))for(const k of [0,1,2] as const)n[k]+=sumNotices(p.towns[key]!,from,to,k);
 return n;
}
