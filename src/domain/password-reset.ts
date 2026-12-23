// « Mot de passe oublié » (owner decision, 23 Dec. 2026: texts validated word for word). Pure: texts, link format and what
// each answer of the sign-in service becomes on screen. The e-mail itself is a Supabase template
// (docs/auth/mot-de-passe-oublie.html, pasted by the owner): its link is written in full, so it only ever opens prospectos.fr.
import type {Locale} from '../i18n/locale.ts';
import {authErrorKey} from './auth-ux.ts';

export const NEW_PASSWORD_PATH='/nouveau-mot-de-passe';
export const NEW_PASSWORD_URL=`https://prospectos.fr${NEW_PASSWORD_PATH}`;
export const PASSWORD_MIN_LENGTH=8;

const FR={
 link:'Mot de passe oublié ?',
 title:'Mot de passe oublié',
 intro:'Indiquez l’e-mail de votre compte. Nous vous envoyons un lien pour choisir un nouveau mot de passe.',
 send:'Recevoir le lien',
 sentTitle:'Regardez votre boîte mail',
 sent:'Si un compte existe avec cette adresse, vous recevez un lien dans quelques minutes. Il sert une seule fois et reste valable 1 heure. Rien reçu ? Regardez dans les indésirables, puis redemandez un lien.',
 resend:'Renvoyer le lien',
 back:'Retour à la connexion',
 newTitle:'Choisissez un nouveau mot de passe',
 rule:'8 caractères minimum.',
 newLabel:'Nouveau mot de passe',
 save:'Enregistrer',
 done:'C’est fait : votre mot de passe est changé et vous êtes connecté.',
 doneOthers:'Vos autres appareils sont déconnectés.',
 doneSignIn:'C’est fait : votre mot de passe est changé. Connectez-vous avec le nouveau.',
 open:'Ouvrir ProspectOS',
 signIn:'Me connecter',
 badEmail:'Vérifiez cette adresse e-mail : elle semble incomplète.',
 expired:'Ce lien n’est plus valable : il a expiré ou il a déjà servi. Demandez-en un nouveau.',
 short:'Choisissez au moins 8 caractères.',
 same:'Choisissez un mot de passe différent de l’ancien.',
};
export type PasswordText=keyof typeof FR;
const EN:Record<PasswordText,string>={
 link:'Forgot your password?',
 title:'Forgot your password',
 intro:'Enter the email of your account. We send you a link to choose a new password.',
 send:'Get the link',
 sentTitle:'Check your inbox',
 sent:'If an account exists with this address, you will receive a link within a few minutes. It works once and stays valid for 1 hour. Nothing received? Check your spam folder, then ask for a new link.',
 resend:'Send the link again',
 back:'Back to sign in',
 newTitle:'Choose a new password',
 rule:'8 characters minimum.',
 newLabel:'New password',
 save:'Save',
 done:'Done: your password is changed and you are signed in.',
 doneOthers:'Your other devices are signed out.',
 doneSignIn:'Done: your password is changed. Sign in with the new one.',
 open:'Open ProspectOS',
 signIn:'Sign in',
 badEmail:'Check this email address: it looks incomplete.',
 expired:'This link is no longer valid: it has expired or has already been used. Ask for a new one.',
 short:'Choose at least 8 characters.',
 same:'Choose a password different from the old one.',
};
export const PASSWORD_TEXTS:Record<Locale,Record<PasswordText,string>>={fr:FR,en:EN};
// Under « Regardez votre boîte mail », for everybody: when the hourly limit of e-mails is reached nothing leaves, and the screen
// may not say so (only an address with an account can reach that limit). It gives a way out instead.
export const NO_MAIL_HELP:Record<Locale,string>={fr:'Toujours rien après une heure ? Écrivez-nous :',en:'Still nothing after an hour? Write to us:'};
// A confirmation link that has expired or was already used (owner decision, 23 Dec. 2026): one field, one click, no password.
// The link does not carry the address, and nothing keeps it in the browser (privacy policy, section 7): the person types it.
export const CONFIRM_TEXTS:Record<Locale,Record<'title'|'intro'|'send'|'sentTitle'|'sent'|'resend'|'back'|'badEmail',string>>={
 fr:{title:'Ce lien n’est plus valable',intro:'Il a expiré ou il a déjà servi. Indiquez votre e-mail : nous vous envoyons un nouveau lien pour confirmer votre compte.',send:'Recevoir un nouveau lien',
  sentTitle:FR.sentTitle,sent:'Si cette adresse attend sa confirmation, vous recevez un lien dans quelques minutes. Rien reçu ? Regardez dans les indésirables, puis redemandez un lien.',
  resend:FR.resend,back:'Adresse déjà confirmée : me connecter',badEmail:FR.badEmail},
 en:{title:'This link is no longer valid',intro:'It has expired or has already been used. Enter your email: we will send you a new link to confirm your account.',send:'Send me a new link',
  sentTitle:EN.sentTitle,sent:'If this address is waiting to be confirmed, you will receive a link within a few minutes. Nothing received? Check your spam folder, then ask for a new link.',
  resend:EN.resend,back:'Address already confirmed: sign in',badEmail:EN.badEmail},
};

