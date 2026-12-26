'use client';
// /nouveau-mot-de-passe — opened by the link of the e-mail. The link is used only by the click on « Enregistrer »: some mail
// scanners open every link before the person does, and a link that works once would already be spent.
import {useEffect,useRef,useState} from 'react';
import {createClient,type SupabaseClient} from '@supabase/supabase-js';
import {PASSWORD_TEXTS,PASSWORD_MIN_LENGTH,tokenFromHash,linkOutcome,saveOutcome} from '../domain/password-reset.ts';
import {KNOWN_ACCOUNT_KEY} from '../domain/auth-ux.ts';
import {translate,useLocale} from '../i18n/useLocale.ts';
import {ForgotPassword} from './ForgotPassword.tsx';
const sbUrl=process.env.NEXT_PUBLIC_SUPABASE_URL,sbKey=process.env.NEXT_PUBLIC_SUPABASE_PUBLISHABLE_KEY;

export function NewPassword(){
 const {locale}=useLocale();const t=PASSWORD_TEXTS[locale];
 const [view,setView]=useState<'form'|'expired'|'done'|'signIn'>('form');const [othersOut,setOthersOut]=useState(false);
 const [password,setPassword]=useState('');const [busy,setBusy]=useState(false);const [error,setError]=useState('');
 const token=useRef<string|null>(null);
 // Set once the link is used: its session stays in memory only, so leaving the page before « Enregistrer » succeeds signs nobody in.
 const opened=useRef<SupabaseClient|null>(null);
 useEffect(()=>{
  const start=()=>{token.current=tokenFromHash(window.location.hash);opened.current=null;setError('');setPassword('');setView(token.current?'form':'expired')};
  start();window.addEventListener('hashchange',start);return()=>window.removeEventListener('hashchange',start)},[]);
 const save=async()=>{
  if(busy)return;
  setError('');
  // Checked here first: a password that is too short must not spend the link.
  if(password.length<PASSWORD_MIN_LENGTH){setError(t.short);return}
  if(!sbUrl||!sbKey||!token.current){setView('expired');return}
  setBusy(true);
  try{
   if(!opened.current){
    const c=createClient(sbUrl,sbKey,{auth:{persistSession:false,autoRefreshToken:false,detectSessionInUrl:false,storageKey:'prospectos-password-reset'}});
    const link=linkOutcome((await c.auth.verifyOtp({token_hash:token.current,type:'recovery'}).catch(e=>({error:e}))).error);
    if(link==='expired'){setView('expired');return}
    if(link!=='ok'){setError(translate(locale,link));return}
    opened.current=c;
   }
   const c=opened.current;
   const saved=saveOutcome((await c.auth.updateUser({password}).catch(e=>({error:e}))).error);
   if(saved==='expired'){setView('expired');return}
   if(saved==='same'||saved==='short'){setError(t[saved]);return}
   if(saved!=='ok'){setError(translate(locale,saved));return}
   // Changed. From here nothing may say otherwise: each next step only adds its own sentence when it worked.
   const out=await c.auth.signOut({scope:'others'}).catch(e=>({error:e}));
   setOthersOut(!out.error);
   const session=(await c.auth.getSession().catch(()=>null))?.data.session;
   window.history.replaceState(null,'',window.location.pathname);
   try{localStorage.setItem(KNOWN_ACCOUNT_KEY,'1')}catch{/* private mode */}
   const main=createClient(sbUrl,sbKey,{auth:{detectSessionInUrl:false}});
   const signedIn=session?await main.auth.setSession({access_token:session.access_token,refresh_token:session.refresh_token}).catch(e=>({error:e})):{error:true};
   setPassword('');setView(signedIn.error?'signIn':'done');
  }finally{setBusy(false)}
 };
 if(view==='expired')return <><p role="alert" data-testid="link-expired">{t.expired}</p><ForgotPassword locale={locale}/></>;
 if(view!=='form')return <div role="status" data-testid="password-done"><p>{view==='done'?t.done:t.doneSignIn}{othersOut?` ${t.doneOthers}`:''}</p>
  <a className="primary" href={view==='done'?'/':'/#connexion'}>{view==='done'?t.open:t.signIn}</a></div>;
 return <><h2>{t.newTitle}</h2><p id="regle">{t.rule}</p>
  <form noValidate onSubmit={e=>{e.preventDefault();void save()}}>
   <label>{t.newLabel}<input type="password" autoComplete="new-password" value={password} onChange={e=>setPassword(e.target.value)} aria-describedby="regle" aria-invalid={!!error}/></label>
   {error&&<p role="alert">{error}</p>}
   <button className="primary" disabled={busy}>{t.save}</button>
  </form></>;
}
