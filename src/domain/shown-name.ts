// The name a company is shown under (owner decision, 23 Dec. 2026): « Nom : registre (SIREN) uniquement. Sinon, l'adresse du
// site et « Entreprise à identifier ». Jamais le titre d'une page. Prospects existants avec un mauvais nom : corrige
// l'affichage, sans modifier la base. » Display only: the stored name is never written over.
import {getDomain} from 'tldts';
import {isDirectorySite} from '../discovery/legal-notice.ts';
import {isKnownAggregatorHost} from '../discovery/candidate-quality.ts';
import {TO_IDENTIFY,hasSiren} from './to-identify.ts';

// A page under one of these is the company's own site (« martin.business.site »), unlike a page of a directory.
const HOSTED=['wixsite.com','business.site'];
// Places that speak of many companies, seen or well known in France: numbers and maps, bookings, reviews, trades, link pages,
// social networks, press. Their address is never the name of the company they speak of. Kept here: these lists of the search
// (legal-notice.ts, candidate-quality.ts) decide what is read, not what is shown.
const ELSEWHERE=['118712.fr','118000.fr','118218.fr','mappy.com','waze.com','apple.com','bing.com','openstreetmap.org','foursquare.com','cylex-locale.fr','cylex.fr','hoodspot.fr','europages.fr','europages.com','telephone.city','justacote.com',
 'planity.com','treatwell.fr','booking.com','airbnb.fr','airbnb.com','thefork.fr','thefork.com','lafourchette.com','restaurantguru.com','petitfute.com','michelin.com','gaultmillau.com','ubereats.com','avis-verifies.com','trustpilot.fr',
 'houzz.fr','travaux.com','habitatpresto.com','starofservice.com','malt.fr','allovoisins.com','indeed.com','indeed.fr','welcometothejungle.com','hellowork.com','glassdoor.fr','francetravail.fr',
 'linktr.ee','linkin.bio','beacons.ai','x.com','twitter.com','tiktok.com','youtube.com','pinterest.fr','pinterest.com','threads.net',
 'actu.fr','ouest-france.fr','leparisien.fr','lemonde.fr','lesechos.fr','20minutes.fr','sudouest.fr','ladepeche.fr','lavoixdunord.fr','ledauphine.com','leprogres.fr','nicematin.com','laprovence.com','midilibre.fr','lamontagne.fr','estrepublicain.fr','dna.fr','letelegramme.fr','bfmtv.com','francebleu.fr','francetvinfo.fr','rubypayeur.com','societeinfo.com','ellisphere.com','easybourse.com','net1901.org','bodacc.com'];
const hostOf=(website:string|null|undefined)=>{try{const w=(website??'').trim();return w?new URL(/^https?:\/\//i.test(w)?w:`https://${w}`).hostname.toLowerCase().replace(/^www\./,''):null}catch{return null}};

// The address of the company's own site, without « https:// » nor « www. »; null for a directory, a register, a social network.
export function ownSite(website:string|null|undefined):string|null{
 const host=hostOf(website);if(!host||!getDomain(host))return null;
 if(HOSTED.some(h=>host.endsWith(`.${h}`)))return host;
 return isDirectorySite(host)||isKnownAggregatorHost(host)||ELSEWHERE.some(h=>host===h||host.endsWith(`.${h}`))?null:host;
}
export function shownName(p:{name:string;website?:string|null;siren?:string|null},registerName?:string|null):string{
 // A company identified whose register name was not read yet keeps its name: it is a known company, never « à identifier ».
 if(hasSiren(p))return registerName?.trim()||p.name;
 return ownSite(p.website)??TO_IDENTIFY.fr;
}
