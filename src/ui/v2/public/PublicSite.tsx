// WEB-2 — the shared envelope of the ProspectOS 2.0 public site (docs/UI_V2.md): one header, one footer and a few layout
// pieces used by the homepage, /tarifs, the SEO pages and the legal pages. No hooks and no client directive: the server pages
// render it as static HTML with no client JavaScript; the homepage (a client page) renders the same markup.
// Styles: tokens (tokens.ts), the homepage's palette and typefaces (owner request, 27 Dec. 2026: one style) and PUBLIC_CSS
// (styles.ts) are inlined as <style> elements only when this envelope renders.
import Link from 'next/link';
import type {ReactNode} from 'react';
import {tokensCss} from '../tokens.ts';
import {PUBLIC_CSS} from './styles.ts';
import {HOME_FONT_CSS} from '../home/fonts.ts';
import {homePaletteCss} from '../home/palette.ts';
import {LEGAL_PAGES} from '../../../domain/legal.ts';
import {CONTACT_MAILTO} from '../../../domain/contact.ts';
import {SEO_NAV} from '../../../domain/seo-nav.ts';
import {QUOTE_LABEL} from '../../../domain/sale-regions.ts';
import {frSpaces,sentenceCase} from './text.ts';

const spaced=(x:ReactNode):ReactNode=>typeof x==='string'?frSpaces(x):x;
const cx=(...c:(string|false|null|undefined)[])=>c.filter(Boolean).join(' ');

export function Mark(){
 return <span className="pos-mark" aria-hidden="true"><svg viewBox="0 0 24 24" width="18" height="18"><path d="M8 19V5h5a4 4 0 0 1 0 8H8"/><circle cx="17.5" cy="17.5" r="1.6"/></svg></span>;
}

// FR | EN on the French-only server pages: plain links (no client code). English lives on the homepage, so EN leads there
// and asks it to switch (/?lang=en); FR is the current page.
export function StaticLocaleSwitch(){
 return <div className="locale-switch" role="group" aria-label="FR / EN">
  <a className="active" aria-current="true" href="#top" lang="fr">FR</a>
  <a href="/?lang=en" lang="en" hrefLang="en" aria-label="EN, English (home page)">EN</a>
 </div>;
}

// `creations`: the company-creation barometer (/creations-entreprises), the one public tool reachable from the header.
export type HeaderLabels={nav:string;home:string;pricing:string;menu:string;login:string;creations?:string};
export const HEADER_FR:HeaderLabels={nav:'Navigation principale',home:'ProspectOS, accueil',pricing:'Tarifs',menu:'Menu',login:'Me connecter',creations:'Créations d’entreprises'};

// One header for every public page: ProspectOS · Créations d’entreprises · Tarifs · FR | EN · Me connecter. Phones: the brand and
// "Me connecter" stay in the bar, the barometer, Tarifs and the language go into a native <details> menu (works without JavaScript).
export function PublicHeader({labels=HEADER_FR,locale,login}:{labels?:HeaderLabels;locale?:ReactNode;login?:ReactNode}){
 const loc=locale??<StaticLocaleSwitch/>;
 const creations=<Link className="pos-public__navlink" href="/creations-entreprises">{labels.creations??HEADER_FR.creations}</Link>;
 return <header className="pos-public__top" id="top">
  <div className="pos-public__wrap pos-public__bar">
   <Link className="pos-public__brand" href="/" aria-label={labels.home}><Mark/><span>ProspectOS</span></Link>
   <nav className="pos-public__nav" aria-label={labels.nav}>
    {creations}
    <Link className="pos-public__navlink" href="/tarifs">{labels.pricing}</Link>
    <div className="pos-public__locale">{loc}</div>
   </nav>
   <div className="pos-public__login">{login??<a className="pos-pbtn pos-pbtn--secondary pos-pbtn--sm" href="/#connexion">{labels.login}</a>}</div>
   <details className="pos-public__menu">
    <summary><svg viewBox="0 0 24 24" width="22" height="22" aria-hidden="true"><path d="M4 7h16M4 12h16M4 17h16"/></svg><span className="pos-public__sr">{labels.menu}</span></summary>
    <div className="pos-public__menu-panel">
     {creations}
     <Link className="pos-public__navlink" href="/tarifs">{labels.pricing}</Link>
     <div className="pos-public__locale">{loc}</div>
    </div>
   </details>
  </div>
 </header>;
}

export type FooterLabels={discover:string;legal:string;contact:string};
export const FOOTER_FR:FooterLabels={discover:'Découvrir ProspectOS',legal:'Informations légales',contact:'Contact'};

