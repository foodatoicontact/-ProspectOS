'use client';
// Fin d'essai (owner decision, 5 Dec. 2026; migration 062): when the account's access has ended, a full screen replaces the
// dismissible banner: the offers, the data export and « Consulter mes données ». Nothing is deleted: consulting opens the
// app in read-only mode, with a permanent bar (no close button) that leads back to the offers. The server and the database
// refuse any change meanwhile (src/server/read-only.ts); this screen only says so. Choosing an offer opens the existing
// offers dialog (above this screen); it never starts a payment by itself.
import {useState} from 'react';
import {ThemeProvider} from '../ThemeProvider.tsx';
import type {Locale} from '../../../i18n/locale.ts';

// Owner decision (20 Dec. 2026): the 7-day trial is the watch's trial. The watch comes first (179 € per month per region,
// « Recevoir une démo et un devis » until the online watch is live), then the software (Solo, Pro) for those who prefer to
// search themselves. No long dash anywhere.
const TEXT={
 fr:{title:'Votre essai est terminé',lead:'Vos entreprises, leurs sources et vos statuts sont conservés.',
  watch:'Continuer avec la veille : chaque lundi, les entreprises à appeler dans votre zone, avec la raison et la source officielle. 179 € par mois par région, sans engagement.',
  demo:'Recevoir une démo et un devis',self:'Ou chercher vous-même : le logiciel en libre-service : Solo 49 €/mois, Pro 99 €/mois.',offers:'Voir Solo et Pro',
  consult:'Consulter mes données',export:'Exporter mes données',note:'Sans offre, ProspectOS reste en lecture seule : rien n’est supprimé.',
  bar:'Lecture seule. Votre essai est terminé.',barAction:'Continuer avec la veille'},
 en:{title:'Your trial has ended',lead:'Your companies, their sources and your statuses are kept.',
  watch:'Continue with the watch: every Monday, the companies to call in your area, with the reason and the official source. €179 per month per region, no commitment.',
  demo:'Get a demo and a quote',self:'Or search yourself: the self-service software: Solo €49/month, Pro €99/month.',offers:'See Solo and Pro',
  consult:'View my data',export:'Export my data',note:'Without a plan, ProspectOS stays read-only: nothing is deleted.',
  bar:'Read-only. Your trial has ended.',barAction:'Continue with the watch'},
} as const;
const DEMO_HREF='/demande-veille';

const CSS=`
.pos-ui.pos-trialroot{display:contents}
.pos-ui .pos-trialend{position:fixed;inset:0;z-index:8;display:flex;align-items:center;justify-content:center;padding:16px;background:var(--pos-bg);color:var(--pos-text-1);overflow:auto}
.pos-ui .pos-trialend__card{max-width:520px;width:100%;display:grid;gap:14px;padding:28px 24px;border-radius:20px;background:var(--pos-surface-card);border:1px solid var(--pos-border);box-shadow:var(--pos-shadow-card)}
.pos-ui .pos-trialend__card h1{margin:0;font-size:1.6rem;line-height:1.2}
.pos-ui .pos-trialend__card p{margin:0;line-height:1.5}
.pos-ui .pos-trialend__actions{display:grid;gap:10px;margin-top:6px}
.pos-ui .pos-trialend__actions button{font:inherit;font-weight:700;min-height:44px;border-radius:999px;padding:10px 18px;cursor:pointer;border:1px solid var(--pos-border-strong);background:transparent;color:inherit}
.pos-ui .pos-trialend__actions .is-primary{background:var(--pos-accent);border-color:transparent;color:var(--pos-on-accent)}
.pos-ui .pos-trialend__actions a{font:inherit;font-weight:700;min-height:44px;border-radius:999px;padding:10px 18px;display:flex;align-items:center;justify-content:center;text-decoration:none;background:var(--pos-accent);color:var(--pos-on-accent)}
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
     <p>{t.watch}</p>
     <div className="pos-trialend__actions"><a href={DEMO_HREF} autoFocus>{t.demo}</a></div>
     <p>{t.self}</p>
     <div className="pos-trialend__actions">
      <button type="button" onClick={onOffers}>{t.offers}</button>
      <button type="button" onClick={()=>setConsulting(true)}>{t.consult}</button>
      <button type="button" onClick={onExport}>{t.export}</button>
     </div>
     <p className="pos-trialend__note">{t.note}</p>
    </section>
   </div>}
 </ThemeProvider>;
}
