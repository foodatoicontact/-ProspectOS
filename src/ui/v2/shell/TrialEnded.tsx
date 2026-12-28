'use client';
// Fin d'essai (owner decision, 5 Dec. 2026; migration 062): when the account's access has ended, a full screen replaces the
// dismissible banner: the offers, the data export and « Consulter mes données ». Nothing is deleted: consulting opens the
// app in read-only mode, with a permanent bar (no close button) that leads back to the offers. The server and the database
// refuse any change meanwhile (src/server/read-only.ts); this screen only says so. Choosing an offer opens the existing
// offers dialog (above this screen); it never starts a payment by itself.
import {useState,type ReactNode} from 'react';
import {ThemeProvider} from '../ThemeProvider.tsx';
import {useWatch,type WatchRead} from '../watch/state.ts';
import type {Locale} from '../../../i18n/locale.ts';

// Owner decision (20 Dec. 2026): the 7-day trial is the watch's trial. The watch comes first (179 € per month per region,
// « Recevoir une démo et un devis » until the online watch is live), then the software (Solo, Pro) for those who prefer to
// search themselves. No long dash anywhere.
// Owner request (28 Dec. 2026): where the watch can be bought online, the button leads to it; and someone who already pays for a watch
// is told that it goes on, instead of being offered it.
const TEXT={
 fr:{title:'Votre essai est terminé',lead:'Vos entreprises, leurs sources et vos statuts sont conservés.',
  watch:'Continuer avec la veille : chaque lundi, les entreprises à appeler dans votre zone, avec la raison et la source officielle. 179 € par mois par région, sans engagement.',
  demo:'Recevoir une démo et un devis',self:'Ou chercher vous-même : le logiciel en libre-service : Solo 49 €/mois, Pro 99 €/mois.',offers:'Voir Solo et Pro',
  activate:'Activer ma veille',mine:'Votre veille est en pause : le dernier paiement n’a pas abouti.',openMine:'Ouvrir « Votre veille »',
  onTitle:'Votre veille est active',onLead:'Votre essai est terminé. Vos entreprises de la semaine sont dans « Votre veille ».',
  failTitle:'Votre espace ne s’ouvre pas',failLead:'Nous n’avons pas pu lire votre abonnement. Rien n’est perdu.',retry:'Réessayer',
  consult:'Consulter mes données',export:'Exporter mes données',note:'Sans offre, ProspectOS reste en lecture seule : rien n’est supprimé.',
  bar:'Lecture seule. Votre essai est terminé.',barAction:'Continuer avec la veille'},
 en:{title:'Your trial has ended',lead:'Your companies, their sources and your statuses are kept.',
  watch:'Continue with the watch: every Monday, the companies to call in your area, with the reason and the official source. €179 per month per region, no commitment.',
  demo:'Get a demo and a quote',self:'Or search yourself: the self-service software: Solo €49/month, Pro €99/month.',offers:'See Solo and Pro',
  activate:'Start my watch',mine:'Your watch is paused: the last payment did not go through.',openMine:'Open “Your watch”',
  onTitle:'Your watch is active',onLead:'Your trial has ended. Your companies of the week are in “Your watch”.',
  failTitle:'Your space did not open',failLead:'We could not read your subscription. Nothing is lost.',retry:'Try again',
  consult:'View my data',export:'Export my data',note:'Without a plan, ProspectOS stays read-only: nothing is deleted.',
  bar:'Read-only. Your trial has ended.',barAction:'Continue with the watch'},
} as const;
const DEMO_HREF='/demande-veille',WATCH_HREF='/veille';

