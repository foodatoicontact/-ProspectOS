'use client';
// « Voir la carte de la Haute-Garonne » at the very top of a department page (owner request, 28 Dec. 2026): it opens the
// homepage map, already set on this department (src/home/map-link.ts). A plain link, so it works before anything is loaded. Kept out of
// the extracts shown by the search engines (data-nosnippet), and the addresses of the map are not offered to them (nofollow).
import {useEffect,useRef} from 'react';
import {countPublic} from '../analytics/public-events.ts';
import {signedIn} from './signed-in.ts';

export function DepartmentMapButton({code,href,label}:{code:string;href:string;label:string}){
 useEffect(()=>{countPublic('dep_page_viewed',code)},[code]);
 // A double click is one visitor who clicks once.
 const last=useRef(0);
 const clicked=()=>{const now=Date.now();if(now-last.current<1000)return;last.current=now;countPublic(signedIn()?'dep_map_clicked_client':'dep_map_clicked',code)};
 return <div className="pos-public__first" data-nosnippet=""><a className="pos-pbtn pos-pbtn--primary pos-pbtn--lg" href={href} rel="nofollow" data-testid="department-map-button"
  onClick={clicked} onAuxClick={e=>{if(e.button===1)clicked()}}>{label}</a></div>;
}
