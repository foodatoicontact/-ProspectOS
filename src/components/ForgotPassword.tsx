'use client';
// Asking for a link by e-mail: « Mot de passe oublié » (sign-in card, and /nouveau-mot-de-passe when the link is no longer valid),
// and a new confirmation link when the one of the sign-up e-mail has expired (kind="confirmation"). Same rules for both.
import {useEffect,useRef,useState} from 'react';
import {createClient} from '@supabase/supabase-js';
import {PASSWORD_TEXTS,CONFIRM_TEXTS,NO_MAIL_HELP,NEW_PASSWORD_URL,looksLikeEmail,requestOutcome} from '../domain/password-reset.ts';
import {confirmationRedirect,resendSecondsLeft} from '../domain/auth-ux.ts';
import {CONTACT_EMAIL,CONTACT_MAILTO} from '../domain/contact.ts';
import {translate} from '../i18n/useLocale.ts';
import type {Locale} from '../i18n/locale.ts';
const sbUrl=process.env.NEXT_PUBLIC_SUPABASE_URL,sbKey=process.env.NEXT_PUBLIC_SUPABASE_PUBLISHABLE_KEY;

export function ForgotPassword({locale,kind='password',initialEmail='',onBack}:{locale:Locale;kind?:'password'|'confirmation';initialEmail?:string;onBack?:()=>void}){
 const t=kind==='confirmation'?CONFIRM_TEXTS[locale]:PASSWORD_TEXTS[locale];
 const [email,setEmail]=useState(initialEmail);const [sent,setSent]=useState(false);const [busy,setBusy]=useState(false);const [error,setError]=useState('');
 const [sentAt,setSentAt]=useState(0);const [clock,setClock]=useState(0);const title=useRef<HTMLHeadingElement>(null);
 useEffect(()=>{if(!sentAt)return;setClock(Date.now());const id=setInterval(()=>setClock(Date.now()),1000);return()=>clearInterval(id)},[sentAt]);
 // Back from an expired link, the page opens at its top: this card is brought to the top of the screen, button included.
 useEffect(()=>{if(!sent&&kind!=='confirmation')return;title.current?.focus({preventScroll:true});title.current?.closest('section')?.scrollIntoView({block:'start'})},[sent,kind]);
 const wait=sentAt?resendSecondsLeft(sentAt,clock||Date.now()):0;
 const send=async()=>{
  if(busy||wait>0)return;
  setError('');
  if(!looksLikeEmail(email)){setError(t.badEmail);return}
  if(!sbUrl||!sbKey){setError(translate(locale,'auth.unknownError'));return}
  setBusy(true);
  // A client of its own: no session read or written here.
  const auth=createClient(sbUrl,sbKey,{auth:{persistSession:false,autoRefreshToken:false,detectSessionInUrl:false,storageKey:'prospectos-password-request'}});
  const r=await (kind==='confirmation'?auth.auth.resend({type:'signup',email:email.trim(),options:{emailRedirectTo:confirmationRedirect(window.location.origin)}})
   :auth.auth.resetPasswordForEmail(email.trim(),{redirectTo:NEW_PASSWORD_URL})).catch(e=>({error:e}));
  setBusy(false);
  const outcome=requestOutcome(r.error);
  if(outcome==='badEmail'){setError(t.badEmail);return}
  if(outcome==='auth.networkError'){setError(translate(locale,outcome));return}
  // Sent, or not: the same screen for everybody. The wait starts in every case.
  setSentAt(Date.now());setSent(true);
 };
 const back=onBack&&<p className="auth-hint"><button type="button" className="text-button" onClick={onBack}>{t.back}</button></p>;
 if(sent)return <div className="check-email" data-testid="forgot-sent">
  <h2 ref={title} tabIndex={-1}>{t.sentTitle}</h2><p role="status">{t.sent}</p>
  <button type="button" className="primary" disabled={busy||wait>0} onClick={send}>{wait>0?`${t.resend} (${wait} s)`:t.resend}</button>
  {error&&<p role="alert">{error}</p>}
  <p className="muted">{NO_MAIL_HELP[locale]} <a href={CONTACT_MAILTO}>{CONTACT_EMAIL}</a></p>{back}
 </div>;
 return <div data-testid={kind==='confirmation'?'confirm-again':'forgot-form'}><h2 ref={title} tabIndex={-1}>{t.title}</h2><p>{t.intro}</p>
  <form noValidate onSubmit={e=>{e.preventDefault();void send()}}>
   <label>{translate(locale,'landing.emailLabel')}<input type="email" autoComplete="email" value={email} onChange={e=>setEmail(e.target.value)} placeholder={translate(locale,'landing.emailPlaceholder')} aria-invalid={!!error}/></label>
   {error&&<p role="alert">{error}</p>}
   <button className="primary" disabled={busy}>{t.send}</button>
  </form>{back}
 </div>;
}
