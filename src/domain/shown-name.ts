// The name a company is shown under (owner decision, 23 Dec. 2026): « Nom : registre (SIREN) uniquement. Sinon, l'adresse du
// site et « Entreprise à identifier ». Jamais le titre d'une page. Prospects existants avec un mauvais nom : corrige
// l'affichage, sans modifier la base. » Display only: the stored name is never written over.
import {getDomain} from 'tldts';
import {isDirectorySite} from '../discovery/legal-notice.ts';
import {isKnownAggregatorHost} from '../discovery/candidate-quality.ts';
import {TO_IDENTIFY,hasSiren} from './to-identify.ts';

// A page under one of these is the company's own site (« martin.business.site »), unlike a page of a directory.
const HOSTED=['wixsite.com','business.site'];
const hostOf=(website:string|null|undefined)=>{try{const w=(website??'').trim();return w?new URL(/^https?:\/\//i.test(w)?w:`https://${w}`).hostname.toLowerCase().replace(/^www\./,''):null}catch{return null}};

// The address of the company's own site, without « https:// » nor « www. »; null for a directory, a register, a social network.
export function ownSite(website:string|null|undefined):string|null{
 const host=hostOf(website);if(!host||!getDomain(host))return null;
 if(HOSTED.some(h=>host.endsWith(`.${h}`)))return host;
 return isDirectorySite(host)||isKnownAggregatorHost(host)?null:host;
}
export function shownName(p:{name:string;website?:string|null;siren?:string|null},registerName?:string|null):string{
 // A company identified whose register name was not read yet keeps its name: it is a known company, never « à identifier ».
 if(hasSiren(p))return registerName?.trim()||p.name;
 return ownSite(p.website)??TO_IDENTIFY.fr;
}
