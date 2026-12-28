'use client';
// « Votre adresse est confirmée. Nous préparons votre espace… » (owner request, 28 Dec. 2026; words and delays: src/domain/opening.ts).
// Two forms of one screen. OpeningCurtain is in the homepage's HTML, empty and hidden: a few lines of script show it before the first
// paint to someone who holds a session, long before the application's code has arrived. OpeningScreen takes over once it has.
import {useEffect,useRef} from 'react';
import './opening.css';
import {Button} from '../primitives.tsx';
import {Mark,PublicSiteShell} from '../public/PublicSite.tsx';
import {HOME_FONT_CSS} from './fonts.ts';
import {homePaletteCss} from './palette.ts';
import type {Locale} from '../../../i18n/locale.ts';
import {LOCALE_STORAGE_KEY} from '../../../i18n/locale.ts';
import {OPENING_COPY,OPENING_LIMIT_MS,SESSION_KEY,type Opening} from '../../../domain/opening.ts';

const CURTAIN='ouverture';
export function OpeningScreen({opening,locale,onRetry,onSignIn}:{opening:Opening;locale:Locale;onRetry:()=>void;onSignIn:()=>void}){
 const copy=OPENING_COPY[locale],{title,line}=copy[opening.failed?'failed':'wait'][opening.kind];
 // The keyboard and the screen reader follow the words: the button that was pressed is gone.
 const said=useRef<HTMLDivElement>(null),was=useRef(opening.failed);
 useEffect(()=>{if(was.current!==opening.failed)said.current?.focus();was.current=opening.failed},[opening.failed]);
 return <PublicSiteShell className="pos-home" lang={locale} header={<></>} footer={<></>}><style href="pos-home-palette" precedence="default">{HOME_FONT_CSS+homePaletteCss()}</style>
 <main className="pos-opening" data-testid="opening"><div className="pos-home__night pos-opening__in">
  <p className="pos-opening__brand"><Mark/>ProspectOS</p>
  <div ref={said} tabIndex={-1} className="pos-opening__words" role={opening.failed?'alert':'status'}><h1 className="pos-opening__title">{title}</h1>{line&&<p className="pos-opening__line">{line}</p>}</div>
  {opening.failed?<div className="pos-opening__acts"><Button variant="primary" size="lg" onClick={onRetry}>{copy.retry}</Button><button type="button" className="pos-home__textlink" onClick={onSignIn}>{copy.signIn}</button></div>
   :<span className="pos-opening__bar" aria-hidden="true"/>}
 </div></main></PublicSiteShell>;
}
// The curtain's script: plain browser code, no import. Its own limit covers a phone on which the application never arrives.
const words=Object.fromEntries(Object.entries(OPENING_COPY).map(([l,c])=>[l,[c.wait,c.failed,c.retry]]));
export const CURTAIN_SCRIPT=`(function(){try{var h=location.hash,s=/[#&]access_token=/.test(h),k=s&&/[#&]type=(signup|email)(&|$)/.test(h)?'CONFIRMED':s||Object.keys(localStorage).some(function(n){return ${SESSION_KEY}.test(n)})?'RESTORED':'';if(!k)return;`+
 `var e=document.getElementById('${CURTAIN}'),w=${JSON.stringify(words).replace(/</g,'\\u003c')}[localStorage.getItem('${LOCALE_STORAGE_KEY}')==='en'?'en':'fr'],q=function(c){return e.querySelector('.pos-opening__'+c)},say=function(o){q('title').textContent=o.title;q('line').textContent=o.line};`+
 `e.hidden=false;say(w[0][k]);setTimeout(function(){if(!e.isConnected||e.hidden)return;say(w[1][k]);q('bar').hidden=true;var b=q('acts').firstChild;b.textContent=w[2];b.onclick=function(){location.reload()};q('acts').hidden=false},${OPENING_LIMIT_MS})}catch(x){}})()`;
// Its inside is a string: the script writes in it before React arrives, and React must not take that for a mistake of its own.
const MARK='<span class="pos-mark" aria-hidden="true"><svg viewBox="0 0 24 24" width="18" height="18"><path d="M8 19V5h5a4 4 0 0 1 0 8H8"/><circle cx="17.5" cy="17.5" r="1.6"/></svg></span>';
const INSIDE=`<div class="pos-home__night pos-opening__in"><p class="pos-opening__brand">${MARK}ProspectOS</p><div class="pos-opening__words" role="status"><p class="pos-opening__title"></p><p class="pos-opening__line"></p></div>`+
 '<span class="pos-opening__bar" aria-hidden="true"></span><div class="pos-opening__acts" hidden><button type="button" class="pos-btn pos-btn--primary pos-btn--lg"></button></div></div>';
export function OpeningCurtain(){
 return <><div id={CURTAIN} className="pos-opening" hidden suppressHydrationWarning dangerouslySetInnerHTML={{__html:INSIDE}}/><script suppressHydrationWarning dangerouslySetInnerHTML={{__html:CURTAIN_SCRIPT}}/></>;
}
// No session after all (signed out elsewhere, expired): the homepage, as for anyone.
export function dropCurtain(){const e=document.getElementById(CURTAIN);if(e)e.hidden=true}
