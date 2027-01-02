// WEB-2 — ProspectOS 2.0 public site (docs/UI_V2.md). Pins: one build-time flag for the whole public site (no runtime
// decision, no client swap); every public route goes through one of the three envelopes (homepage, PublicSeoPage,
// LegalPage); built without the flag, those envelopes are byte-for-byte main's; the legal text, the SEO content, the prices,
// quotas, trial and plan files are untouched (hashes of main 119bb30); the shared header / footer and their links; the
// public styles are inlined only by the v2 envelope (tokens only). Browser checks (every route at 320 / 390 / 768 / 1440,
// no legacy colour, journeys, SEO parity flag OFF vs ON) run with Playwright against two builds.
import test from 'node:test';
import assert from 'node:assert/strict';
import {createHash} from 'node:crypto';
import {withoutSelfOutreach} from './self-outreach-strip.ts';
import {readFileSync,readdirSync,existsSync} from 'node:fs';
import {webV2Enabled} from '../src/ui/v2/public/flag.ts';
import {seoPages,sitemapEntries} from '../src/domain/seo.ts';
import {forDisplay,frSpaces,sentenceCase} from '../src/ui/v2/public/text.ts';

const root=new URL('../',import.meta.url);
const read=(p:string)=>readFileSync(new URL(p,root),'utf8');
const sha=(s:string)=>createHash('sha256').update(s).digest('hex');

test('flag — one build-time switch for the whole public site',()=>{
 assert.equal(webV2Enabled(undefined),false);
 assert.equal(webV2Enabled(''),false);
 assert.equal(webV2Enabled('0'),false);
 assert.equal(webV2Enabled('false'),false);
 assert.equal(webV2Enabled('1'),true);
 assert.equal(webV2Enabled(' true '),true);
 const flag=read('src/ui/v2/public/flag.ts');
 assert.match(flag,/export const WEB_V2=webV2Enabled\(process\.env\.NEXT_PUBLIC_WEB_V2_ENABLED\);/,'a literal NEXT_PUBLIC_ read: inlined by Next on the server and in the browser, decided before the first paint');
 assert.ok(!existsSync(new URL('app/api/public/web-v2-home',root)),'no runtime endpoint any more');
 for(const f of ['app/page.tsx','src/components/PublicSeoPage.tsx','src/components/LegalPage.tsx','src/ui/v2/home/HomeV2.tsx','src/ui/v2/public/PublicSite.tsx'])
  assert.doesNotMatch(read(f),/WEB_V2_HOME_ENABLED|WEB_V2_[A-Z]+_ENABLED|web-v2-home/,`${f}: a single public flag, no per-page flag`);
 assert.doesNotMatch(read('app/layout.tsx'),/WEB_V2|process\.env/,'the root layout stays flag-free');
});

test('inventory — every public page renders through one of the three envelopes',()=>{
 // Owner decision (26 nov. 2026): /cockpit is the administrator's page (migration 056), never indexed — not a public page.
 // Owner decision (26 nov. 2026, PWA): /app is the start page of the installed app (the application itself), never indexed.
 // Owner decision (13-14 Dec. 2026): /abonnement (Solo, Pro, Équipe monthly or annual) and /veille (« Votre veille ») are
 // signed-in screens of the application, never indexed — not public pages.
 const routes=readdirSync(new URL('app',root),{withFileTypes:true}).filter(d=>d.isDirectory()&&!['api','ui-v2','cockpit','app','abonnement','veille'].includes(d.name)&&existsSync(new URL(`app/${d.name}/page.tsx`,root))).map(d=>d.name);
 assert.ok(routes.length>=13,routes.join(','));
 for(const r of routes){
  const src=read(`app/${r}/page.tsx`);
  assert.ok(/<PublicSeoPage /.test(src)||/<LegalPage /.test(src),`/${r} must use PublicSeoPage or LegalPage`);
 }
 // Every SEO page has its route and is in the sitemap (the footer links to all of them).
 for(const p of seoPages){
  assert.ok(routes.includes(p.slug),`route for ${p.slug}`);
  assert.ok(sitemapEntries.some(e=>e.url.endsWith(`/${p.slug}`)),`sitemap has ${p.slug}`);
 }
 // 21 Dec. 2026: slugs and labels come from seo-nav.ts, held identical to seoPages by tests/browser-weight.test.ts, so that the
 // footer no longer makes the browser download the text of every page.
 assert.match(read('src/ui/v2/public/PublicSite.tsx'),/\{SEO_NAV\.map\(p=><li key=\{p\.slug\}><Link href=\{`\/\$\{p\.slug\}`\}>\{p\.navLabel\}<\/Link><\/li>\)\}/);
});

