// What the visitor has chosen on the homepage: a region, and one of its departments or the whole of it ('' ). Words of
// src/home/map-regions.ts; one list for both choices (HomeV2.tsx, NoticesMap.tsx): the departments of the region on
// display, then the other regions open to sale, then the others under « Bientôt ».
import type {Locale} from '../../../i18n/locale.ts';
import {MAP_REGIONS,mapRegion,regionOpen,type MapRegion} from '../../../home/map-regions.ts';

export const zoneName=(region:MapRegion,code:string)=>region.departments.find(d=>d[0]===code)?.[1]??region.name;
export const inZone=(region:MapRegion,code:string,locale:Locale)=>locale==='en'?`in ${zoneName(region,code)}`:region.departments.find(d=>d[0]===code)?.[2]??region.in;
export const wholeOf=(region:MapRegion,locale:Locale)=>locale==='en'?`All of ${region.name}`:region.all;

const REGION='region:';
export const zoneValue=(region:MapRegion,zone:string)=>zone||REGION+region.slug;
// The choice made in the list, or null for an unknown value.
export function zoneChoice(value:string,region:MapRegion):{region:MapRegion;zone:string}|null{
 if(!value.startsWith(REGION))return region.departments.some(d=>d[0]===value)?{region,zone:value}:null;
 const r=mapRegion(value.slice(REGION.length));return r&&{region:r,zone:''};
}
export type ZoneGroup={label:string;options:{value:string;label:string}[]};
export function zoneGroups(region:MapRegion,locale:Locale,words:{others:string;soon:string}):ZoneGroup[]{
 const option=(r:MapRegion)=>({value:REGION+r.slug,label:r.name}),open=regionOpen(region);
 return [
  ...(open?[{label:region.name,options:[{value:REGION+region.slug,label:wholeOf(region,locale)},...region.departments.map(d=>({value:d[0],label:`${d[1]} (${d[0]})`}))]}]:[]),
  {label:words.others,options:MAP_REGIONS.filter(r=>regionOpen(r)&&(r!==region||!open)).map(option)},
  {label:words.soon,options:MAP_REGIONS.filter(r=>!regionOpen(r)).map(option)},
 ].filter(g=>g.options.length);
}
