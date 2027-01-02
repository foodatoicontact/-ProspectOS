// A zone in words people use (owner request, 2 Jan. 2027: two regions, five regions or the whole of France). Several whole regions
// are named, never listed as twenty or a hundred department codes. One region keeps its codes (owner decision, 21 Dec. 2026). Pure.
import {CREATIONS_REGIONS} from '../domain/company-creations.ts';
import {DEPARTMENTS} from '../discovery/geo-fr.ts';
// How many departments a zone may hold: all of them. The database accepts 120 (migration 099).
export const ZONE_DEPARTMENTS_MAX=DEPARTMENTS.length;
const list=(xs:string[])=>xs.length<=1?(xs[0]??''):`${xs.slice(0,-1).join(', ')} et ${xs[xs.length-1]}`;
const codes=(ds:readonly string[])=>`dans ${ds.length>1?'les départements':'le département'} ${list([...ds])}`;
const MAINLAND=DEPARTMENTS.filter(d=>d.code.length===2).map(d=>d.code);
// « dans le département 31 », « dans les départements 31 et 81 », « en Île-de-France et en Occitanie », « dans toute la France ».
export function departmentsText(departments:readonly string[]):string{
 const set=new Set(departments);if(!set.size)return '';
 if(DEPARTMENTS.every(d=>set.has(d.code)))return 'dans toute la France';
 if(set.size===MAINLAND.length&&MAINLAND.every(d=>set.has(d)))return 'dans toute la France métropolitaine';
 const whole=CREATIONS_REGIONS.filter(r=>r.departments.every(d=>set.has(d.code)));if(whole.length<2)return codes(departments);
 const named=new Set(whole.flatMap(r=>r.departments.map(d=>d.code))),rest=departments.filter(d=>!named.has(d));
 return list([...whole.map(r=>r.in),...(rest.length?[codes(rest)]:[])]);
}
