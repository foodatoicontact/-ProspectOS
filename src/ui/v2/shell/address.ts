// The addresses that open one screen of the application (owner request, 28 Dec. 2026: « Votre veille » and « Abonnement » have the
// same menu as the other pages). They are pages of their own; every entry of their menu leads back to /app, on the right screen.
// Pure: no network, no React.
import type {NavKey} from './nav.ts';
export type AccountPart='compte'|'equipe'|'confidentialite'|'offres';
// The screens no entry of the navigation leads to, reached from the account menu by the accounts allowed to see them.
export type OtherScreen='dedicated'|'dedicated-admin'|'beta-analytics';
const NAV_HASH:Record<NavKey,string>={today:'aujourdhui',prospects:'prospects',search:'recherche',activity:'activite',sources:'sources',settings:'parametres'};
const PARTS:readonly AccountPart[]=['compte','equipe','confidentialite','offres'];
const SCREEN_HASH:Record<OtherScreen,string>={dedicated:'suivi','dedicated-admin':'suivi-clients','beta-analytics':'beta'};
const UUID=/^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/;

export type AppPlace={nav:NavKey}|{screen:OtherScreen}|{account:AccountPart}|{project:string}|{newProject:true};
export function appAddress(p:AppPlace):string{
 return `/app#${'nav' in p?NAV_HASH[p.nav]:'screen' in p?SCREEN_HASH[p.screen]:'account' in p?p.account:'project' in p?`projet-${p.project}`:'nouveau-projet'}`;
}
// What the address asks for; null for anything else (a sign-in link's own fragment included).
export function placeFrom(hash:string):AppPlace|null{
 const h=hash.replace(/^#/,'');
 const nav=(Object.keys(NAV_HASH) as NavKey[]).find(k=>NAV_HASH[k]===h);if(nav)return {nav};
 const screen=(Object.keys(SCREEN_HASH) as OtherScreen[]).find(k=>SCREEN_HASH[k]===h);if(screen)return {screen};
 if((PARTS as readonly string[]).includes(h))return {account:h as AccountPart};
 if(h==='nouveau-projet')return {newProject:true};
 const id=/^projet-(.+)$/.exec(h)?.[1];return id&&UUID.test(id)?{project:id}:null;
}

// « Souscrire la veille » → sign up → back to /veille, by itself (owner request, 28 Dec. 2026). The sign-up page says where it
// came from in its address; the confirmation e-mail then leads straight to /veille, even opened on another device. One known word
// only: the address never carries a destination.
const NEXT_PARAM='suite',NEXT_WATCH='veille';
export const WATCH_SIGN_UP=`/?${NEXT_PARAM}=${NEXT_WATCH}#inscription`;
export const comesFromWatch=(search:string)=>{const v=new URLSearchParams(search).getAll(NEXT_PARAM);return v.length===1&&v[0]===NEXT_WATCH};
