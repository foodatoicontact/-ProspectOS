'use client';
// The figures of the page, read once from our own route (app/api/public/carte). Without them the page still says everything
// it has to say: the lines that need a figure simply stay out.
import {useEffect,useState} from 'react';
import {sumNotices,type NoticesPayload} from '../../../home/notices-map.ts';

export type Notices={state:'loading'|'ready'|'failed';data:NoticesPayload|null};
export function useNotices():Notices{
 const [n,setN]=useState<Notices>({state:'loading',data:null});
 useEffect(()=>{let on=true;
  fetch('/api/public/carte').then(r=>r.ok?r.json() as Promise<NoticesPayload>:Promise.reject(Error(String(r.status))))
   .then(data=>{if(on)setN({state:'ready',data})},()=>{if(on)setN({state:'failed',data:null})});
  return ()=>{on=false}},[]);
 return n;
}
// Takeovers, new companies and moves of a zone ('' = the whole region) between two days of the window.
export function zoneCounts(p:NoticesPayload,zone:string,from:number,to:number):[number,number,number]{
 const n:[number,number,number]=[0,0,0];
 for(const key in p.towns)if(!zone||key.startsWith(`${zone}|`))for(const k of [0,1,2] as const)n[k]+=sumNotices(p.towns[key]!,from,to,k);
 return n;
}
