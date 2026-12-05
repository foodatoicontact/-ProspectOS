// Owner decision (PR D1, 5 Dec. 2026): ProspectOS stores NO phone number and NO e-mail address of a prospect — not in an
// observation, an evidence excerpt, a search result or a contact channel. The site analysis may say « un numéro est
// publié sur le site » (with the page), never the number; « Afficher le téléphone » (PR B2) is the only way to see one,
// with its checks (opposition, sole trader, daily cap), and it keeps nothing.
// maskContacts is the single filter every text goes through before it is written; migration 065 applies the same
// patterns in the database (prospectos_private.mask_contacts), so a path that forgets this filter is masked anyway.
// The patterns mirror the SQL ones exactly (tests/contact-mask.test.ts pins both).
export const PHONE_MASK='[numéro masqué]' as const;
export const EMAIL_MASK='[e-mail masqué]' as const;
// French numbers: 0X XX XX XX XX, +33 X…, +33 (0)X…, 0033 X…, separators space . or -. Never inside a longer run of
// digits, letters or a hyphen (a SIRET, a UUID, an identifier), so registry numbers and identifiers stay intact.
export const PHONE_RE=/(?:\+33\s*(?:\(0\)\s*)?|(?<![0-9A-Za-z-])(?:0033\s*|0))[1-9](?:[ .-]?[0-9]{2}){4}(?![0-9])/g;
export const EMAIL_RE=/[A-Za-z0-9._%+-]+@[A-Za-z0-9-]+(?:\.[A-Za-z0-9-]+)+/g;
// Owner decision (5 Dec. 2026, PR WhatsApp, migration 066): a WhatsApp link that carries a number is a phone number —
// wa.me/33612345678, wa.me/+33…, wa.me/0612…, api.whatsapp.com/send?phone=…, whatsapp://send?phone=…, with or without
// the country code. The whole link is masked; a link without a number (wa.me/message/…) stays.
export const WHATSAPP_RE=/(?:https?:\/\/)?(?:www\.)?(?:wa\.me\/|(?:api\.whatsapp\.com\/send\/?|whatsapp:\/\/send\/?)\?(?:[^\s"'<>&]*&)*phone=)(?:\+|%2[Bb])?[0-9]{6,15}(?![0-9])/gi;

export function maskContacts(text:string):string;
export function maskContacts(text:string|null):string|null;
export function maskContacts(text:string|null|undefined):string|null|undefined;
export function maskContacts(text:string|null|undefined):string|null|undefined{
 if(typeof text!=='string'||!text)return text;
 return text.replace(WHATSAPP_RE,PHONE_MASK).replace(EMAIL_RE,EMAIL_MASK).replace(PHONE_RE,PHONE_MASK);
}
export const hasContactData=(text:string|null|undefined)=>typeof text==='string'&&(new RegExp(WHATSAPP_RE.source,'i').test(text)||new RegExp(PHONE_RE.source).test(text)||new RegExp(EMAIL_RE.source).test(text));

// Any JSON value (a provider payload, observation metadata): every string inside is masked, keys and shape kept.
export function maskContactsDeep<T>(value:T):T{
 if(typeof value==='string')return maskContacts(value) as T;
 if(Array.isArray(value))return value.map(maskContactsDeep) as T;
 if(value&&typeof value==='object'){const out:Record<string,unknown>={};for(const [k,v] of Object.entries(value as Record<string,unknown>))out[k]=maskContactsDeep(v);return out as T}
 return value;
}

// The observation type that says a page publishes a phone number, without the number (PR D1). PHONE_RAW is the former
// type, which carried the number: migration 065 turns every stored one into PHONE_PUBLISHED, masked.
export const PHONE_PUBLISHED='PHONE_PUBLISHED' as const;
export const PHONE_PUBLISHED_CLAIM='Un numéro de téléphone est publié sur le site (non enregistré : « Afficher le téléphone » le lit sur demande).';
export const isPhoneObservationType=(type:string)=>type===PHONE_PUBLISHED||type==='PHONE_RAW';

// Owner decision (5 Dec. 2026, PR D1): no « ICP » jargon in the interface. Texts written by earlier analyses are kept as
// stored and reworded where they are shown.
const PLAIN:[RegExp,string][]=[[/la règle ICP/g,'une règle de votre cible'],[/règle ICP/g,'règle de votre cible'],[/(C|c)ritères ICP/g,'$1ritères de votre cible'],
 [/(C|c)ritère ICP/g,'$1ritère de votre cible'],[/(de|à) l[’']ICP/g,'$1 votre cible'],[/votre ICP/g,'votre cible'],[/\bICP\b/g,'cible']];
export function plainWords(text:string):string{let out=text;for(const [re,by] of PLAIN)out=out.replace(re,by);return out}
