// A (owner decisions of 12 Dec. 2026) — domiciliation and the group rule on Today and in the morning recap.
// Migration 086 (public.address_flags) says, for an official notice, whether its address is
//   GROUP          a head-office move made the same day, to the same address, by other companies with the same start of
//                  name (« regroupement administratif de groupe »);
//   DOMICILIATION  5 companies or more settled at that address in 30 days (073, « domiciliation probable »).
// What the engine does with it (never an exclusion):
//   - a flagged head-office move goes to « à surveiller » (rule ADMIN_MOVE), its « Préparer le message » kept; its
//     « pourquoi maintenant » about new premises is replaced by the explanation — there are no new premises;
//   - any other flagged notice (a creation) keeps its section and its « pourquoi maintenant », with the explanation line,
//     at the end of its section.
export type AddressFlag='GROUP'|'DOMICILIATION';
export const ADDRESS_FLAGS:readonly AddressFlag[]=['GROUP','DOMICILIATION'];
export const isAddressFlag=(x:unknown):x is AddressFlag=>typeof x==='string'&&(ADDRESS_FLAGS as readonly string[]).includes(x);

export const ADDRESS_FLAG_SENTENCE:Record<AddressFlag,string>={
 DOMICILIATION:'Sa nouvelle adresse accueille beaucoup d’entreprises : probablement une domiciliation.',
 GROUP:'Regroupement administratif de groupe : plusieurs sociétés au nom proche ont transféré leur siège le même jour à la même adresse.',
};
// A creation is not a move: « sa nouvelle adresse » would be wrong.
export const CREATION_DOMICILIATION_SENTENCE='Son adresse accueille beaucoup d’entreprises : probablement une domiciliation.';

export function addressFlagSentence(flag:AddressFlag|null|undefined,isMove:boolean):string|null{
 if(!flag)return null;
 if(!isMove)return flag==='DOMICILIATION'?CREATION_DOMICILIATION_SENTENCE:null;
 return ADDRESS_FLAG_SENTENCE[flag];
}
