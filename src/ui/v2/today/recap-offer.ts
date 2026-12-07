// The morning recap, offered once right after « C'est bon » (owner decision, 7 Dec. 2026): the confirmation sends the
// person to Aujourd'hui, where the recap toggle of « Votre cible » was no longer visible. « Votre cible » marks the project
// as just confirmed; Aujourd'hui takes the mark once (never again on a later visit) and shows the offer card.
// « Plus tard » only hides the card: the setting stays in the account settings (AccountMorningDigest).
import type {Locale} from '../../../i18n/locale.ts';

const confirmed=new Set<string>();
export function markTargetConfirmed(projectId:string){confirmed.add(projectId)}
// Taken once: a second read (a later visit, a re-render) gets false.
export function takeTargetConfirmed(projectId:string):boolean{const had=confirmed.has(projectId);confirmed.delete(projectId);return had}

export const RECAP_OFFER_TEXT:Record<Locale,{title:string;body:string;activate:string;later:string;done:string;error:string}>={
 fr:{title:'Votre cible est enregistrée.',body:'Recevez chaque matin les nouvelles entreprises à contacter autour de vous.',activate:'Activer le récap du matin',later:'Plus tard',
  done:'Récap du matin activé. Vous pouvez le désactiver dans les paramètres de votre compte.',error:'Préférence non enregistrée. Réessayez.'},
 en:{title:'Your target is saved.',body:'Get the new companies to contact around you every morning.',activate:'Turn on the morning recap',later:'Later',
  done:'Morning recap on. You can turn it off in your account settings.',error:'Preference not saved. Try again.'},
};
// The offer is shown only when it can be kept: the server can send the recap and the member has not turned it on yet.
export const offerable=(s:{available?:unknown;enabled?:unknown}|null|undefined)=>!!s&&s.available===true&&s.enabled!==true;
