'use client';
// Fin d'essai (owner decision, 5 Dec. 2026; migration 062): when the account's access has ended, a full screen replaces the
// dismissible banner — the offers, the data export and « Consulter mes données ». Nothing is deleted: consulting opens the
// app in read-only mode, with a permanent bar (no close button) that leads back to the offers. The server and the database
// refuse any change meanwhile (src/server/read-only.ts); this screen only says so. Choosing an offer opens the existing
// offers dialog (above this screen); it never starts a payment by itself.
import {useState} from 'react';
import {ThemeProvider} from '../ThemeProvider.tsx';
import type {Locale} from '../../../i18n/locale.ts';

const TEXT={
 fr:{title:'Votre essai est terminé',lead:'Vos projets, vos prospects et leurs sources sont conservés. Choisissez une offre pour reprendre vos recherches, vos analyses et votre veille.',
  offers:'Voir les offres',consult:'Consulter mes données',export:'Exporter mes données',note:'Sans offre, ProspectOS reste en lecture seule : rien n’est supprimé.',
  bar:'Lecture seule — votre essai est terminé.',barAction:'Choisir une offre'},
 en:{title:'Your trial has ended',lead:'Your projects, prospects and their sources are kept. Choose a plan to resume your searches, analyses and monitoring.',
  offers:'See plans',consult:'View my data',export:'Export my data',note:'Without a plan, ProspectOS stays read-only: nothing is deleted.',
  bar:'Read-only — your trial has ended.',barAction:'Choose a plan'},
} as const;

const CSS=`
.pos-ui.pos-trialroot{display:contents}
.pos-ui .pos-trialend{position:fixed;inset:0;z-index:8;display:flex;align-items:center;justify-content:center;padding:16px;background:var(--pos-bg);color:var(--pos-text-1);overflow:auto}
.pos-ui .pos-trialend__card{max-width:520px;width:100%;display:grid;gap:14px;padding:28px 24px;border-radius:20px;background:var(--pos-surface-card);border:1px solid var(--pos-border);box-shadow:var(--pos-shadow-card)}
.pos-ui .pos-trialend__card h1{margin:0;font-size:1.6rem;line-height:1.2}
.pos-ui .pos-trialend__card p{margin:0;line-height:1.5}
.pos-ui .pos-trialend__actions{display:grid;gap:10px;margin-top:6px}
.pos-ui .pos-trialend__actions button{font:inherit;font-weight:700;min-height:44px;border-radius:999px;padding:10px 18px;cursor:pointer;border:1px solid var(--pos-border-strong);background:transparent;color:inherit}
.pos-ui .pos-trialend__actions .is-primary{background:var(--pos-accent);border-color:transparent;color:var(--pos-on-accent)}
.pos-ui .pos-trialend__note{font-size:.88rem;color:var(--pos-text-2)}
.pos-ui .pos-readonly{position:fixed;left:16px;right:16px;bottom:calc(76px + env(safe-area-inset-bottom));z-index:8;display:flex;flex-wrap:wrap;align-items:center;justify-content:center;gap:8px 14px;
 padding:10px 14px;border-radius:14px;background:var(--pos-toast-bg);color:var(--pos-toast-fg);font-weight:600;box-shadow:var(--pos-shadow-float)}
.pos-ui .pos-readonly button{font:inherit;font-weight:700;min-height:36px;border-radius:999px;padding:6px 14px;border:0;background:var(--pos-accent);color:var(--pos-on-accent);cursor:pointer}
@media (min-width:1024px){.pos-ui .pos-readonly{left:auto;right:24px;bottom:24px;max-width:560px}}
`;

export function TrialEnded({locale,onOffers,onExport}:{locale:Locale;onOffers:()=>void;onExport:()=>void}){
 const t=TEXT[locale==='en'?'en':'fr'];const [consulting,setConsulting]=useState(false);
 // Rendered outside the shell (like the dialogs): its own theme root, so the colour tokens apply (shell z 5 < this 8 < dialogs 10).
 return <ThemeProvider className="pos-trialroot">
  <style href="pos-trial-ended" precedence="default">{CSS}</style>
  {consulting
   ?<div className="pos-readonly" role="status" data-testid="trial-read-only"><span>{t.bar}</span><button type="button" onClick={onOffers}>{t.barAction}</button></div>
   :<div className="pos-trialend" role="dialog" aria-modal="true" aria-labelledby="pos-trialend-title" data-testid="trial-ended">
    <section className="pos-trialend__card">
     <h1 id="pos-trialend-title">{t.title}</h1>
     <p>{t.lead}</p>
     <div className="pos-trialend__actions">
      <button type="button" className="is-primary" autoFocus onClick={onOffers}>{t.offers}</button>
      <button type="button" onClick={()=>setConsulting(true)}>{t.consult}</button>
      <button type="button" onClick={onExport}>{t.export}</button>
     </div>
     <p className="pos-trialend__note">{t.note}</p>
    </section>
   </div>}
 </ThemeProvider>;
}
