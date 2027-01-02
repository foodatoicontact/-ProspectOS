// How a request left on /rencontre is recognised once stored (src/domain/rencontre.ts): « Rencontre : Léa » in `company`. Alone in its file,
// so that the cockpit does not download the lists of the form.
export const RENCONTRE_ORIGIN='Rencontre : ';
export const isRencontre=(company:string)=>company.startsWith(RENCONTRE_ORIGIN);
export const rencontreName=(company:string)=>company.slice(RENCONTRE_ORIGIN.length);
