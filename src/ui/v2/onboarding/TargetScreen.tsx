'use client';
// « Votre cible » in the v2 shell (owner decisions, 7 Dec. 2026, tests/cible-screen.test.ts):
//  - « Votre cible » (WatchSetup, C1) is the screen; the old manual offer and criteria form is never shown under it — it stays
//    reachable through a discreet « Réglages avancés » link only, in plain words (AdvancedTarget). The legacy form that the
//    shared workspace of app/page.tsx still renders is hidden on this view (.pos-cible-legacy, below).
//  - the morning recap card appears only once the target is confirmed (« C'est bon », or a profile already saved);
//  - the account (« Nom affiché ») is not here: it is in the account settings (AccountDisplayName).
// The demo has no « Votre cible » (it needs a live account): the plain-words form is shown directly.
import {useCallback,useState,type ReactNode} from 'react';
import type {Locale} from '../../../i18n/locale.ts';
import {WatchSetup,type CiblePhase} from './WatchSetup.tsx';
import {MorningDigestToggle} from '../today/MorningDigestToggle.tsx';

type Api=(path:string,method?:string,body?:unknown)=>Promise<any>;
const TEXT={fr:{advanced:'Réglages avancés',hide:'Masquer les réglages avancés'},en:{advanced:'Advanced settings',hide:'Hide advanced settings'}} as const;
// The legacy form (app/page.tsx, frozen) is rendered by the shared workspace: hidden on this view.
export const LEGACY_HIDE_CLASS='pos-cible-legacy';
const CSS=`
.${LEGACY_HIDE_CLASS}{display:contents}
.${LEGACY_HIDE_CLASS} .icp-grid{display:none!important}
.pos-cible{display:grid;gap:12px;min-width:0}
.pos-cible__more{justify-self:start;background:none;border:0;padding:8px 0;min-height:44px;color:var(--pos-text-3,#56655a);font:inherit;font-size:14px;text-decoration:underline;cursor:pointer}
`;

export function TargetScreen({live,projectId,token,api,locale,advanced}:{live:boolean;projectId:string;token:string;api:Api;locale:Locale;advanced:ReactNode}){
 const t=TEXT[locale];
 const [phase,setPhase]=useState<CiblePhase>('idle');const [open,setOpen]=useState(false);
 const onPhase=useCallback((p:CiblePhase)=>setPhase(p),[]);
 return <div className="pos-cible"><style href="pos-cible" precedence="default">{CSS}</style>
  {live&&<WatchSetup projectId={projectId} token={token} onPhase={onPhase}/>}
  {live&&phase==='saved'&&<MorningDigestToggle api={api} locale={locale}/>}
  {live&&<button type="button" className="pos-cible__more" aria-expanded={open} onClick={()=>setOpen(o=>!o)}>{open?t.hide:t.advanced}</button>}
  {(!live||open)&&advanced}
 </div>;
}
