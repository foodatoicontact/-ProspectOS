// Owner decision (12 Dec. 2026, audit of the « Pourquoi cette recommandation ? » panel): a project with a watch profile
// (C1, migration 072) is judged on THE PROFILE'S zone — always, whatever locations an older target (icps) may still hold —
// the zone the automatic verification checks (src/autoverify/rules.ts inZone, migration 080). Before this, the engine read
// the zone from icps only, where a profile writes three labels and no place: every place was « non établie » next to a
// « Dans votre zone · Vérifié » proof.
//
// Two sources, in this order, for each signal:
//  1. the zone proof of the notice itself: a VERIFIED proof quoting the signal's link and saying « … — dans la zone
//     enregistrée du projet. » — the database compared the notice's own address to the profile's zone: in the zone, with
//     the address it quotes as the place (« Paris 1er »);
//  2. otherwise the signal's structured place against the profile's zone: in the zone → MATCH; a place precise enough and
//     outside → MISMATCH; anything else → UNKNOWN (never presumed in the zone).
// The engine stays free of any French administrative level (tests/geo-model.test.ts): this France adapter gives it a
// generic zone and one verdict per signal.
import type {IcpZone,NbaSignal,SignalGeo} from './engine.ts';
import {isGeoPlace,geoPlace,placeLabel,type GeoPlace} from '../geo/model.ts';
import {frPlacesFromLegacyLocation} from '../geo/fr.ts';
import {inZone,zoneProofPlace,type ProfileZone} from '../autoverify/rules.ts';

// Owner decision (12 Dec. 2026): the recommendations of a project with a watch profile are re-stated under their own
// version. The fingerprint is « version:action:driver », so without a new version the 26 rows of the Seine-et-Marne demo
// were kept « unchanged » with their old reasons (« votre cible ne définit pas de zone exploitable »).
// v1.6 (A, owner decision of 12 Dec. 2026): a head-office move to a group's or a domiciliation's address goes to « à
// surveiller » (src/nba/address-flags.ts) — the same projects, re-stated under a new version.
export const PROFILE_ZONE_VERSION='nba-v1.6-2026-12';

export const PROFILE_ZONE_LABEL='votre zone';
export type ProfileGeo={zone:IcpZone;geo:(s:NbaSignal)=>SignalGeo};

// The signal's structured places (as src/nba/engine.ts signalPlaces reads them).
function placesOf(s:NbaSignal):GeoPlace[]{
 const meta=s.raw_metadata&&typeof s.raw_metadata==='object'?s.raw_metadata as Record<string,unknown>:null;
 if(!meta)return [];
 if(Array.isArray(meta.geo))return meta.geo.filter(isGeoPlace).map(geoPlace);
 if(isGeoPlace(meta.geo))return [geoPlace(meta.geo)];
 if(meta.location&&typeof meta.location==='object')return frPlacesFromLegacyLocation(meta.location as Record<string,unknown>);
 return [];
}
const SPLIT_CITY=/^(paris|lyon|marseille)( \d+.*)?$/;
const depOfPostal=(cp:string)=>cp.startsWith('97')?cp.slice(0,3):cp.slice(0,2);
function placeVerdict(p:GeoPlace,z:ProfileZone):'in'|'out'|'unknown'{
 if(p.country!=='FR')return 'out';
 const dep=/^FR-(\w{2,3})$/.exec(p.admin_area_level_2??'')?.[1]??null;
 if(!dep)return 'unknown';
 const at={department:dep,commune:p.locality??null,postal_code:p.postal_code??null};
 if(inZone(z,at))return 'in';
 if(at.postal_code)return 'out';
 if(at.commune&&!SPLIT_CITY.test(at.commune))return 'out';
 // Only the department is known: outside only when the zone holds nothing at all in that department.
 const here=(z.communes??[]).some(c=>c.startsWith(`${dep}|`))||(z.postal_codes??[]).some(c=>depOfPostal(c)===dep);
 return here?'unknown':'out';
}

export function profileGeoOf(profile:ProfileZone,evidence:readonly {status?:string|null;source_url?:string|null;excerpt?:string|null}[]):ProfileGeo{
 const proven=new Map<string,string>();
 for(const e of evidence){
  if(e.status!=='VERIFIED'||!e.source_url||proven.has(e.source_url))continue;
  const place=zoneProofPlace(e.excerpt);if(place)proven.set(e.source_url,place);
 }
 const geo=(s:NbaSignal):SignalGeo=>{
  const proof=proven.get(s.source_url);
  if(proof)return {relevance:'MATCH',place:proof,reason:'in_scope'};
  const places=placesOf(s);
  const loc=s.raw_metadata&&typeof s.raw_metadata==='object'?(s.raw_metadata as Record<string,any>).location:null;
  const place=places[0]?placeLabel(places[0]):typeof loc?.text==='string'?loc.text:null;
  if(!places.length)return {relevance:'UNKNOWN',place,reason:'place_unknown'};
  const each=places.map(p=>placeVerdict(p,profile));
  if(each.every(x=>x==='in'))return {relevance:'MATCH',place,reason:'in_scope'};
  if(each.every(x=>x==='out'))return {relevance:'MISMATCH',place,reason:'outside_scope'};
  if(each.includes('in')&&each.includes('out'))return {relevance:'UNKNOWN',place,reason:'mixed_places'};
  return {relevance:'UNKNOWN',place,reason:'insufficient_precision'};
 };
 return {zone:{places:[],labels:[PROFILE_ZONE_LABEL]},geo};
}