test('flag OFF parity — the legacy envelopes are byte-for-byte main’s once the v2 branch is set aside',()=>{
 const legacy=(p:string)=>{
  const s=read(p).split('\n// WEB-2 (docs/UI_V2.md)')[0]!.replace(/\n+$/,'\n');
  return s.split('\n').filter(l=>!/^import .*(ui\/v2\/public\/|Children,cloneElement)|if\(WEB_V2\)return </.test(l)).join('\n');
 };
 // Owner request (18 nov. 2026, SEO): the shared block renderer learns the « table » block (one case added), legacy and v2 alike.
 // Owner request (28 Dec. 2026): the v2 page may receive what the visitor came for (`first`), shown under its title. The legacy page
 // receives it and shows nothing: set aside here, exactly, everything else is still main's.
 const withoutFirst=legacy('src/components/PublicSeoPage.tsx').replace('// `first`: what the visitor came for, right under the title (the department pages).\n','')
  .replace('export function PublicSeoPage({page,first,children}:{page:SeoPage;first?:ReactNode;children?:ReactNode}){','export function PublicSeoPage({page,children}:{page:SeoPage;children?:ReactNode}){');
 assert.equal(sha(withoutFirst),'d4d4e3018903f1fda1fe09bacd525e1a8f75e9587fa487d96ae760aab28bde5f');
 assert.equal(sha(legacy('src/components/LegalPage.tsx')),'da4b65ef59aa51e03aa5994ada8ff714c510bb4d42211a7ab05dd38a87e470db');
 // The v2 branch is the first statement after the JSON-LD (SEO) or the very first one (legal): nothing else moved.
 assert.match(read('src/components/PublicSeoPage.tsx'),/\.replace\(\/<\/g,'\\\\u003c'\);\n  if\(WEB_V2\)return <SeoPageV2 page=\{page\} jsonLd=\{jsonLd\} first=\{first\}>\{children\}<\/SeoPageV2>;\n  return <main className="seo-public seo-article-page">/);
 assert.match(read('src/components/LegalPage.tsx'),/children:React\.ReactNode\}\)\{\n if\(WEB_V2\)return <LegalPageV2 title=\{title\} updated=\{updated\} currentPath=\{currentPath\}>\{children\}<\/LegalPageV2>;\n return <main className="seo-public legal-page">/);
});

