'use client';
// Recherche 2.0 (UI-5B, docs/UI_V2.md) — the v2 "Recherche" entry. Rendered by the v2 shell only (UI_V2_ENABLED); flag
// OFF, app/page.tsx renders the legacy Discovery screen exactly as before.
// The search itself — form, providers, runs, quotas, novelty, review priority, add / ignore, history, replay — is the
// existing DiscoveryPanel, passed in by app/page.tsx with the very props of the legacy screen plus `view`: its state and
// actions composed natively by SearchNative.tsx. Nothing here calls the API, starts a search or decides.
import type {ReactNode} from 'react';
import './search.css';
import type {Locale} from '../../../i18n/locale.ts';
import {Button,Icon} from '../primitives.tsx';

export const SEARCH_TEXT:Record<Locale,{title:string;intro:string;dismiss:string}>={
 fr:{title:'Recherche',intro:'Cherchez des entreprises par activité et par zone. Ouvrez leur page avant de les ajouter à vos prospects.',
  dismiss:'Fermer le message'},
 en:{title:'Search',intro:'Look for companies by activity and area. Open their page before you add them to your prospects.',
  dismiss:'Dismiss message'},
};

export type SearchV2Props={locale:Locale;
 top:ReactNode;notice:string;onDismissNotice:()=>void;paywall:{text:string;action:string;onAction:()=>void;onDismiss:()=>void}|null;
 // The legacy DiscoveryPanel element, with the legacy props and view={SearchNative}.
 panel:ReactNode};

export function SearchV2(p:SearchV2Props){
 const t=SEARCH_TEXT[p.locale];
 return <div className="pos-search" data-testid="search-v2">
  <div className="pos-search__main">
   {p.top}
   {p.paywall&&<div className="pos-banner pos-banner--verify" role="status"><p>{p.paywall.text}</p>
    <Button variant="secondary" size="sm" onClick={p.paywall.onAction}>{p.paywall.action}</Button>
    <Button variant="quiet" size="sm" aria-label={t.dismiss} onClick={p.paywall.onDismiss}><Icon name="close" size={16}/></Button></div>}
   {p.notice&&<div className="pos-banner" role="status"><p>{p.notice}</p>
    <Button variant="quiet" size="sm" aria-label={t.dismiss} onClick={p.onDismissNotice}><Icon name="close" size={16}/></Button></div>}
   <header className="pos-search__head">
    <h2 className="pos-search__title">{t.title}</h2>
    <p className="pos-search__intro">{t.intro}</p>
   </header>
   {p.panel}
  </div>
 </div>;
}
