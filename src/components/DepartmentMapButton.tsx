'use client';
// « Voir les dernières annonces en Haute-Garonne » at the very top of a department page (owner request, 28 Dec. 2026): it opens the
// homepage map, already set on this department (src/home/map-link.ts). A plain link, so it works before anything is loaded. Left out of
// the extracts of the search engines (data-nosnippet) and not followed by them: what they read of the page does not change.
import {useEffect} from 'react';
import {countPublic} from '../analytics/public-events.ts';

export function DepartmentMapButton({code,href,label}:{code:string;href:string;label:string}){
 useEffect(()=>{countPublic('dep_page_viewed',code)},[code]);
 const clicked=()=>countPublic('dep_map_clicked',code);
 return <div className="pos-public__first" data-nosnippet=""><a className="pos-pbtn pos-pbtn--primary pos-pbtn--lg" href={href} rel="nofollow" data-testid="department-map-button"
  onClick={clicked} onAuxClick={e=>{if(e.button===1)clicked()}}>{label}</a></div>;
}
