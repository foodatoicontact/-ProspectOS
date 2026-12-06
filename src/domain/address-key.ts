// The fingerprint of a company's head-office address (migration 073, owner decision of 6 Dec. 2026: « adresse en
// empreinte »). The BODACC notice gives the address of the head office; only its SHA-256 fingerprint is stored, never the
// address. It is used for one thing: counting how many companies settled at the same address in 30 days — 5 or more
// (threshold measured on the BODACC, 6 Dec. 2026) marks a move as « domiciliation probable », which lowers its score and
// never excludes it. Pure.
import {createHash} from 'node:crypto';
const fold=(s:string)=>s.normalize('NFD').replace(/[̀-ͯ]/g,'').toLowerCase().replace(/[^a-z0-9 ]+/g,' ').replace(/\s+/g,' ').trim();
const str=(v:unknown)=>typeof v==='string'||typeof v==='number'?String(v):'';
// Same normalization as the measure: number, repetition index, type and name of the street, then the postal code.
export function addressKey(address:unknown):string|null{
 if(!address||typeof address!=='object')return null;
 const a=address as Record<string,unknown>;
 const street=fold(['numeroVoie','indiceRepetition','typeVoie','nomVoie'].map(k=>str(a[k])).join(' '));
 const cp=str(a.codePostal).trim();
 if(!street||!/^\d{5}$/.test(cp))return null;
 return createHash('sha256').update(`prospectos-address-v1|${street}|${cp}`).digest('hex');
}
// The threshold (owner decision, 6 Dec. 2026): 5 companies or more at the same address in 30 days.
export const DOMICILIATION_THRESHOLD=5;
