// « Votre cible »: what an answer opens (src/ui/v2/onboarding/WatchSetup.tsx). One question on the screen at a time.
//  - one trade recognised (the site and the register agree): shown to be confirmed;
//  - a close trade read on a site, or several trades: asked;
//  - companies to choose from: their question alone — the trade read on the site waits in `none`;
//  - nothing: the free field « Que vendez-vous ? » (step 1).
// Owner decision (23 Dec. 2026): never a mistake said with assurance. A trade typed by the person goes straight to the
// confirmation, but without « Vous êtes … » (its sentence is dropped): « Votre métier : … », and « Ce n'est pas mon métier ».
import {de} from './proposal.ts';
export type StepSource='SITE'|'NAME'|'PHRASE'|'QUESTIONS';
type P={sentence?:string};
type A<T extends P>={reading?:{kind:string};proposals?:T[];candidates?:readonly unknown[]};
export function stepOf<T extends P>(a:A<T>,src:StepSource):{pick:T|null;step:0|1}{
 const ps=a.proposals??[];
 if(!a.candidates?.length&&ps.length===1&&(a.reading?.kind!=='CLOSE'||src==='PHRASE'))return {pick:src==='PHRASE'?{...ps[0]!,sentence:undefined}:ps[0]!,step:0};
 return {pick:null,step:ps.length||a.candidates?.length?0:1};
}
// A department typed by hand: two characters (« 06 », « 2A ») or an overseas one (« 974 »). « 6 » is not one yet — it may
// become « 69 » —, so nothing is counted on it; leaving the field completes it (« 6 » → « 06 »).
export const isDepartment=(d:string)=>/^(0[1-9]|1\d|2[1-9AB]|[3-8]\d|9[0-5]|97[1-6])$/.test(d);
export const completeDepartment=(d:string)=>/^[1-9]$/.test(d)?`0${d}`:d;
// The zone in a few words: its own label, else built from what the saved profile holds.
export function zoneWords(z:{label?:string;departments:readonly string[];radius_km:number;centre_label:string|null}):string|null{
 if(z.label)return z.label;
 const deps=z.departments.length?`dans ${z.departments.length>1?'les départements':'le département'} ${z.departments.length>1?`${z.departments.slice(0,-1).join(', ')} et ${z.departments[z.departments.length-1]}`:z.departments[0]}`:'';
 const ring=z.centre_label?z.radius_km?`à ${z.radius_km} km autour ${de(z.centre_label)}`:`autour ${de(z.centre_label)}`:'';
 return [ring,deps].filter(Boolean).join(' et ')||null;
}
