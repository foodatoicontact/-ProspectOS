// WEB-2 — styles of the ProspectOS 2.0 public site, inlined by PublicSiteShell (a <style> element, never a CSS import: a page
// that does not render the v2 envelope keeps exactly its previous stylesheets). Scoped to .pos-ui.pos-public, tokens only
// (no literal colour), so app/globals.css (the legacy green / beige look) is overridden wherever it would leak in.
// Owner request (27 Dec. 2026): the homepage's style everywhere. The colours, typefaces and corners are the homepage's own
// (src/ui/v2/home/palette.ts, given to every page by the shell): night for the header, the title and the footer, paper for
// the rest, ink for the one main button, lines instead of cards. Pink says « this has just changed », once.
export const PUBLIC_CSS=String.raw`
.pos-ui.pos-public{--pos-public-gutter:20px;--pos-public-max:1180px;--pos-public-reading:720px;min-height:100vh;min-height:100dvh;
 background:var(--pos-bg);color:var(--pos-text-1);font-family:var(--pos-font-ui);font-size:var(--pos-text-base);
 line-height:var(--pos-leading-normal);-webkit-font-smoothing:antialiased;overflow-x:clip}
.pos-ui.pos-public *,.pos-ui.pos-public *::before,.pos-ui.pos-public *::after{box-sizing:border-box}
.pos-ui.pos-public :where(h1,h2,h3,h4){font-family:var(--pos-font-display);font-weight:var(--pos-weight-regular);color:var(--pos-text-1);letter-spacing:0;line-height:1;margin:0;text-wrap:balance}
.pos-ui.pos-public :where(p){line-height:var(--pos-leading-normal)}
/* Neutralise the bare-element rules of app/globals.css (footer flex 9 px, h1/h2 margins, small) inside the public site, at a
   specificity (0,1,1) that beats them and loses to every class rule below and in home.css. */
.pos-public :is(h1,h2,h3,h4){margin:0;letter-spacing:0}
.pos-public footer{display:block;justify-content:normal;gap:0;font-size:inherit;color:inherit}
.pos-public small{font-size:var(--pos-text-sm);color:var(--pos-text-3)}
.pos-ui.pos-public a:not([class]){color:var(--pos-accent);text-decoration:underline;text-decoration-thickness:1px;text-underline-offset:3px}
.pos-ui.pos-public a:not([class]):hover{color:var(--pos-accent-hover);text-decoration-thickness:2px}
.pos-ui.pos-public :focus-visible{outline:3px solid var(--pos-focus);outline-offset:3px}
.pos-ui.pos-public :focus:not(:focus-visible){outline:none}
.pos-ui.pos-public [id]{scroll-margin-top:24px}
@media (prefers-reduced-motion:no-preference){html:has(.pos-ui.pos-public){scroll-behavior:smooth}}
.pos-ui .pos-public__wrap{width:100%;max-width:calc(var(--pos-public-max) + 2 * var(--pos-public-gutter));margin:0 auto;padding-inline:var(--pos-public-gutter)}
.pos-ui .pos-public__sr,.pos-ui.pos-public .sr-only{position:absolute;width:1px;height:1px;margin:-1px;padding:0;overflow:hidden;clip:rect(0 0 0 0);white-space:nowrap;border:0}

/* Logo */
.pos-ui .pos-mark{width:30px;height:30px;border-radius:4px;display:inline-flex;align-items:center;justify-content:center;flex-shrink:0;background:var(--pos-mark-bg)}
.pos-ui .pos-mark svg{fill:none;stroke:var(--pos-mark-fg);stroke-width:2.2;stroke-linecap:round;stroke-linejoin:round}
.pos-ui .pos-mark circle{fill:var(--pos-mark-fg);stroke:none}
.pos-ui.pos-public a.pos-public__brand{display:inline-flex;align-items:center;gap:10px;min-height:44px;color:var(--pos-text-1);text-decoration:none;
 font-family:var(--pos-font-ui);font-weight:650;font-size:var(--pos-text-lg)}

/* Buttons (links or buttons): ink for the main one, outlined for the others; 44 px targets. */
.pos-ui.pos-public .pos-pbtn{display:inline-flex;align-items:center;justify-content:center;gap:var(--pos-space-2);min-height:44px;
 padding:0 var(--pos-space-4);border:1px solid transparent;border-radius:var(--pos-radius-md);font:inherit;font-weight:600;
 font-size:var(--pos-text-base);line-height:1.2;text-decoration:none;cursor:pointer;text-align:center;
 transition:background-color var(--pos-dur-fast) var(--pos-ease-standard),border-color var(--pos-dur-fast) var(--pos-ease-standard)}
.pos-ui.pos-public .pos-pbtn--lg{min-height:58px;padding:var(--pos-space-2) 26px;font-size:var(--pos-text-lg)}
.pos-ui.pos-public .pos-pbtn--sm{padding:0 var(--pos-space-3);font-size:var(--pos-text-sm)}
.pos-ui.pos-public .pos-pbtn--primary{background:var(--pos-accent);color:var(--pos-on-accent)}
.pos-ui.pos-public .pos-pbtn--primary:hover{background:var(--pos-accent-hover);color:var(--pos-on-accent)}
.pos-ui.pos-public .pos-pbtn--secondary{background:var(--pos-surface-card);color:var(--pos-text-1);border-color:var(--pos-border-strong)}
.pos-ui.pos-public .pos-pbtn--secondary:hover{background:var(--pos-surface-inset);color:var(--pos-text-1)}

/* ── Header ─────────────────────────────────────────────────────────────────────────────────────────── */
.pos-ui .pos-public__top{position:relative;z-index:5;background:var(--pos-bg);color:var(--pos-text-1)}
.pos-ui .pos-public__bar{display:flex;align-items:center;gap:var(--pos-space-2);min-height:64px;position:relative}
.pos-ui .pos-public__bar>.pos-public__brand{margin-right:auto}
.pos-ui .pos-public__nav{display:none;align-items:center;gap:var(--pos-space-1)}
.pos-ui.pos-public a.pos-public__navlink{display:inline-flex;align-items:center;min-height:44px;padding:0 var(--pos-space-3);border-radius:var(--pos-radius-md);
 color:var(--pos-text-2);font-weight:var(--pos-weight-semibold);text-decoration:none}
.pos-ui.pos-public a.pos-public__navlink:hover{background:var(--pos-accent-soft);color:var(--pos-text-1)}
.pos-ui .pos-public__locale .locale-switch{display:inline-flex;border:1px solid var(--pos-border);border-radius:var(--pos-radius-md);overflow:hidden;background:var(--pos-surface-card)}
.pos-ui.pos-public .pos-public__locale .locale-switch>*{display:inline-flex;align-items:center;justify-content:center;min-width:40px;min-height:44px;padding:0 6px;border:0;border-radius:0;
 background:transparent;color:var(--pos-text-2);font:inherit;font-size:var(--pos-text-xs);font-weight:var(--pos-weight-bold);text-decoration:none;cursor:pointer}
.pos-ui.pos-public .pos-public__locale .locale-switch>*:hover{background:var(--pos-accent-soft);color:var(--pos-text-1)}
.pos-ui.pos-public .pos-public__locale .locale-switch>.active{background:var(--pos-accent-soft);color:var(--pos-accent);text-decoration:underline;text-decoration-thickness:2px;text-underline-offset:4px}
.pos-ui.pos-public .pos-public__locale .locale-switch>*:focus-visible{outline-offset:-2px}
.pos-ui .pos-public__menu{position:static}
.pos-ui .pos-public__menu>summary{display:inline-flex;align-items:center;justify-content:center;width:44px;height:44px;border-radius:var(--pos-radius-md);
 list-style:none;cursor:pointer;color:var(--pos-text-1);border:1px solid var(--pos-border)}
.pos-ui .pos-public__menu>summary::-webkit-details-marker{display:none}
.pos-ui .pos-public__menu>summary svg{fill:none;stroke:currentColor;stroke-width:2;stroke-linecap:round}
.pos-ui .pos-public__menu[open]>summary{background:var(--pos-accent-soft)}
.pos-ui .pos-public__menu-panel{position:absolute;right:var(--pos-public-gutter);top:calc(100% + 4px);display:flex;flex-direction:column;align-items:stretch;gap:var(--pos-space-2);
 min-width:200px;padding:var(--pos-space-3);border-radius:var(--pos-radius-lg);background:var(--pos-surface-card);border:1px solid var(--pos-border)}
@media (min-width:640px){
 .pos-ui .pos-public__nav{display:flex}
 .pos-ui .pos-public__menu{display:none}
}
@media (max-width:359px){.pos-ui .pos-public__bar>.pos-public__brand>span:not(.pos-mark){position:absolute;width:1px;height:1px;overflow:hidden;clip:rect(0 0 0 0);white-space:nowrap}}

/* ── Title on night, then sections on paper separated by lines ──────────────────────────────────────── */
.pos-ui .pos-public__hero{padding:var(--pos-space-5) 0 var(--pos-space-8);background:var(--pos-bg);color:var(--pos-text-1)}
.pos-ui .pos-public__eyebrow{margin:0 0 var(--pos-space-3);font-size:var(--pos-text-sm);color:var(--pos-text-2)}
.pos-ui .pos-public__h1{max-width:17em;font-size:clamp(42px,11.6vw,72px);line-height:.98}
.pos-ui .pos-public__lead{margin:var(--pos-space-5) 0 0;max-width:36em;font-size:var(--pos-text-lg);color:var(--pos-text-1);line-height:1.45}
.pos-ui .pos-public__first{margin:var(--pos-space-5) 0 0}
.pos-ui .pos-public__meta{margin:var(--pos-space-4) 0 0;font-size:var(--pos-text-sm);color:var(--pos-text-3)}
.pos-ui .pos-public__section{padding:var(--pos-space-7) 0}
.pos-ui .pos-public__card{padding:var(--pos-space-4) 0;border-top:1px solid var(--pos-border)}

.pos-ui.pos-public .pos-public__block>h2{margin:0 0 var(--pos-space-5);font-size:clamp(34px,8.6vw,46px)}
.pos-ui .pos-public__figure{margin:0;max-width:640px}
.pos-ui .pos-public__figure img{display:block;width:100%;height:auto;border:1px solid var(--pos-border)}
.pos-ui .pos-public__figure figcaption{margin-top:var(--pos-space-2);font-size:var(--pos-text-sm);color:var(--pos-text-3)}

/* Long-form reading (SEO articles, legal text): 720 px of text, one line above each part. */
.pos-ui .pos-public__prose{font-size:var(--pos-text-md);line-height:1.6;color:var(--pos-text-2)}
.pos-ui .pos-public__prose>section>*,.pos-ui .pos-public__prose>:not(section){max-width:var(--pos-public-reading)}
.pos-ui .pos-public__prose>section{padding-top:var(--pos-space-5);border-top:2px solid var(--pos-text-1)}
.pos-ui .pos-public__prose>section+section{margin-top:var(--pos-space-8)}
.pos-ui .pos-public__hero+.pos-public__section .pos-public__prose>section:first-child{padding-top:0;border-top:0}
.pos-ui .pos-public__prose h2{margin:0 0 var(--pos-space-5);font-size:clamp(34px,8.6vw,46px)}
.pos-ui .pos-public__prose h3{margin:var(--pos-space-6) 0 var(--pos-space-2);font-family:var(--pos-font-ui);font-size:var(--pos-text-lg);font-weight:650;line-height:1.3;color:var(--pos-text-1)}
.pos-ui .pos-public__prose p{margin:0 0 var(--pos-space-4)}
.pos-ui .pos-public__prose ul,.pos-ui .pos-public__prose ol{margin:0 0 var(--pos-space-5);padding-left:22px}
.pos-ui .pos-public__prose li{margin-bottom:var(--pos-space-2)}
.pos-ui .pos-public__prose li::marker{color:var(--pos-text-1)}
.pos-ui .pos-public__prose b,.pos-ui .pos-public__prose strong{color:var(--pos-text-1)}
.pos-ui.pos-public .pos-public__prose a{font-weight:600;text-decoration:underline;text-underline-offset:3px;text-decoration-thickness:1px}
.pos-ui .pos-public__prose .seo-callout{margin:var(--pos-space-5) 0;padding:var(--pos-space-4) 0;border:0;border-top:1px solid var(--pos-border-strong);border-bottom:1px solid var(--pos-border-strong);border-radius:0;background:none}
.pos-ui .pos-public__prose .seo-callout p{margin:0}
.pos-ui .pos-public__prose .seo-callout .seo-callout-title{margin-bottom:var(--pos-space-1);font-family:var(--pos-font-ui);font-weight:650;font-size:var(--pos-text-lg);color:var(--pos-text-1)}
.pos-ui .pos-public__prose .seo-table{margin:var(--pos-space-5) 0;overflow-x:auto}
.pos-ui .pos-public__prose .seo-table table{width:100%;border-collapse:collapse;font-size:var(--pos-text-sm)}
.pos-ui .pos-public__prose .seo-table caption{padding:0 0 var(--pos-space-3);text-align:left;font-weight:600;color:var(--pos-text-1)}
.pos-ui .pos-public__prose .seo-table :is(th,td){padding:var(--pos-space-3) var(--pos-space-4) var(--pos-space-3) 0;text-align:left;vertical-align:top;border-top:1px solid var(--pos-border);background:none}
.pos-ui .pos-public__prose .seo-table thead th{border-top:2px solid var(--pos-text-1);color:var(--pos-text-2);font-size:var(--pos-text-sm);font-weight:600;letter-spacing:0;text-transform:none}
.pos-ui .pos-public__prose .seo-table tbody th{color:var(--pos-text-1);font-weight:600;min-width:9rem}
.pos-ui .pos-public__prose .muted{font-size:var(--pos-text-md);color:var(--pos-text-3)}

/* FAQ: every question and answer visible (indexable), a line between two. */
.pos-ui .pos-public__faq{display:grid}
.pos-ui .pos-public__faq .pos-public__card:first-child{padding-top:0;border-top:0}
.pos-ui .pos-public__faq .pos-public__card h3{margin:0 0 var(--pos-space-2)}
.pos-ui .pos-public__faq .pos-public__card p{margin:0}

/* Closing call to action */
.pos-ui .pos-public__cta,.pos-ui.pos-public .seo-cta{padding:var(--pos-space-5) 0 var(--pos-space-8);background:transparent;border-radius:0}
.pos-ui .pos-public__cta-panel{padding-top:var(--pos-space-5);border-top:2px solid var(--pos-text-1)}
.pos-ui.pos-public .pos-public__cta-panel h2{margin:0;max-width:18em;font-size:clamp(38px,10vw,56px)}
.pos-ui .pos-public__cta-panel p{margin:var(--pos-space-3) 0 var(--pos-space-5);max-width:36em;color:var(--pos-text-2);font-size:var(--pos-text-md)}
.pos-ui .pos-public__cta-panel p.pos-public__cta-links{margin:var(--pos-space-3) 0 0;font-size:var(--pos-text-base)}
.pos-ui .pos-public__cta-links a{color:var(--pos-accent);font-weight:600;text-decoration:underline;text-underline-offset:3px;display:inline-block;min-height:44px;line-height:44px}

/* Related pages: plain links, one per line. */
.pos-ui .pos-public__related{padding:0 0 var(--pos-space-9)}
.pos-ui .pos-public__related-h{display:block;margin:0 0 var(--pos-space-2);font-size:var(--pos-text-base);font-weight:650;color:var(--pos-text-1)}
.pos-ui .pos-public__related-list{display:grid;gap:0 var(--pos-space-6);border-top:1px solid var(--pos-border)}
.pos-ui.pos-public a.pos-public__related-link{display:flex;align-items:center;min-height:52px;padding:var(--pos-space-2) 0;border-bottom:1px solid var(--pos-border);color:var(--pos-text-1);font-weight:600;
 text-decoration:underline;text-decoration-thickness:1px;text-underline-offset:4px}
.pos-ui.pos-public a.pos-public__related-link:hover{text-decoration-thickness:2px}

/* ── Footer ─────────────────────────────────────────────────────────────────────────────────────────── */
.pos-ui.pos-public .pos-public__footer{margin-top:0;background:var(--pos-bg);color:var(--pos-text-1)}
.pos-ui .pos-public__footer-grid{display:grid;gap:var(--pos-space-6);padding-top:var(--pos-space-8);padding-bottom:var(--pos-space-6)}
.pos-ui .pos-public__footer-h{margin:0 0 var(--pos-space-2);font-size:var(--pos-text-sm);font-weight:650;color:var(--pos-text-1)}
.pos-ui .pos-public__footer ul{list-style:none;margin:0;padding:0;display:grid;gap:0 var(--pos-space-5);grid-template-columns:repeat(auto-fill,minmax(200px,1fr))}
.pos-ui.pos-public .pos-public__footer ul a{display:inline-flex;align-items:center;min-height:44px;color:var(--pos-text-2);text-decoration:none;font-size:var(--pos-text-sm)}
.pos-ui.pos-public .pos-public__footer ul a:hover{color:var(--pos-accent);text-decoration:underline}
.pos-ui .pos-public__copy{padding-top:var(--pos-space-4);padding-bottom:var(--pos-space-6);border-top:1px solid var(--pos-hairline);font-size:var(--pos-text-sm);color:var(--pos-text-3)}

/* ── /tarifs: the existing offers block (same markup and words), one line per offer ─────────────────── */
.pos-ui .pos-public__offers{padding:var(--pos-space-7) 0 0}
.pos-ui.pos-public .pricing-page{display:grid;gap:0;margin:0}
.pos-ui.pos-public .pricing-trial{display:grid;gap:var(--pos-space-4);margin:0 0 var(--pos-space-8);padding:var(--pos-space-5) 0 0;border:0;border-top:2px solid var(--pos-text-1);border-radius:0;background:none}
.pos-ui.pos-public .pricing-trial p{margin:0}
.pos-ui.pos-public .pricing-trial-title{font-family:var(--pos-font-display);font-size:clamp(32px,8.4vw,44px);line-height:1;color:var(--pos-text-1);text-wrap:balance}
.pos-ui.pos-public .pricing-trial-title b{font-weight:var(--pos-weight-regular)}
.pos-ui.pos-public .pricing-trial .muted{margin-top:var(--pos-space-3);max-width:36em;font-size:var(--pos-text-md);color:var(--pos-text-2)}
.pos-ui.pos-public .pricing-trial p a{display:inline-flex;align-items:center;min-height:44px;font-weight:600}
.pos-ui.pos-public .pricing-cards{display:grid;grid-template-columns:minmax(0,1fr);gap:0 var(--pos-space-8);border-top:2px solid var(--pos-text-1)}
.pos-ui.pos-public .plan-card,.pos-ui.pos-public .plan-card:is(:hover,.plan-emphasis){display:flex;flex-direction:column;gap:var(--pos-space-3);padding:var(--pos-space-5) 0 var(--pos-space-6);border:0;border-bottom:1px solid var(--pos-border);border-radius:0;background:none;box-shadow:none}
.pos-ui.pos-public .plan-head h3{font-size:34px}
.pos-ui.pos-public .plan-price{margin:0;display:flex;align-items:baseline;gap:8px;color:var(--pos-text-2)}
.pos-ui.pos-public .plan-price b{font-family:var(--pos-font-display);font-size:56px;font-weight:var(--pos-weight-regular);letter-spacing:0;line-height:1;color:var(--pos-text-1)}
.pos-ui.pos-public .plan-price span{font-size:var(--pos-text-base);color:var(--pos-text-2)}
.pos-ui.pos-public .plan-for{margin:0;font-size:var(--pos-text-base);color:var(--pos-text-2)}
.pos-ui.pos-public :is(.plan-quotas,.plan-points){list-style:none;margin:0;padding:0;display:grid;gap:var(--pos-space-1);border:0;font-size:var(--pos-text-base);line-height:1.45}
.pos-ui.pos-public :is(.plan-quotas,.plan-points) li{position:static;padding:0;color:var(--pos-text-1);font-weight:var(--pos-weight-regular)}
.pos-ui.pos-public :is(.plan-quotas,.plan-points) li::before{content:none}
.pos-ui.pos-public .plan-quotas li{font-weight:600}
.pos-ui.pos-public .plan-points li{color:var(--pos-text-2)}
.pos-ui.pos-public .plan-cta{margin-top:auto;padding-top:var(--pos-space-2)}
.pos-ui.pos-public .plan-cta .button,.pos-ui.pos-public .pricing-trial .primary{display:flex;align-items:center;justify-content:center;width:100%;min-height:50px;padding:var(--pos-space-2) var(--pos-space-5);
 border-radius:var(--pos-radius-md);border:1px solid var(--pos-border-strong);background:var(--pos-surface-card);color:var(--pos-text-1);font-weight:600;box-shadow:none;
 font-size:var(--pos-text-md);text-decoration:none;text-align:center}
.pos-ui.pos-public .plan-cta .button:hover{background:var(--pos-surface-inset);color:var(--pos-text-1)}
.pos-ui.pos-public .pricing-trial .primary{min-height:58px;background:var(--pos-accent);border-color:transparent;color:var(--pos-on-accent);font-size:var(--pos-text-lg)}
.pos-ui.pos-public .pricing-trial .primary:hover{background:var(--pos-accent-hover);color:var(--pos-on-accent)}
.pos-ui.pos-public .pricing-team{margin:0;padding:var(--pos-space-4) 0;border-bottom:1px solid var(--pos-border);max-width:none;font-size:var(--pos-text-base);line-height:1.5;color:var(--pos-text-2)}
.pos-ui.pos-public .pricing-team b{color:var(--pos-text-1)}
.pos-ui.pos-public .pricing-note{margin:var(--pos-space-4) 0 0;max-width:48em;font-size:var(--pos-text-sm);color:var(--pos-text-3)}

/* ── Legal pages: the text untouched, a calm reading layout ────────────────────────────────────────── */
.pos-ui .pos-public__legal-nav{display:flex;flex-wrap:wrap;gap:0 var(--pos-space-5);margin-top:var(--pos-space-4)}
.pos-ui.pos-public .pos-public__legal-nav a{display:inline-flex;align-items:center;min-height:44px;color:var(--pos-text-2);font-weight:600;font-size:var(--pos-text-base);text-decoration:none}
.pos-ui.pos-public .pos-public__legal-nav a:hover{color:var(--pos-text-1);text-decoration:underline;text-underline-offset:6px}
.pos-ui.pos-public .pos-public__legal-nav a[aria-current="page"]{color:var(--pos-text-1);text-decoration:underline;text-decoration-thickness:2px;text-underline-offset:6px}
.pos-ui .pos-public__toc{max-width:var(--pos-public-reading);margin:0 0 var(--pos-space-7);border:solid var(--pos-border-strong);border-width:1px 0}
.pos-ui .pos-public__toc>summary{display:flex;align-items:center;justify-content:space-between;min-height:56px;list-style:none;cursor:pointer;font-weight:650;color:var(--pos-text-1)}
.pos-ui .pos-public__toc>summary::-webkit-details-marker{display:none}
.pos-ui .pos-public__toc>summary::after{content:'+';font-size:26px;font-weight:400;line-height:1}
.pos-ui .pos-public__toc[open]>summary::after{content:'−'}
.pos-ui .pos-public__toc ol{margin:0 0 var(--pos-space-3);padding-left:20px;font-size:var(--pos-text-sm);line-height:1.5}
.pos-ui .pos-public__toc li{margin:0}
.pos-ui.pos-public .pos-public__toc a{display:block;padding:12px 0;line-height:1.35;color:var(--pos-text-2);text-decoration:none}
.pos-ui.pos-public .pos-public__toc a:hover{color:var(--pos-accent);text-decoration:underline}
.pos-ui .pos-public__legal h2{font-size:clamp(30px,7.6vw,38px)}
.pos-ui.pos-public .pos-public__legal .missing{color:var(--pos-text-1);font-weight:650;text-decoration:underline;text-decoration-style:dotted;text-underline-offset:4px;background:none;padding:0}

/* ── Wider screens ──────────────────────────────────────────────────────────────────────────────────── */
@media (min-width:480px){.pos-ui.pos-public .pricing-trial .primary,.pos-ui.pos-public .plan-cta .button{width:fit-content}}
@media (min-width:768px){
 .pos-ui.pos-public{--pos-public-gutter:36px}
 .pos-ui .pos-public__hero{padding:var(--pos-space-7) 0 var(--pos-space-9)}
 .pos-ui.pos-public .pricing-cards{grid-template-columns:repeat(2,minmax(0,1fr))}
 .pos-ui .pos-public__related-list{grid-template-columns:repeat(2,minmax(0,1fr))}
 .pos-ui .pos-public__footer-grid{grid-template-columns:minmax(0,.6fr) minmax(0,1.6fr) minmax(0,.8fr)}
}
@media (min-width:1100px){
 .pos-ui.pos-public{--pos-public-gutter:clamp(36px,4.4vw,64px)}
 /* The title of a part on the left, its text on the right, as on the homepage. */
 .pos-ui .pos-public__prose>section{display:grid;grid-template-columns:minmax(0,5fr) minmax(0,8fr);column-gap:64px}
 .pos-ui .pos-public__prose>section>*{grid-column:2}
 .pos-ui .pos-public__prose>section>h2{grid-column:1;grid-row:1/span 60;align-self:start}
 .pos-ui .pos-public__prose>section>h2+*{margin-top:0}
}

/* ── Accessibility fallbacks ────────────────────────────────────────────────────────────────────────── */
@media (prefers-reduced-motion:reduce){.pos-ui.pos-public .pos-pbtn{transition:none}}
@media (prefers-reduced-transparency:reduce){.pos-ui .pos-public__top{background:var(--pos-bg)}}
@media (prefers-contrast:more){
 .pos-ui.pos-public.pos-canvas{--pos-border:var(--pos-border-strong);--pos-hairline:var(--pos-border-strong);--pos-text-3:var(--pos-text-2)}
}
@media (forced-colors:active){
 .pos-ui.pos-public .pos-pbtn,.pos-ui .pos-public__menu>summary,.pos-ui.pos-public .pos-public__locale .locale-switch>*,.pos-ui.pos-public .plan-cta .button,.pos-ui.pos-public .pricing-trial .primary{border:1px solid ButtonText}
 .pos-ui.pos-public .pos-public__locale .locale-switch>.active,.pos-ui.pos-public .pos-public__legal-nav a[aria-current="page"]{outline:2px solid Highlight;outline-offset:-3px}
 .pos-ui.pos-public :focus-visible{outline-color:Highlight}
}
`;