// The form only: never whether the address has an account.
export const looksLikeEmail=(value:string)=>/^[^\s@]+@[^\s@]+\.[^\s@.]{2,}$/.test(value.trim());

// The token travels after the « # »: browsers never send that part to a server, so it reaches no access log and no referrer.
export function tokenFromHash(hash:string):string|null{
 const t=new URLSearchParams(hash.replace(/^#/,'')).get('jeton');
 return t&&/^[A-Za-z0-9_-]{20,200}$/.test(t)?t:null;
}

type Failure={code?:unknown;status?:unknown;message?:unknown};
const read=(error:unknown)=>{const e=(error&&typeof error==='object'?error:{}) as Failure;
 return {code:typeof e.code==='string'?e.code:'',status:typeof e.status==='number'?e.status:null,message:typeof e.message==='string'?e.message:''}};
// No answer at all, or a gateway in front of the service: the same for every address.
const unreachable=(error:unknown)=>{const {status}=read(error);return status===null||status===0?authErrorKey(error)==='auth.networkError':status>=502};

// After « Recevoir le lien ». Everything that depends on the account gives the same neutral screen: « too many requests » (429)
// and « the e-mail could not be sent » (500) only happen for an address that HAS an account.
export function requestOutcome(error:unknown):'sent'|'badEmail'|'auth.networkError'{
 if(!error)return 'sent';
 if(unreachable(error))return 'auth.networkError';
 return ['validation_failed','email_address_invalid'].includes(read(error).code)?'badEmail':'sent';
}
// After « Enregistrer », first step: the link is used (once).
export function linkOutcome(error:unknown):'ok'|'expired'|'auth.networkError'|'auth.unknownError'{
 if(!error)return 'ok';
 if(unreachable(error))return 'auth.networkError';
 const {code,status}=read(error);
 if(code==='otp_expired'||status===401||status===403||status===404)return 'expired';
 return 'auth.unknownError';
}
// Second step: the password is changed. The link is already used here: « same » and « short » let the person try again.
export function saveOutcome(error:unknown):'ok'|'same'|'short'|'expired'|'auth.networkError'|'auth.unknownError'{
 if(!error)return 'ok';
 // The message is a second way to recognise them: the code is lost when a proxy hides the service's version header.
 const {code,status,message}=read(error);
 if(code==='same_password'||/different from the old password/i.test(message))return 'same';
 if(code==='weak_password'||/password should be at least/i.test(message))return 'short';
 if(unreachable(error))return 'auth.networkError';
 if(['session_not_found','session_expired','bad_jwt','no_authorization'].includes(code)||status===401||status===403)return 'expired';
 return 'auth.unknownError';
}
