// Owner request (28 Dec. 2026): the seconds between coming back from the confirmation e-mail (or reloading while signed in) and the
// workspace are never the homepage again. What to say, and for how long, is decided here; drawn by src/ui/v2/home/Opening.tsx. Pure.
// CONFIRMED: the link of the confirmation e-mail, with its session. RESTORED: a session this browser already holds.
export type OpeningKind='CONFIRMED'|'RESTORED';
export type Opening={kind:OpeningKind;failed:boolean;since:number};
// The name under which the auth client keeps a session in this browser. Only the NAME is ever looked at, never the content.
export const SESSION_KEY=/^sb-.+-auth-token$/;
export const holdsSession=(names:readonly string[])=>names.some(n=>SESSION_KEY.test(n));
const inHash=(href:string)=>{try{return new URLSearchParams(new URL(href).hash.replace(/^#/,''))}catch{return new URLSearchParams()}};
export const linkCarriesSession=(href:string)=>!!inHash(href).get('access_token');
// Read BEFORE the auth client consumes the address. A mere visitor: null, nothing changes for them.
export function openingKind(href:string,names:readonly string[]):OpeningKind|null{
 if(linkCarriesSession(href)){const type=inHash(href).get('type');return type==='signup'||type==='email'?'CONFIRMED':'RESTORED'}
 return holdsSession(names)?'RESTORED':null;
}
// Ten seconds from the arrival (or from « Réessayer »), then a plain message and a button; never less than two seconds on this screen.
export const OPENING_LIMIT_MS=10_000;
export const openingDelay=(since:number,now:number)=>Math.max(2_000,since+OPENING_LIMIT_MS-now);
type Words={title:string;line:string};
export type OpeningWords={wait:Record<OpeningKind,Words>;failed:Record<OpeningKind,Words>;retry:string;signIn:string};
export const OPENING_COPY:Record<'fr'|'en',OpeningWords>={
 fr:{wait:{CONFIRMED:{title:'Votre adresse est confirmée.',line:'Nous préparons votre espace…'},RESTORED:{title:'Ouverture de votre espace…',line:''}},
  failed:{CONFIRMED:{title:'Votre adresse est confirmée.',line:'Votre espace tarde à s’ouvrir. Vérifiez votre connexion, puis réessayez.'},
   RESTORED:{title:'Votre espace tarde à s’ouvrir.',line:'Vérifiez votre connexion, puis réessayez.'}},retry:'Réessayer',signIn:'Me reconnecter'},
 en:{wait:{CONFIRMED:{title:'Your address is confirmed.',line:'We are preparing your workspace…'},RESTORED:{title:'Opening your workspace…',line:''}},
  failed:{CONFIRMED:{title:'Your address is confirmed.',line:'Your workspace is slow to open. Check your connection, then try again.'},
   RESTORED:{title:'Your workspace is slow to open.',line:'Check your connection, then try again.'}},retry:'Try again',signIn:'Sign in again'},
};
