// Outreach workflow (O1): GENERATE → DRAFT → (SAVE)* → APPROVED → COPY → USED, or DISCARDED. A person approves the text
// before it can be copied; an approved text is locked (database: migration 027). Copying a message marks it USED and
// never changes the prospect's status — "Contacté" stays a separate human decision.
export const OUTREACH_TRANSITIONS={SAVE:['DRAFT'],APPROVED:['DRAFT'],USED:['APPROVED'],DISCARDED:['DRAFT','APPROVED']} as const;
export type OutreachAction=keyof typeof OUTREACH_TRANSITIONS;
export const isOutreachAction=(v:unknown):v is OutreachAction=>typeof v==='string'&&Object.hasOwn(OUTREACH_TRANSITIONS,v);
// The statuses a message must currently have for this action to apply.
export const allowedFrom=(action:OutreachAction):string[]=>[...OUTREACH_TRANSITIONS[action]];
// Only saving and approving may carry a new text.
export const carriesContent=(action:OutreachAction)=>action==='SAVE'||action==='APPROVED';
// Migration 029: approving or copying a message whose cited public content or signal is no longer VERIFIED is refused by
// the database (token outreach_source_not_verified). The API answers 409 with this code and sentence; the message is left
// as it was — never regenerated, and no source is re-verified on the user's behalf.
export const SOURCE_NOT_VERIFIED={code:'OUTREACH_SOURCE_NOT_VERIFIED',error:'Une source utilisée par ce message n’est plus vérifiée. Régénérez le message avant de l’approuver ou de le copier.'} as const;
export const isSourceNotVerified=(e:unknown):boolean=>/\boutreach_source_not_verified\b/.test(String((e as {message?:unknown}|null|undefined)?.message??''));
// Owner rule (5 Dec. 2026, migration 063): a company the register marks as opposed to prospecting gets no message — the
// database refuses to create, approve or copy one (token registry_opposition); the API answers 409 with this sentence.
export const REGISTRY_OPPOSITION={code:'REGISTRY_OPPOSITION',error:'Cette entreprise a déclaré au registre son opposition à la prospection : aucun message ne peut être préparé.'} as const;
export const isRegistryOpposition=(e:unknown):boolean=>/\bregistry_opposition\b/.test(String((e as {message?:unknown}|null|undefined)?.message??''));
// Owner decision (5 Dec. 2026, PR D1): a record without a SIREN is a company nobody identified in the registers — its
// opposition to prospecting cannot be checked, so no message is prepared, approved or copied until it is identified (D2).
export const UNIDENTIFIED_COMPANY={code:'UNIDENTIFIED_COMPANY',error:'Entreprise non identifiée : opposition à la prospection non vérifiée. Aucun message ne peut être préparé tant que son SIREN n’est pas connu.'} as const;
export const isIdentifiedCompany=(p:{siren?:unknown}|null|undefined)=>typeof p?.siren==='string'&&/^\d{9}$/.test(p.siren);
