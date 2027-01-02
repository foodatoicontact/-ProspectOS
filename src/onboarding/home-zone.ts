// Owner request (28 Dec. 2026): the zone chosen on the homepage is taken over by the trial, like the trade (home-trade.ts), and someone
// who leaves before the end finds « Votre cible » again. It travels in the address (?zone=31, or a region: ?zone=occitanie), through
// the confirmation e-mail included. Only a department or a region of the list the caller gives counts. Pure, no list imported here.
import {HOME_TRADE_PARAM,homeTradeQuery,withHomeTrade} from './home-trade.ts';
export const HOME_ZONE_PARAM='zone';
const SHAPE=/^(?:\d{2}|2[AB]|[a-z][a-z-]{2,39})$/;
const once=(search:string,name:string)=>{const v=new URLSearchParams(search).getAll(name);return v.length===1?v[0]!:null};
type Region={slug:string;name:string;in:string;departments:readonly (readonly [string,string,string])[]};
export type HomePlace<R extends Region>={region:R;zone:string};
// A department (its code) or a whole region (its slug, `zone` empty), only when it is in `regions`.
export function homePlaceFrom<R extends Region>(search:string,regions:readonly R[]):HomePlace<R>|null{
 const v=once(search,HOME_ZONE_PARAM);if(!v)return null;
 for(const region of regions){if(region.slug===v)return {region,zone:''};if(region.departments.some(d=>d[0]===v))return {region,zone:v}}
 return null;
}
export const homeZoneValue=(p:HomePlace<Region>)=>p.zone||p.region.slug;
// The same address with this zone, or without any (null). Every other part of the address is left as it is.
export function withHomeZone(href:string,value:string|null):string{
 const u=new URL(href);u.searchParams.delete(HOME_ZONE_PARAM);if(value&&SHAPE.test(value))u.searchParams.set(HOME_ZONE_PARAM,value);return u.toString();
}
// Signed out, or another project: the choices made for the first target leave the address.
export const withoutHomeChoice=(href:string)=>withHomeZone(withHomeTrade(href,null),null);
export function homeZoneQuery(search:string):string{const v=once(search,HOME_ZONE_PARAM);return v&&SHAPE.test(v)?`?${HOME_ZONE_PARAM}=${v}`:''}
// What « Votre cible » starts with: the departments of the choice, and its words (« Nous cherchons en Haute-Garonne »).
export function homeZoneOf(p:HomePlace<Region>|null){
 if(!p)return null;const d=p.region.departments.find(x=>x[0]===p.zone);
 return {name:d?.[1]??p.region.name,departments:d?[d[0]]:p.region.departments.map(x=>x[0]),communes:[] as string[],postal_codes:[] as string[],radius_km:0,centre_label:null,label:d?.[2]??p.region.in};
}
// Kept with the ACCOUNT, never in the browser: the two choices, as they are in the address. They are looked up in the lists again
// each time they are used; a target that was saved always wins. { home_trade:null, home_zone:null } forgets them.
export type HomeChoice={trade:string|null;zone:string|null};
export const NO_CHOICE:HomeChoice={trade:null,zone:null};
const value=(q:string)=>q.split('=')[1]??null;
export const homeChoiceFrom=(search:string):HomeChoice=>({trade:value(homeTradeQuery(search)),zone:value(homeZoneQuery(search))});
export const homeChoiceData=(c:HomeChoice)=>({home_trade:c.trade,home_zone:c.zone});
export const signupChoiceData=(search:string)=>{const c=homeChoiceFrom(search);return c.trade||c.zone?homeChoiceData(c):{}};
export function rememberedChoice(meta:unknown):HomeChoice{
 const m=(meta??{}) as Record<string,unknown>,s=(k:string)=>typeof m[k]==='string'?m[k] as string:'';
 return homeChoiceFrom(`?${new URLSearchParams({[HOME_TRADE_PARAM]:s('home_trade'),[HOME_ZONE_PARAM]:s('home_zone')})}`);
}
