// Owner request (26 Dec. 2026): « les fiches sans SIREN disparaissent des démos, et portent « Entreprise à identifier » ailleurs, sans
// bouton de contact ». One label, used by every screen, export and e-mail.
export const TO_IDENTIFY={fr:'Entreprise à identifier',en:'Company to identify'} as const;
export const hasSiren=(p:{siren?:unknown}|null|undefined)=>typeof p?.siren==='string'&&/^\d{9}$/.test(p.siren);
