'use client';
// « Votre cible » in the v2 shell (owner decisions, 7 Dec. 2026, tests/cible-screen.test.ts):
//  - « Votre cible » (WatchSetup, C1) is the screen; the old manual offer and criteria form is NOT RENDERED on this view —
//    neither shown nor hidden: it is taken out of the shared workspace before React renders it (withoutLegacyForm, below), so
//    there is no flash while loading and nothing for a screen reader. The plain-words form (AdvancedTarget) stays reachable
//    through a discreet « Réglages avancés » link only, for a live account.
//  - the morning recap card appears only once the target is confirmed (« C'est bon », or a profile already saved);
//  - the account (« Nom affiché ») is not here: it is in the account settings (AccountDisplayName).
//  - a demo NEVER shows a form (owner decision, 7 Dec. 2026): the in-app demo project has no saved target, so this view shows
//    nothing of its own (no form, no « Importance »); the public demo link (/d/…) has no form at all.
import {useCallback,useState,type ReactNode} from 'react';
import type {Locale} from '../../../i18n/locale.ts';
import {WatchSetup,type CiblePhase} from './WatchSetup.tsx';
import {MorningDigestToggle} from '../today/MorningDigestToggle.tsx';

type Api=(path:string,method?:string,body?:unknown)=>Promise<any>;
const TEXT={fr:{advanced:'Réglages avancés',hide:'Masquer les réglages avancés',saved:'Votre cible est enregistrée.'},en:{advanced:'Advanced settings',hide:'Hide advanced settings',saved:'Your target is saved.'}} as const;
const CSS=`
.pos-cible{display:grid;gap:12px;min-width:0}
.pos-cible:has(.confirm-bar) .watch{padding-bottom:0}
@media (max-width:1023px){.pos-cible:has(.confirm-bar){padding-bottom:92px}}
.pos-cible__more{justify-self:start;background:none;border:0;padding:8px 0;min-height:44px;color:var(--pos-text-3,#56655a);font:inherit;font-size:14px;text-decoration:underline;cursor:pointer}
`;

// onConfirmed (owner decision, 7 Dec. 2026): after « C'est bon », the page shows « Votre cible est enregistrée » and goes to Aujourd'hui.
export function TargetScreen({live,projectId,token,api,locale,advanced,onConfirmed}:{live:boolean;projectId:string;token:string;api:Api;locale:Locale;advanced:ReactNode;onConfirmed?:(message:string)=>void}){
 const t=TEXT[locale];
 const [phase,setPhase]=useState<CiblePhase>('idle');const [open,setOpen]=useState(false);
 const onPhase=useCallback((p:CiblePhase)=>setPhase(p),[]);
 return <div className="pos-cible"><style href="pos-cible" precedence="default">{CSS}</style>
  {/* A demo shows no form of any kind (no « Importance », no legacy form). */}
  {live&&<WatchSetup projectId={projectId} token={token} onPhase={onPhase} onConfirmed={()=>onConfirmed?.(t.saved)}/>}
  {live&&phase==='saved'&&<MorningDigestToggle api={api} locale={locale}/>}
  {live&&<button type="button" className="pos-cible__more" aria-expanded={open} onClick={()=>setOpen(o=>!o)}>{open?t.hide:t.advanced}</button>}
  {live&&open&&advanced}
 </div>;
}
