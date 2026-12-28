// Owner request (28 Dec. 2026): the department pages open the homepage map, already set on their department. The address says which
// one (/?departement=66#carte). Only a department of a region open on the map counts (the list is read, never copied): the button of
// the pages that wait for their region appears by itself the day it opens.
import {MAP_REGIONS,regionOpen,type MapRegion} from './map-regions.ts';
import {MAP_DEPARTMENT_PARAM} from '../onboarding/home-source.ts';

export const MAP_ANCHOR='carte';
export const mapPlace=(code:string):{region:MapRegion;zone:string}|null=>{
 const region=MAP_REGIONS.find(r=>regionOpen(r)&&r.departments.some(d=>d[0]===code));return region?{region,zone:code}:null;
};
export const mapHref=(code:string):string|null=>mapPlace(code)?`/?${MAP_DEPARTMENT_PARAM}=${code}#${MAP_ANCHOR}`:null;
// The place named by the address: once, and in the list; null otherwise.
export function mapPlaceFrom(search:string){
 const v=new URLSearchParams(search).getAll(MAP_DEPARTMENT_PARAM);return v.length===1?mapPlace(v[0]!):null;
}