test('freeze — legal text, SEO content, prices, quotas, trial, plans, i18n and demo data are main’s (119bb30)',()=>{
 // Owner decision (1 nov. 2026): the contact address becomes contact@prospectos.fr everywhere (legal.ts, the FR/EN texts, the
 // SEO content), and the privacy policy describes the "3 prospects de votre zone" form (sections 3.6, 5, 6, 8; PRIVACY_VERSION).
 // Nothing else in these files changed: their hashes below are those of that change.
 const FROZEN:Record<string,string>={
  'app/cgu/page.tsx':'7287810445b66f0b67763eb06e8713b3fe42127521502eefe3cf15d6a485121c',
  // Owner decision (13-14 Dec. 2026): the validated annual-billing sentence in section 5 (« et, pour la veille, les
  // livraisons »), and « mensuels ou annuels … et veille » in the page description. Owner decision (28 Dec. 2026): one sentence in section 3, the
  // weekly volume of the watch (« aucun volume minimum n’est promis »); nothing else. Owner decision (2 Jan. 2027): in that sentence, « 400 pour la France
  // métropolitaine » instead of « 150 pour la France entière ».
  'app/cgv/page.tsx':'2af03b5f74f489af3859a44959fd6c088af2e72b095c2139e6efb92b3730162d',
  // 1 nov. 2026 (migration 040): the privacy policy also describes the opt-in morning recap (sections 3.7, 5, 6, 8).
  // Owner decision (18 nov. 2026, RGPD): section 8 states the retention applied by migration 048 — contact details 3 years without activity, signals, BODACC announcements.
  // Owner decision (25 nov. 2026, RGPD): section 13 « Programme partenaires » (candidates and partners, clients signed up with a
  // code; applications not accepted deleted within 6 months, migration 053), the ?ref= session storage in section 7, contact → 14.
  // Owner decision (26 nov. 2026, RGPD, admin cockpit — migration 056): section 3.6 covers both forms, now stored (12 months),
  // and the quote form; section 5 its legal basis; section 6 ntfy (push without any personal data); section 8 the 12 months.
  // Owner decision (26 nov. 2026, RGPD, PWA — migration 057): section 3.8 (installed app and notifications, the four measured
  // facts), section 6 the browsers' push services, section 7 the local storage and cache of the installed app, section 8.
  // Owner decision (13 Dec. 2026, partner space 088): section 13.2 states what a partner sees (the validated paragraph).
  // Owner decision (28 Dec. 2026, department pages): section 7 states the anonymous counts of these pages and the use of the IP address.
  // Owner decision (28 Dec. 2026, pushed with his agreement of 2 Jan. 2027): Stripe also receives the company's name and SIREN for a watch.
  'app/confidentialite/page.tsx':'bd13c18502aeb88aa606b7037aae45d848b2a4df83c5e6dfbd85f8da925482cc',
  'app/mentions-legales/page.tsx':'2efbad023e459aa36de624415f119b61f8372d80cecd1c60722f1a9f23b0f65e',
  // Owner decision (14 nov. 2026): ACTIVITY_FORMALITY.filedAt corrected to 13/11/2026, the date the INPI formality was signed.
  // Owner decision (18 nov. 2026, RGPD): PRIVACY_VERSION 2026-11-18 for the retention lines above; terms unchanged.
  // Owner decision (25 nov. 2026, RGPD): PRIVACY_VERSION 2026-11-25 for section 13 above; terms unchanged.
  // Owner decision (25 nov. 2026, external audit): EDITOR.vatStatus « TVA non applicable, article 293 B du CGI »; the Stripe
  // transfer text prepared behind STRIPE_SCC_CONFIRMED (false: the policy is unchanged); RCS untouched.
  // Owner decision (26 nov. 2026, RGPD): PRIVACY_VERSION 2026-11-26 for the forms stored above; terms unchanged.
  // Owner decision (13 Dec. 2026, partner space 088): PRIVACY_VERSION 2026-12-14 for the partner paragraph of section 13.2.
  // Owner decision (14 Dec. 2026, PR 2): TERMS_VERSION 2026-12-14 for the annual sentence of CGV section 5.
  // Owner decision (28 Dec. 2026): TERMS_VERSION 2026-12-28 for the weekly volume of the watch in CGV section 3.
  // Owner decision (28 Dec. 2026): PRIVACY_VERSION 2026-12-28 for the counts of section 7; terms unchanged.
  // Owner decision (28 Dec. 2026, pushed with his agreement of 2 Jan. 2027): PRIVACY_VERSION 2027-01-02, the company's name and
  // SIREN given to Stripe for a watch.
  // Owner decision (2 Jan. 2027): TERMS_VERSION 2027-01-02, « France métropolitaine » and its 400 companies a week in CGV section 3.
  'src/domain/legal.ts':'7c2d1d0ee08c474d80b355bf85575c0597ab1185346fea67b1b6f836fab828b6',
  // WEB-2.1 / 2.2: the /a-propos entry (demo wording, recommendation instead of score, its date) and the /prospection-b2b
  // closing call to action only; every other page is main's text.
  // Owner decision (11 nov. 2026, SEO): the /tarifs and /a-propos titles, descriptions and dates rewritten.
  // Owner decision (14 nov. 2026, SEO, option B): /logiciel-prospection-b2b rewritten for « logiciel de prospection B2B » and
  // linked from /prospection-b2b (one sentence, related block).
  // Owner decision (14 nov. 2026, /tarifs): the « Veille dédiée, sur devis » service is stated next to the self-service plans, with its section and two price questions in the FAQ.
  // Owner request (15 nov. 2026, SEO): a /veille-entreprises page for the veille dédiée, linked from /tarifs (one sentence).
  // Owner request (18 nov. 2026, SEO): page /prospection-agences-consultants (frozen real counts with their date, prices from plans.ts), linked from /logiciel-prospection-b2b.
  // Owner request (19 nov. 2026): /veille-entreprises no longer lists « nouveaux établissements » (the BODACC publishes almost none).
  // Owner decision (26 nov. 2026, admin cockpit): the veille dédiée FAQ answer and the /veille-entreprises call to action point to
  // the quote form /demande-veille instead of « écrivez à contact@… »; nothing else changed.
  // Owner request (5 Dec. 2026, objection « j'ai déjà Sales Navigator »): one FAQ question on /tarifs and on
  // /logiciel-prospection-b2b (same answer, 3 sentences, no figure, complementarity only), and both pages' dates; nothing else.
  // Owner decision (14 Dec. 2026, positioning): the titles, H1 and first sentence of /logiciel-prospection-b2b, /prospection-b2b,
  // /prospection-ia and /lead-scoring, and the first sentence of /tarifs, carry « ProspectOS vous dit quelles entreprises appeler
  // cette semaine dans votre zone, et pourquoi maintenant. » (validated texts); nothing else changed.
  // Owner decision (19 Dec. 2026): the two « Appels d’offres ouverts » lines removed from the public pages (that block is
  // switched off in production).
  // Same day: the /prospection-ia title « Prospection IA : qui appeler cette semaine et pourquoi | ProspectOS ».
  // Owner decision (19 Dec. 2026, GEO): the watch intro no longer promises establishment openings (no source wired);
  // it says « vient d’être créée, de transférer son siège ou d’être reprise ». Guarded by geo-no-establishment-claims.
  // Owner decision (19 Dec. 2026, SEO PR 1): the « Alerte BODACC » page (weekly, creations/takeovers/transfers only;
  // price only for covered regions, guarded by company-creations).
  // Owner decision (22 Dec. 2026, table v8 wording): two sentences no longer say a company « doit » do something
  // (« équipe souvent ses locaux… », « …qu’elle emploie souvent dans les mois qui suivent »). Guarded by need-wording.
  // Owner decision (22 Dec. 2026): /veille-entreprises says « transférer leur siège », never « déménager » (description and
  // one keyword); « dédiée » dropped from that description to stay within 175 characters. Guarded by geo-no-establishment-claims.
  // Owner decision (23 Dec. 2026): the /veille-entreprises introduction says a company « revoit souvent ses prestataires :
  // contrats à renégocier, matériel à choisir, vérifications à programmer » (validated text), and its date is that day.
  // Owner decision (23 Dec. 2026): a sentence about what a client does says « souvent » (« souvent, elle choisit », « revoit
  // souvent », « remet souvent à plat »…); a transfer is no longer said to mean new premises. Guarded by need-wording.
  // Owner decision (26 Dec. 2026): the public demonstration shows fictional examples; the pages that describe it say so.
  // Owner request (27 Dec. 2026): a transfer is never said to mean new premises — one sentence of /veille-entreprises, and its date.
  'src/domain/seo-content.ts':'62aa5888695028d2207014cbd0c2fe30861ce0cee6c7e529d578e29a19623773',
  // Owner decision (11 nov. 2026, SEO): prospectos.fr as the default site address, robots closing the connected and
  // technical routes, the LinkedIn pages of ProspectOS and of its founder as sameAs.
  // Owner request (13 nov. 2026, demo links, migration 042): robots also closes /d/ (private demo pages) — that one entry only.
  // Owner request (18 nov. 2026, SEO): the « table » block type (métier → signal correspondences).
  // Owner decision (14 Dec. 2026, positioning): the site title and description (homepage and structured data) become the
  // validated positioning texts; nothing else changed.
  // Owner decision (19 Dec. 2026, product images): the capture, portrait and logo images, the share image's alt text, the
  // logo in Organization, image/screenshot and the 179 € watch offer in SoftwareApplication, and the image sitemap.
  'src/domain/seo.ts':'aaaea171b2c7a6a52cf23a5b3fd1c790ccb86160caa9b3ecdd839e973bbf83fc',
  // Owner decision (14 nov. 2026, /tarifs): the « Veille dédiée, sur devis » service is stated next to the self-service plans.
  // Owner decision (26 nov. 2026, admin cockpit): « Demander un devis » links to the quote form /demande-veille, not a mailto.
  // Owner decision (13-14 Dec. 2026): the offers move to PricingOffers (Monthly / Annual toggle, « 2 mois offerts », the
  // self-service watch with « Souscrire la veille » next to « Demander un devis »).
  // Owner decision (20 Dec. 2026): the trial block's main button becomes « Recevoir une démo de ma zone »; the trial is a
  // secondary link. Prices, quotas and plans unchanged.
  'src/components/PricingPage.tsx':'adc0f8b848ea6b848951594e6466f1604ccb071e53ae208fa9caa4267a3d2206',
  // Owner decision (20 Dec. 2026, trial of the watch): inside the app only, the watch card (179 € per month per region,
  // « Recevoir une démo et un devis ») comes before the software plans. Public pages, prices and quotas unchanged.
  // Owner request (28 Dec. 2026): that card moves to WatchCard.tsx, where a customer of the watch finds it instead of its price.
  'src/components/PricingPlans.tsx':'5e90b01eb0194f7ad298da47a96e36938ebf5bf283f5a649ebe8fdb74b2f844b',
  'src/domain/plans.ts':'cf5e701c415bb9cfbadf4caf1d60e3e9b6d80822de5d30ed3648b7d1c2e60a02',
  // Owner decision (5 Dec. 2026, PR D1): no « ICP » jargon in the interface (« votre cible », « vos critères »), the
  // « Information de contexte… » sentence withdrawn, and the phone card titled « Numéro de téléphone publié sur le site ».
  // Owner decision (22 Dec. 2026, v9): no « fusion » in the interface — « Aucun regroupement automatique », « Rachat ou cession ».
  // Owner decision (23 Dec. 2026): one sentence added, the refusal to delete an account whose watch still renews.
  // Owner request (26 Dec. 2026): one new text, auth.mailNotSent — said when no confirmation e-mail left.
  // Owner decision (26 Dec. 2026): the demo without an account shows fictional examples only (two sentences, and demo.ts below).
  // Owner request (27 Dec. 2026): the welcome without a long dash (« Adresse confirmée. Bienvenue dans ProspectOS. »).
  // Owner request (27 Dec. 2026): « C'est bien vrai ? », « Oui, c'est vrai », « Non, ou ça ne m'intéresse pas », « Voir ce qui manque »
  // in place of technical words, and no long dash in the words of Prospects, Recherche and Activité.
  // Owner request (27 Dec. 2026): on the sign-up card, the trial button without a long dash and « Dernière étape » without capitals.
  'src/i18n/fr.ts':'c5f9f90b835fc3cfbb54fe8189e3cdb5f24480fdf6b56939a46633d201496a2e',
  'src/i18n/en.ts':'ebeffff2756152b35305fc1d55279aa08a3eecef07e055761048b954587ee022',
  'src/domain/demo.ts':'28c30042ebbc95826ef75cda7595f52c07001f3e45840985a370eb3d8343166a',
 };
 // Self-Outreach (035) adds its own i18n keys: the frozen texts are compared without them (tests/self-outreach-strip.ts).
 for(const [f,h] of Object.entries(FROZEN))assert.equal(sha(f.startsWith('src/i18n/')?withoutSelfOutreach(read(f)):read(f)),h,`${f} changed — WEB-2 must not touch it`);
});