// One style with the homepage (owner request, 27 Dec. 2026): a page of paper, not a card; one main button, the rest in links.
const CSS=`
.pos-ui.pos-app.pos-trialroot{display:contents}
.pos-ui .pos-trialend{position:fixed;inset:0;z-index:8;overflow:auto;padding:var(--pos-space-7) var(--pos-space-4);background:var(--pos-bg);color:var(--pos-text-1)}
.pos-ui .pos-trialend__page{display:grid;gap:var(--pos-space-4);width:100%;max-width:560px;margin:0 auto}
.pos-ui .pos-trialend__page h1{margin:0;font-size:var(--pos-text-3xl);text-wrap:balance}
.pos-ui .pos-trialend__page p{margin:0;text-wrap:pretty}
.pos-ui .pos-trialend__self{display:grid;justify-items:start;gap:var(--pos-space-2);padding-top:var(--pos-space-4);border-top:1px solid var(--pos-hairline)}
.pos-ui .pos-trialend__links{display:flex;flex-wrap:wrap;gap:0 var(--pos-space-5)}
.pos-ui .pos-trialend__page .pos-trialend__note{font-size:var(--pos-text-sm);color:var(--pos-text-2)}
.pos-ui .pos-readonly{position:fixed;left:0;right:0;bottom:calc(var(--pos-bottomnav-h,60px) + env(safe-area-inset-bottom,0px));z-index:8;display:flex;flex-wrap:wrap;align-items:center;gap:0 var(--pos-space-4);
 padding:var(--pos-space-1) var(--pos-space-4);background:var(--pos-surface-card);color:var(--pos-text-1);border-top:1px solid var(--pos-border-strong)}
/* The end of every page stays above the bar. */
body:has(.pos-readonly) .pos-ui .pos-app__main{padding-bottom:calc(var(--pos-bottomnav-h,60px) + env(safe-area-inset-bottom,0px) + 88px)}
@media (min-width:1024px){.pos-ui .pos-readonly{left:auto;right:24px;bottom:24px;border:1px solid var(--pos-border-strong);border-radius:var(--pos-radius-md)}
 body:has(.pos-readonly) .pos-ui .pos-app__main{padding-bottom:88px}
 .pos-ui .pos-trialend__page h1{font-size:var(--pos-text-4xl)}}
`;

type Actions={onOffers:()=>void;onExport:()=>void};
export function TrialEnded({api,locale,...actions}:{api?:(path:string)=>Promise<any>;locale:Locale}&Actions){
 const read=useWatch(api,true),[consulting,setConsulting]=useState(false);
 // Nothing is said before knowing, so a customer of the watch never sees « Votre essai est terminé ».
 return read&&<TrialEndedView read={read} locale={locale} consulting={consulting} onConsult={()=>setConsulting(true)} {...actions}/>;
}
export function TrialEndedView({read,locale,consulting=false,onConsult,onOffers,onExport}:{read:WatchRead;locale:Locale;consulting?:boolean;onConsult:()=>void}&Actions){
 const t=TEXT[locale==='en'?'en':'fr'],watch=read.state;
 // Owner decision (28 Dec. 2026): a paid watch keeps « Aujourd'hui », the records and the follow-up open: no screen, and not the older
 // banner of an ended access. Without a project, there is nothing to work on here: their companies are on « Votre veille ».
 if(read.open&&!read.noProject)return <style href="pos-watch-open" precedence="default">{'.pos-ui.pos-app .pos-legacy .paywall-banner{display:none}'}</style>;
 const main=(label:string,href:string)=><a className="pos-btn pos-btn--primary pos-btn--lg" href={href} autoFocus>{label}</a>;
 const offers=<div className="pos-trialend__self"><p>{t.self}</p><button type="button" className="pos-textlink" onClick={onOffers}>{t.offers}</button></div>;
 const exported=<button type="button" className="pos-textlink" onClick={onExport}>{t.export}</button>;
 const data=<div className="pos-trialend__self"><p className="pos-trialend__note">{t.note}</p>
  <div className="pos-trialend__links"><button type="button" className="pos-textlink" onClick={onConsult}>{t.consult}</button>{exported}</div></div>;
 const page=(title:string,lead:string,children:ReactNode)=><div className="pos-trialend" role="dialog" aria-modal="true" aria-labelledby="pos-trialend-title" data-testid="trial-ended">
  <section className="pos-trialend__page"><h1 id="pos-trialend-title">{title}</h1><p>{lead}</p>{children}</section></div>;
 // Rendered outside the shell (like the dialogs): its own theme root, so the colour tokens apply (shell z 5 < this 8 < dialogs 10).
 return <ThemeProvider className="pos-app pos-trialroot">
  <style href="pos-trial-ended" precedence="default">{CSS}</style>
  {read.open?page(t.onTitle,t.onLead,<>{main(t.openMine,WATCH_HREF)}{offers}<div className="pos-trialend__links">{exported}</div></>)
  :consulting?<div className="pos-readonly" role="status" data-testid="trial-read-only"><span>{t.bar}</span>{watch==='mine'?<a className="pos-textlink" href={WATCH_HREF}>{t.openMine}</a>:<button type="button" className="pos-textlink" onClick={onOffers}>{t.barAction}</button>}</div>
  :read.failed?page(t.failTitle,t.failLead,<><button type="button" className="pos-btn pos-btn--primary pos-btn--lg" onClick={()=>window.location.reload()} autoFocus>{t.retry}</button>{offers}{data}</>)
  :page(t.title,t.lead,<><p>{read.unpaid?t.mine:t.watch}</p>{main(watch==='mine'?t.openMine:watch==='online'?t.activate:t.demo,watch==='none'?DEMO_HREF:WATCH_HREF)}{offers}{data}</>)}
 </ThemeProvider>;
}
