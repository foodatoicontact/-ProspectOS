// « Trouver le numéro » (owner decision, 21 Dec. 2026: « le plus simple pour un utilisateur »). ProspectOS stores no phone
// number: this only builds a Google Maps SEARCH link (company name + commune) that the person opens in their own browser.
// Nothing is fetched, read or stored server-side; no person's name ever goes into the query (company and commune only).
const clean=(s:string|null|undefined)=>(s??'').replace(/\s+/g,' ').trim();

export const FIND_PHONE_TEXT={
 fr:{label:'Trouver le numéro',hint:'Ouvre Google Maps sur cette entreprise : le numéro du standard y figure souvent.'},
 en:{label:'Find the phone number',hint:'Opens Google Maps on this company: the switchboard number is often listed there.'},
} as const;

export function mapsSearchUrl(company:string|null|undefined,city:string|null|undefined):string|null{
 const name=clean(company);
 if(!name||name==='—')return null;
 const q=clean(`${name} ${clean(city)}`);
 return `https://www.google.com/maps/search/?api=1&query=${encodeURIComponent(q)}`;
}
