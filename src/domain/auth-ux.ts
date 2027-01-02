// Account creation / sign-in wording and outcomes, kept out of page.tsx so they can be tested. Pure, no network.
// The activation funnel is VISIT → SIGN UP → CONFIRMATION E-MAIL → ACTIVATION: every outcome below must leave a
// non-technical user knowing what happened and what to do next, without revealing whether an address already has
// an account (Supabase's own anti-enumeration behaviour is kept: a sign-up for an existing confirmed address
// answers like a new one, and the screen says "already have an account? sign in" to everybody).
import {homeTradeQuery} from '../onboarding/home-trade.ts';
import {sourceQuery} from '../onboarding/home-source.ts';
import {homeZoneQuery} from '../onboarding/home-zone.ts';
import {comesFromWatch} from '../ui/v2/shell/address.ts';
export type AuthView='signup'|'login';
// Seconds before the confirmation e-mail can be sent again from this screen. Supabase Auth applies its own
// server-side limit on top of it (over_email_send_rate_limit), which stays the real authority.
export const RESEND_COOLDOWN_SECONDS=60;
// Remembered on this device after a successful sign-in, so a returning user lands on "Me connecter" and a first
// visit lands on "Créer mon compte". Never an identity: a flag only.
export const KNOWN_ACCOUNT_KEY='prospectos-has-account';
export function initialAuthView(storedFlag:string|null):AuthView{return storedFlag==='1'?'login':'signup'}

export type AuthOutcome='CONFIRMATION_REQUIRED'|'INVALID_CREDENTIALS'|'ALREADY_REGISTERED'|'RATE_LIMITED'|'OTHER';
type AuthErrorLike={code?:unknown;status?:unknown;message?:unknown};
export function authOutcome(error:unknown):AuthOutcome{
 if(!error||typeof error!=='object')return 'OTHER';
 const e=error as AuthErrorLike;const code=typeof e.code==='string'?e.code:'';const message=typeof e.message==='string'?e.message:'';
 if(code==='over_email_send_rate_limit'||/email rate limit|only request this after/i.test(message)||(e.status===429&&/e-?mail/i.test(message)))return 'RATE_LIMITED';
 if(code==='email_not_confirmed'||/email not confirmed/i.test(message))return 'CONFIRMATION_REQUIRED';
 if(code==='invalid_credentials'||/invalid login credentials/i.test(message))return 'INVALID_CREDENTIALS';
 if(code==='user_already_exists'||code==='email_exists'||/already registered|already been registered/i.test(message))return 'ALREADY_REGISTERED';
 return 'OTHER';
}
// Where the confirmation link brings the user back: the very site they signed up on. Supabase only honours it
// when it is in the project's allowed redirect URLs, and falls back to the configured Site URL otherwise — so a
// production sign-up comes back to production, never to localhost or another Preview.
// `search` (owner decision, 23 Dec. 2026): the trade chosen on the home page (?metier=…, in the address of the sign-up page)
// comes back with the link, even when it is opened on another device (src/onboarding/home-trade.ts). So do the zone chosen with it
// (home-zone.ts) and the department page the visitor comes from (owner requests, 28 Dec. 2026: ?source=dep-66, home-source.ts).
// Nothing else of the address is ever carried.
// Owner request (28 Dec. 2026): someone who signs up from « Souscrire la veille » comes back to /veille, never elsewhere.
const addressSearch=()=>typeof window==='undefined'?'':window.location.search;
const carried=(search:string)=>{const q=[homeTradeQuery(search),homeZoneQuery(search),sourceQuery(search)].filter(Boolean).map(x=>x.slice(1)).join('&');return q?`?${q}`:''};
export function confirmationRedirect(origin:string,search=addressSearch()):string|undefined{
 try{const u=new URL(origin);return u.protocol==='https:'||u.hostname==='localhost'?`${u.origin}/${comesFromWatch(search)?'veille':carried(search)}`:undefined}catch{return undefined}
}
export const resendSecondsLeft=(lastSentAt:number,now:number)=>Math.max(0,Math.ceil((lastSentAt+RESEND_COOLDOWN_SECONDS*1000-now)/1000));

// Where the user comes back from, read from the URL the confirmation e-mail opened — BEFORE the auth client consumes
// and clears it. CONFIRMED: Supabase confirmed the address (implicit flow "#…&type=signup", or "?type=signup").
// LINK_INVALID: the link expired or was already used ("error_code=otp_expired", "error=access_denied"…). Never a
// session by itself: entering the app always waits for the session the auth client establishes.
export type AuthReturn='CONFIRMED'|'LINK_INVALID'|null;
export function authReturnFromUrl(href:string):AuthReturn{
 let u:URL;try{u=new URL(href)}catch{return null}
 const params=new URLSearchParams(u.search);
 for(const [k,v] of new URLSearchParams(u.hash.replace(/^#/,'')))params.set(k,v);
 if(params.get('error_code')||params.get('error')||params.get('error_description'))return 'LINK_INVALID';
 const type=params.get('type');
 return type==='signup'||type==='email'?'CONFIRMED':null;
}
// Owner request (26 Dec. 2026): no confirmation e-mail left — the project's hourly limit is reached (same code as the per-address wait, which
// did send one: see isEmailRateLimitError), or the mail service refused it. Said as it is, with a way out: never « déjà envoyé ».
export function mailNotSent(error:unknown):boolean{
 if(!error||typeof error!=='object')return false;
 const e=error as AuthErrorLike;const message=typeof e.message==='string'?e.message:'';
 if(/only request this after/i.test(message))return false;
 return e.code==='over_email_send_rate_limit'||e.code==='email_address_not_authorized'||/email rate limit/i.test(message)||(e.status===429&&/e-?mail/i.test(message))||/error sending (confirmation )?e-?mail/i.test(message);
}
// The words for an auth error no specific rule translated: a connection problem says so; anything else is a plain
// French sentence — never Supabase's raw English message, code or stack.
export function authErrorKey(error:unknown):'auth.networkError'|'auth.unknownError'|'auth.mailNotSent'{
 if(!error||typeof error!=='object')return 'auth.unknownError';
 if(mailNotSent(error))return 'auth.mailNotSent';
 const e=error as {name?:unknown;status?:unknown;message?:unknown};
 const message=typeof e.message==='string'?e.message:'';
 if(e.name==='AuthRetryableFetchError'||e.status===0||/failed to fetch|networkerror|network request failed|load failed|fetch failed/i.test(message))return 'auth.networkError';
 return 'auth.unknownError';
}