test('SEO v2 render — same H1, sections, blocks, FAQ, call to action, related links and structured data',()=>{
 const v2=read('src/components/PublicSeoPage.tsx').split('\n// WEB-2 (docs/UI_V2.md)')[1]!;
 for(const piece of [
  '<script type="application/ld+json" dangerouslySetInnerHTML={{__html:jsonLd}}/>',
  // Owner request (28 Dec. 2026): `first`, the button of the department pages, right under the title.
  'title={page.h1} first={first} intro={page.intro}','<time dateTime={page.updated}>{updatedLabel(page.updated)}</time>',
  '{page.sections.map(section=><section key={section.h2}>','<h2>{section.h2}</h2>','{section.blocks.map((block,i)=><Block key={i} block={block}/>)}',
  '<h2>Questions fréquentes</h2>','<h3>{item.q}</h3><p>{renderRich(item.a)}</p>',
  "href={page.cta.href??'/'} label={page.cta.label??'Explorer la démonstration'}",
  '{relatedPages(page).map(other=><Link key={other.slug} href={`/${other.slug}`}','aria-label="Ressources liées"',
  '{children&&',
 ])assert.ok(v2.includes(piece),piece);
 const cta=read('src/ui/v2/public/PublicSite.tsx');
 assert.match(cta,/<h2>\{title\}<\/h2><p>\{text\}<\/p>/,'the call to action keeps its H2');
 assert.match(cta,/<h1 className="pos-public__h1">\{title\}<\/h1>/);
 // Display only (owner request, 27 Dec. 2026): spaces that keep « : ? ! » and the quotes on their line, and normal sentences above the titles. Same words, addresses untouched.
 const plain=(s:string)=>s.replace(/\u00a0/g,' ');
 for(const p of seoPages){
  const shown=forDisplay(p);
  assert.equal(plain(JSON.stringify(shown)),plain(JSON.stringify(p)),p.slug);
  assert.equal(shown.slug,p.slug);assert.deepEqual(JSON.stringify(shown).match(/\]\(\/[^)]*\)/g),JSON.stringify(p).match(/\]\(\/[^)]*\)/g),p.slug);
  assert.equal(sentenceCase(p.eyebrow).toLowerCase(),p.eyebrow.toLowerCase(),p.slug);assert.doesNotMatch(sentenceCase(p.eyebrow).replaceAll('BODACC',''),/[A-ZÀÂÉÈ]{4,}/,p.slug);
 }
 assert.equal(sentenceCase('VEILLE BODACC · CHAQUE LUNDI'),'Veille BODACC · Chaque lundi');assert.equal(sentenceCase('PROSPECTION & IA'),'Prospection & IA');
 assert.equal(frSpaces('Essai : « gratuit » ?'),'Essai\u00a0: «\u00a0gratuit\u00a0»\u00a0?');
});

