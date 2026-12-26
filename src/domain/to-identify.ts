// Owner request (26 Dec. 2026): « les fiches sans SIREN disparaissent des démos, et portent « Entreprise à identifier » ailleurs, sans
// bouton de contact ». One label, used by every screen, export and e-mail.
export const TO_IDENTIFY={fr:'Entreprise à identifier',en:'Company to identify'} as const;
export const hasSiren=(p:{siren?:unknown}|null|undefined)=>typeof p?.siren==='string'&&/^\d{9}$/.test(p.siren);
// Owner decision (26 Dec. 2026): the examples of the demo without an account do not exist, and say so on every record. Their sites
// are under « exemple-fictif.example » (src/domain/demo.ts) or « fixture.example » (the TEST search, src/discovery/providers/
// fixture.ts). « .example » is reserved for examples (RFC 2606): a real company never carries this label.
export const FICTIONAL={fr:'Exemple fictif',en:'Fictional example'} as const;
const under=(url:unknown,suffix:string)=>{try{return new URL(String(url)).hostname.toLowerCase().endsWith(suffix)}catch{return false}};
export const isExampleUrl=(url:unknown)=>under(url,'.exemple-fictif.example');// no page behind it: never shown as a link
export const isFictional=(p:{website?:unknown}|null|undefined)=>isExampleUrl(p?.website)||under(p?.website,'.fixture.example');
