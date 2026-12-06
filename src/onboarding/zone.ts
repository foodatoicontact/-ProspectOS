// The default zone of C1 (owner decision, 6 Dec. 2026): the client's department + the communes whose centre lies within
// 30 km of one of its establishments. Communes come from geo.api.gouv.fr (official, fixed host); the zone is saved as
// 'département|nom plié' pairs, the form the database compares (prospectos_private.fold_commune, migration 072).
export const ZONE_RADIUS_KM=30;
export const GEO_COMMUNES=(dep:string)=>`https://geo.api.gouv.fr/departements/${encodeURIComponent(dep)}/communes?fields=nom,codeDepartement,centre&format=json`;
export const foldCommune=(s:string)=>s.normalize('NFD').replace(/[̀-ͯ]/g,'').toLowerCase().replace(/[^a-z0-9]+/g,' ').trim();
export type Point={lat:number;lon:number};
export function km(a:Point,b:Point):number{
 const r=(x:number)=>x*Math.PI/180,R=6371;
 const h=Math.sin(r(b.lat-a.lat)/2)**2+Math.cos(r(a.lat))*Math.cos(r(b.lat))*Math.sin(r(b.lon-a.lon)/2)**2;
 return 2*R*Math.asin(Math.sqrt(h));
}
export type Commune={nom:string;codeDepartement:string;centre?:{coordinates:[number,number]}|null};
// Pure: the communes of the given lists within the radius of any centre.
export function communesWithin(communes:Commune[],centres:Point[],radius=ZONE_RADIUS_KM):string[]{
 const out=new Set<string>();
 for(const c of communes){const xy=c.centre?.coordinates;if(!xy)continue;
  if(centres.some(p=>km(p,{lat:xy[1],lon:xy[0]})<=radius))out.add(`${c.codeDepartement}|${foldCommune(c.nom)}`)}
 return [...out].sort();
}
