'use client';
// « Mot de passe oublié » — the request. Shown in the sign-in card, and on /nouveau-mot-de-passe when the link is no longer valid.
import {useEffect,useRef,useState} from 'react';
import {createClient} from '@supabase/supabase-js';
import {PASSWORD_TEXTS,NEW_PASSWORD_URL,looksLikeEmail,requestOutcome} from '../domain/password-reset.ts';
import {resendSecondsLeft} from '../domain/auth-ux.ts';
import {translate} from '../i18n/useLocale.ts';
import type {Locale} from '../i18n/locale.ts';
const sbUrl=process.env.NEXT_PUBLIC_SUPABASE_URL,sbKey=process.env.NEXT_PUBLIC_SUPABASE_PUBLISHABLE_KEY;

export function ForgotPassword({locale,initialEmail='',onBack}:{locale:Locale;initialEmail?:string;onBack?:()=>void}){
 const t=PASSWORD_TEXTS[locale];
 const [email,setEmail]=useState(initialEmail);const [sent,setSent]=useState(false);const [busy,setBusy]=useState(false);const [error,setError]=useState('');
 const [sentAt,setSentAt]=useState(0);const [clock,setClock]=useState(0);const title=useRef<HTMLHeadingElement>(null);
 useEffect(()=>{if(!sentAt)return;setClock(Date.now());const id=setInterval(()=>setClock(Date.now()),1000);return()=>clearInterval(id)},[sentAt]);
 useEffect(()=>{if(sent)title.current?.focus()},[sent]);
 const wait=sentAt?resendSecondsLeft(sentAt,clock||Date.now()):0;
 const send=async()=>{
  if(busy||wait>0)return;
  setError('');
  if(!looksLikeEmail(email)){setError(t.badEmail);return}
  if(!sbUrl||!sbKey){setError(translate(locale,'auth.unknownError'));return}
  setBusy(true);
  // A client of its own: no session read or written here.
  const auth=createClient(sbUrl,sbKey,{auth:{persistSession:false,autoRefreshToken:false,detectSessionInUrl:false,storageKey:'prospectos-password-request'}});
  const r=await auth.auth.resetPasswordForEmail(email.trim(),{redirectTo:NEW_PASSWORD_URL}).catch(e=>({error:e}));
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
  {error&&<p role="alert">{error}</p>}{back}
 </div>;
 return <div data-testid="forgot-form"><h2>{t.title}</h2><p>{t.intro}</p>
  <form noValidate onSubmit={e=>{e.preventDefault();void send()}}>
   <label>{translate(locale,'landing.emailLabel')}<input type="email" autoComplete="email" value={email} onChange={e=>setEmail(e.target.value)} placeholder={translate(locale,'landing.emailPlaceholder')} aria-invalid={!!error}/></label>
   {error&&<p role="alert">{error}</p>}
   <button className="primary" disabled={busy}>{t.send}</button>
  </form>{back}
 </div>;
}