// One footer: every public content page (internal links help readers and search engines), the legal pages, contact.
export function PublicFooter({labels=FOOTER_FR}:{labels?:FooterLabels}){
 return <footer className="pos-public__footer">
  <div className="pos-public__wrap pos-public__footer-grid">
   <div className="pos-public__footer-brand"><Link className="pos-public__brand" href="/"><Mark/><span>ProspectOS</span></Link></div>
   <nav aria-label={labels.discover}><p className="pos-public__footer-h">{labels.discover}</p>
    <ul>{SEO_NAV.map(p=><li key={p.slug}><Link href={`/${p.slug}`}>{p.navLabel}</Link></li>)}<li><Link href="/creations-entreprises">Créations d’entreprises</Link></li><li><Link href="/prospects-de-votre-zone">3 prospects de votre zone</Link></li></ul></nav>
   <nav aria-label={labels.legal}><p className="pos-public__footer-h">{labels.legal}</p>
    <ul>{LEGAL_PAGES.map(p=><li key={p.href}><Link href={p.href}>{p.label}</Link></li>)}<li><a href={CONTACT_MAILTO}>{labels.contact}</a></li></ul></nav>
  </div>
  <div className="pos-public__wrap pos-public__copy"><span>© 2026 ProspectOS</span></div>
 </footer>;
}

// The page root: tokens, palette and public styles inlined (deduplicated by React via `href`).
export function PublicSiteShell({className,lang,header,footer,children}:{className?:string;lang?:string;header?:ReactNode;footer?:ReactNode;children:ReactNode}){
 return <div className={cx('pos-ui pos-canvas pos-public',className)} data-theme="light" lang={lang} data-testid="public-site-shell">
  <style href="pos-ui-tokens" precedence="default">{tokensCss()}</style>
  <style href="pos-public" precedence="default">{PUBLIC_CSS}</style>
  <style href="pos-public-palette" precedence="default">{HOME_FONT_CSS+homePaletteCss()}</style>
  {header??<PublicHeader/>}
  {children}
  {footer??<PublicFooter/>}
 </div>;
}

export function PublicSection({className,width='wide',children,...rest}:{className?:string;width?:'wide'|'reading';children:ReactNode}&React.HTMLAttributes<HTMLElement>){
 return <section {...rest} className={cx('pos-public__section',width==='reading'&&'pos-public__section--reading',className)}><div className="pos-public__wrap">{children}</div></section>;
}

// `first`: what the visitor came for, right under the title (the department pages, owner request of 28 Dec. 2026).
export function PublicHero({meta,first,children,...texts}:{eyebrow:string;title:ReactNode;first?:ReactNode;intro?:ReactNode;meta?:ReactNode;children?:ReactNode}){
 const eyebrow=sentenceCase(texts.eyebrow),title=spaced(texts.title),intro=spaced(texts.intro);
 return <header className="pos-public__hero"><div className="pos-public__wrap">
  <p className="pos-public__eyebrow">{eyebrow}</p>
  <h1 className="pos-public__h1">{title}</h1>
  {first}
  {intro&&<p className="pos-public__lead">{intro}</p>}
  {meta&&<p className="pos-public__meta">{meta}</p>}
  {children}
 </div></header>;
}

export function PublicCard({as:Tag='div',className,children}:{as?:'div'|'article'|'aside'|'li';className?:string;children:ReactNode}){
 return <Tag className={cx('pos-public__card',className)}>{children}</Tag>;
}

// Owner decision (20 Dec. 2026): one main button on the whole public site, « Recevoir une démo de ma zone »; the 7-day
// trial becomes a secondary link (the trial does not fill the Today screen yet, so the demo shows the zone's companies).
// A page's own link, when it is neither the demo nor the trial, stays as a secondary link.
export const DEMO_CTA=Object.freeze({href:'/demande-veille',label:'Recevoir une démo de ma zone'});
export const TRIAL_LINK=Object.freeze({href:'/#inscription',label:'Essai gratuit 7 jours'});
const isTrialHref=(h:string)=>h==='/#inscription'||h==='#inscription';
// « Demander un devis »: this button and nothing else, neither the demo nor the trial (owner decision, 2 Jan. 2027: a region sold on quote).
export function PublicCTA({href,label,className,...texts}:{title:string;text:string;href:string;label:string;className?:string}){
 const only=label===QUOTE_LABEL;
 const title=frSpaces(texts.title),text=frSpaces(texts.text);
 const own=!isTrialHref(href)&&!href.startsWith(DEMO_CTA.href);
 const primary=only||href.startsWith(DEMO_CTA.href)?href:DEMO_CTA.href;
 return <section className={cx('pos-public__cta',className)}><div className="pos-public__wrap"><div className="pos-public__cta-panel">
  <h2>{title}</h2><p>{text}</p>
  <Link href={primary} className="pos-pbtn pos-pbtn--primary pos-pbtn--lg">{only?label:DEMO_CTA.label}</Link>
  {!only&&<p className="pos-public__cta-links">{own&&<><Link href={href}>{label}</Link>{' · '}</>}<Link href={TRIAL_LINK.href}>{TRIAL_LINK.label}</Link></p>}
 </div></div></section>;
}