test('legal v2 — the page’s own sections, untouched; only an id per section for the table of contents',()=>{
 const v2=read('src/components/LegalPage.tsx').split('\n// WEB-2 (docs/UI_V2.md)')[1]!;
 assert.match(v2,/return cloneElement\(el,\{id\}\);/,'the only change to a section: its id');
 assert.match(v2,/<div className="pos-public__legal pos-public__prose">\{nodes\}<\/div>/);
 // Owner request (27 Dec. 2026): no capitals above a title, no long dash.
 assert.match(v2,/eyebrow="Information légale" title=\{title\} meta=\{<>Dernière mise à jour : \{updated\}<\/>\}/,'same title and date as the legacy page');
 assert.match(v2,/\{LEGAL_PAGES\.map\(p=><Link key=\{p\.href\} href=\{p\.href\}/);
 assert.doesNotMatch(v2.replace(/^\/\/.*$/gm,''),/<p>|<li>|<h2>/,'no legal wording of its own');
});

test('shared header and footer — same on every page: ProspectOS, Tarifs, FR | EN, Me connecter; legal and content links',()=>{
 const s=read('src/ui/v2/public/PublicSite.tsx');
 assert.match(s,/<Link className="pos-public__brand" href="\/" aria-label=\{labels\.home\}><Mark\/><span>ProspectOS<\/span><\/Link>/);
 assert.equal((s.match(/<Link className="pos-public__navlink" href="\/tarifs">\{labels\.pricing\}<\/Link>/g)??[]).length,2,'Tarifs in the bar (desktop) and in the menu (phones)');
 assert.match(s,/href="\/#connexion">\{labels\.login\}<\/a>/,'"Me connecter" from any page opens the sign-in card of the homepage');
 assert.match(s,/<a href="\/\?lang=en" lang="en" hrefLang="en"/,'EN leads to the bilingual homepage');
 assert.match(s,/<details className="pos-public__menu">/,'phones: a native menu, no JavaScript needed');
 assert.match(s,/\{LEGAL_PAGES\.map\(p=><li key=\{p\.href\}><Link href=\{p\.href\}>\{p\.label\}<\/Link><\/li>\)\}<li><a href=\{CONTACT_MAILTO\}>/);
 const home=read('src/ui/v2/home/HomeV2.tsx');
 assert.match(home,/<PublicSiteShell className="pos-home" lang=\{locale\} header=\{header\} footer=\{<PublicFooter /,'the homepage uses the same envelope');
 assert.match(home,/if\(u\.hash==='#connexion'\)login\(\);/);
 assert.match(home,/if\(lang==='fr'\|\|lang==='en'\)\{onLocale\(lang\);/);
});

test('styles — inlined by the envelope only (no CSS import), tokens only, legacy element rules neutralised',()=>{
 for(const f of ['src/ui/v2/public/PublicSite.tsx','src/ui/v2/public/styles.ts','src/ui/v2/public/flag.ts','src/components/PublicSeoPage.tsx','src/components/LegalPage.tsx'])
  assert.doesNotMatch(read(f),/import\s+['"][^'"]+\.css['"]/,`${f}: a CSS import would change the stylesheets of every page, flag off included`);
 const shell=read('src/ui/v2/public/PublicSite.tsx');
 assert.match(shell,/<style href="pos-ui-tokens" precedence="default">\{tokensCss\(\)\}<\/style>/);
 assert.match(shell,/<style href="pos-public" precedence="default">\{PUBLIC_CSS\}<\/style>/);
 const css=read('src/ui/v2/public/styles.ts').replace(/\/\*[\s\S]*?\*\//g,'').replace(/^\/\/.*$/gm,'');
 assert.doesNotMatch(css,/#[0-9a-f]{3,8}\b|rgba?\(/i,'tokens only');
 assert.doesNotMatch(css,/status-contact|action-contact|green/,'never green on the public site');
 assert.doesNotMatch(css,/background-clip:\s*text|-webkit-text-fill-color/,'no gradient text');
 assert.match(css,/\.pos-public footer\{display:block/,'the legacy `footer{display:flex;font-size:9px}` never reaches the v2 footer');
 assert.match(css,/@media \(prefers-reduced-transparency:reduce\)/);
 assert.match(css,/@media \(forced-colors:active\)/);
 assert.match(css,/@media \(prefers-reduced-motion:no-preference\)\{html:has\(\.pos-ui\.pos-public\)\{scroll-behavior:smooth\}\}/);
});
