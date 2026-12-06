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
export type Commune={nom:string;code?:string;codeDepartement:string;codesPostaux?:string[];centre?:{coordinates:[number,number]}|null};
// C1-bis (owner decision, 6 Dec. 2026): Paris, Lyon and Marseille are one commune each, but 30 km from a client in Seine-et-
// Marne reaches the east of Paris, not all of it. These three cities are taken by municipal arrondissement — each kept when
// its own centre lies within the radius — and compared by postal code (the BODACC gives one for every notice).
export const SPLIT_CITIES:Readonly<Record<string,string>>=Object.freeze({'75056':'paris','69123':'lyon','13055':'marseille'});
const split=(c:Commune)=>(c.code&&SPLIT_CITIES[c.code])||(['75|paris','69|lyon','13|marseille'].includes(`${c.codeDepartement}|${foldCommune(c.nom)}`));
const within=(c:Commune,centres:Point[],radius:number)=>{const xy=c.centre?.coordinates;return !!xy&&centres.some(p=>km(p,{lat:xy[1],lon:xy[0]})<=radius)};
// Pure: the communes within the radius of any centre ('dep|nom plié'), and the postal codes of the arrondissements of Paris,
// Lyon and Marseille within it.
export function communesWithin(communes:Commune[],centres:Point[],radius=ZONE_RADIUS_KM,arrondissements:Commune[]=[]):{communes:string[];postal_codes:string[]}{
 const out=new Set<string>(),cps=new Set<string>();
 for(const c of communes)if(!split(c)&&within(c,centres,radius))out.add(`${c.codeDepartement}|${foldCommune(c.nom)}`);
 for(const a of arrondissements)if(within(a,centres,radius))for(const cp of a.codesPostaux??[])if(/^\d{5}$/.test(cp))cps.add(cp);
 return {communes:[...out].sort(),postal_codes:[...cps].sort()};
}
