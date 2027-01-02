// « Votre entreprise », asked once before the watch is paid (owner decision, 28 Dec. 2026): its name and its SIREN are written on
// the invoice. Pure: the page and the server apply the same rules.
import {z} from 'zod';
import {sirenValid as keyValid} from './bodacc-seller.ts';

// What a person types: spaces, dots, the 14 digits of a SIRET (its first nine are the SIREN) or a VAT number (its last nine).
export function sirenTyped(raw:string):string{
 const d=raw.replace(/\D/g,'');
 return d.length===14?d.slice(0,9):d.length===11&&/^\s*fr/i.test(raw)?d.slice(2):d;
}
// « 000000000 » has a valid key and names nobody.
export const sirenValid=(siren:string)=>keyValid(siren)&&!/^0+$/.test(siren);
export const sirenShown=(siren:string)=>siren.replace(/(\d{3})(?=\d)/g,'$1 ');
// One line, no control character: this text goes on an invoice.
export const companyName=(raw:string)=>raw.normalize('NFC').replace(/[\p{Cc}\p{Cf}\p{Zl}\p{Zp}]/gu,' ').replace(/\s+/g,' ').trim();
export const COMPANY_NAME_MAX=120;
export const CompanyBody=z.object({
 siren:z.string().refine(sirenValid),
 name:z.string().max(300).transform(companyName).refine(n=>n.length>=2&&n.length<=COMPANY_NAME_MAX&&/[\p{L}\p{N}]/u.test(n)),
}).strict();
export type Company={siren:string;name:string};
// FOUND: the register names it, the customer confirms. UNKNOWN: too recent, or its entry is not public. SILENT: no answer in time.
// In the last two cases the customer writes the name: the payment is never held back by the register.
export type CompanyAnswer={status:'FOUND';siren:string;name:string;city:string|null}|{status:'UNKNOWN'}|{status:'SILENT'};
