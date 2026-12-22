// WEB-1 — ProspectOS 2.0 public homepage (docs/UI_V2.md). Pins the flag (runtime, Preview only), the flag-OFF parity of the
// legacy welcome screen with main, the commercial behaviour taken verbatim from app/page.tsx (trial CTA, destination, sign-up
// card, prices, legal links), invented demo companies only, no generic SaaS wording, the colour rules and the contrast of the
// tokens the page uses. Browser behaviour (320 / 390 / 768 / 1440, overflow, CTA above the fold, demo detail, sign-in, measured
// contrast, reduced motion / transparency, forced colours) is checked with Playwright against a flag-ON build.
import test from 'node:test';
import assert from 'node:assert/strict';
import {createHash} from 'node:crypto';
import {existsSync,readFileSync} from 'node:fs';
import {gzipSync} from 'node:zlib';
import {HOME_COPY} from '../src/ui/v2/home/copy.ts';
import {HOT,MAP_RAMP,NIGHT,PAPER,homePaletteCss} from '../src/ui/v2/home/palette.ts';
import {HOME_TRADES,DEFAULT_TRADE,OTHER_AT,OTHER_TRADE,TRADE_CHOICES,whyNow} from '../src/ui/v2/home/trades.ts';
import {HOME_ZONES} from '../src/ui/v2/home/zones.ts';
import {count,euros,homePlans,period,plural} from '../src/ui/v2/home/words.ts';
import {TABLE} from '../src/onboarding/target-table.ts';
import {CREATIONS_DEPARTMENTS} from '../src/domain/company-creations.ts';
import {CHECKOUT_PRICES,PLAN_QUOTAS,TEAM_PRICING} from '../src/domain/plans.ts';
import {WATCH_REGION_PRICE_EUR} from '../src/domain/seo.ts';
import {MAP_DEPARTMENTS} from '../src/home/notices-map.ts';
import {light,dark} from '../src/ui/v2/tokens.ts';
import {composite,contrastRatio} from '../src/ui/v2/color.ts';
import {legacyWelcome} from './welcome-screen.ts';
import {withoutPartners} from './self-outreach-strip.ts';

const read=(p:string)=>readFileSync(new URL(p,import.meta.url),'utf8');
const page=read('../app/page.tsx');
const home=read('../src/ui/v2/home/HomeV2.tsx');
const copySrc=read('../src/ui/v2/home/copy.ts');
const map=read('../src/ui/v2/home/NoticesMap.tsx');
const css=read('../src/ui/v2/home/home.css');
// Every text of the page, the functions called with neutral values.
const texts=(o:unknown):string=>typeof o==='function'?String((o as (...a:unknown[])=>unknown)('X','X','X')):Array.isArray(o)?o.map(texts).join(' '):o&&typeof o==='object'?Object.values(o).map(texts).join(' '):String(o);
const allCopy=texts(HOME_COPY);

test('page — a build-time choice: the v2 homepage is in the prerendered HTML when the flag is on, absent otherwise',()=>{
 assert.match(page,/import \{WEB_V2\} from '\.\.\/src\/ui\/v2\/public\/flag\.ts';/);
 assert.match(page,/const HomeV2=WEB_V2\?dynamic\(\(\)=>import\('\.\.\/src\/ui\/v2\/home\/HomeV2\.tsx'\)\.then\(m=>m\.HomeV2\)\):null;/,'server-rendered (next/dynamic keeps SSR): no client swap');
 assert.doesNotMatch(page,/web-v2-home|fetch\('\/api\/public\/web/,'no runtime fetch of the flag any more');
 assert.doesNotMatch(page,/import \{HomeV2\}|from '\.\.\/src\/ui\/v2\/home/,'never a static import: built without the flag, "/" ships no v2 homepage styles');
 assert.doesNotMatch(read('../app/layout.tsx'),/WEB_V2|process\.env/);
});
test('flag OFF parity — the legacy welcome screen is byte-for-byte the one of main (119bb30)',()=>{
 const blk=page.slice(page.indexOf(" if(mode==='welcome'){"));
 // Owner request (25 nov. 2026, programme partenaires, migration 052): the optional « Code partenaire » field of the sign-up
 // card, behind NEXT_PUBLIC_PARTNERS_ENABLED, is set aside (tests/self-outreach-strip.ts); the rest of the screen is main's.
 assert.equal(createHash('sha256').update(legacyWelcome(withoutPartners(page))).digest('hex'),'6e51c117bc0c9eed5ba4382d70ceb16446ec0675be672bacf1202f323a11405e');
 assert.match(blk,/\n  if\(HomeV2\)return <HomeV2 /,'the v2 homepage replaces the screen only in a site built with the flag');
});
test('commercial behaviour — CTA, sign-up card, demo link and footer come unchanged from app/page.tsx',()=>{
 assert.match(page,/cta=\{\{label:tr\(trialFull\?'landing\.createAccountCta':'landing\.trialCta'\),sub:trialFull\?null:tr\('landing\.trialSub'\)\}\}/,'same CTA wording and trial sub-line rule as main');
 assert.match(page,/authCard=\{authCard\} onLocale=\{setLocale\}/,'the very same sign-up card node');
 assert.match(page,/demoLabel=\{tr\('landing\.exploreDemo'\)\} onDemo=\{demo\}/);
 assert.match(page,/onLogin=\{\(\)=>switchAuthView\('login'\)\} contactLabel=\{tr\('landing\.footerContact'\)\}>\{pricingModal\}<\/HomeV2>/);
 assert.match(page,/const authCard=<section className="login card" id="inscription">/,'the CTA destination still exists');
 // Owner decision (20 Dec. 2026): the main button becomes « Recevoir une démo de ma zone » (/demande-veille); the trial
 // stays, as a secondary link to the very same sign-up card.
 // Owner decision (21 Dec. 2026): the button carries the department chosen on the page (the form already reads it, 19 Dec.).
 assert.match(home,/<a className="pos-btn pos-btn--primary pos-btn--lg" href=\{href\(zone\)\} data-testid="home-demo-cta">\{copy\.hero\.demo\}<\/a>/,'the demo is the main button');
 // 22 Dec. 2026: the trade the visitor picked follows, after the # (see « a trade outside the list »).
 assert.ok(home.includes("const demoHref=(zone:string,activity='')=>`/demande-veille${zone?`?departement=${zone}`:''}")&&home.includes('const href=(z:string)=>demoHref(z,activity);'));
 assert.equal(HOME_COPY.fr.hero.demo,'Recevoir une démo de ma zone');assert.equal(HOME_COPY.fr.hero.trial(7),'Essai gratuit 7 jours');
 assert.match(home,/<a className="pos-home__textlink" href="#inscription" data-testid="home-cta">\{copy\.hero\.trial\(BETA_OFFER\.trialDays\)\}<\/a>/,'the trial stays, secondary, same destination');
 assert.ok(home.indexOf('data-testid="home-demo-cta"')>0&&home.indexOf('>{demo}\n')<home.indexOf('data-testid="home-cta"'),'the demo first');
 assert.match(home,/\{cta\.sub&&<p className="pos-home__cta-sub">\{cta\.sub\}<\/p>\}/);
 assert.doesNotMatch(home+copySrc,/fetch\(|\/api\/|stripe|checkout|supabase|localStorage/i,'presentation only: no call, no payment, no storage');
});
// Owner decision (21 Dec. 2026, the mockup approved with « go »): the page says its prices. They are computed from the plans
// the checkout itself uses, never typed in the copy; the sign-up card keeps the wording of src/i18n.
test('prices — computed from the plans, never written in the copy; one VAT note; no yearly price before it is sold',()=>{
 assert.doesNotMatch(allCopy,/€|\beur\b|carte bancaire|credit card|CGU|CGV|\bHT\b|hors taxes/i);
 assert.doesNotMatch(allCopy,/\b(49|99|179|60|100|250|300|750)\b/);
 const plans=homePlans('fr');
 assert.deepEqual(plans.map(p=>[p.name,p.eur]),[['Solo',CHECKOUT_PRICES.BETA.unitAmount/100],['Pro',CHECKOUT_PRICES.PRO.unitAmount/100],['Équipe',TEAM_PRICING.baseAmount/100],['Liste du lundi',WATCH_REGION_PRICE_EUR]]);
 assert.ok(plans[0].text.includes(`${PLAN_QUOTAS.BETA.discovery} recherches et ${PLAN_QUOTAS.BETA.analysis} analyses`));
 assert.ok(plans[2].text.includes(`${TEAM_PRICING.includedSeats} comptes, puis ${euros(TEAM_PRICING.extraSeatAmount/100,'fr')}`));
 assert.equal(euros(49,'fr'),'49\u00a0€');assert.equal(euros(49,'en'),'€49');
 assert.match(home,/\$\{VAT_PRICE_NOTE\}\./);
 assert.doesNotMatch(allCopy+home,/par an|annuel|yearly|per year|mois offerts/i,'the yearly price waits for #177');
});
test('examples — invented companies only, labelled as such; no real brand, logo or photo',()=>{
 for(const l of ['fr','en'] as const)assert.deepEqual(HOME_COPY[l].morning.rows.map(r=>r.name),['Fournil Verdan','Garage Tessaly','Pharmacie Lindel','Brasserie Corvéa'],'names checked against the public register (21 Dec. 2026)');
 assert.match(home,/<p className="pos-home__small">\{copy\.morning\.fictitious\}<\/p>/);assert.match(HOME_COPY.fr.morning.fictitious,/fictives/);assert.match(HOME_COPY.en.morning.fictitious,/Fictitious/);
 assert.match(home,/<figcaption>\{copy\.sources\.noticeLabel\}<\/figcaption>/);assert.match(HOME_COPY.fr.sources.noticeLabel,/fictive/);assert.match(HOME_COPY.en.sources.noticeLabel,/Fictitious/);
 assert.doesNotMatch(map,/morning|rows|Verdan/,'a real town of the map never carries an invented company');
 const REAL=/\b(Quick|Mojo|O.?Crousti|McDonald|Burger King|KFC|Starbucks|Subway|Domino|Five Guys|Paul|Brioche Dorée|Pizza Hut|Buffalo Grill|Hippopotamus|Courtepaille|Flunch|Del Arte|Big Fernand|Pret A Manger|Carrefour|Leclerc|Auchan|Decathlon|Fnac|Darty)\b/i;
 assert.doesNotMatch(allCopy+home,REAL);
 // Owner decision (30 nov. 2026): the one image (the video's poster) is withdrawn with the video: no image at all.
 assert.doesNotMatch(home+css,/<img|<Image|\.png|\.jpe?g|\.webp|\.svg['"]/i,'no logo or photo');
 assert.doesNotMatch(css,/\burl\(/,'no background image either');
 assert.doesNotMatch(allCopy,/nos clients|utilise(nt)? ProspectOS|use ProspectOS|trust(ed)? by|our customers|nous font confiance/i,'no company presented as a customer');
});
test('copy — the texts the owner approved on 21 Dec. 2026; no generic SaaS claims, no promise the product does not keep',()=>{
 const fr=HOME_COPY.fr;
 // Owner decision (21 Dec. 2026): a title that speaks like a salesperson; the positioning sentence (14 Dec.) is right under it.
 assert.equal(fr.hero.title,'La boulangerie d’en face a changé de patron. Vous le saviez\u00a0?');
 assert.equal(fr.hero.subtitle,'ProspectOS vous dit quelles entreprises appeler cette semaine dans votre zone, et pourquoi maintenant.');
 assert.match(home,/<h1 id="pos-home-title" className="pos-home__title">\{copy\.hero\.title\}<\/h1>\n     <p className="pos-home__subtitle">\{copy\.hero\.subtitle\}<\/p>/,'the positioning sentence under the title');
 assert.deepEqual(fr.sources.promises.map(p=>p.name),['On n’écrit à personne à votre place.','Une entreprise opposée à la prospection n’apparaît pas.','Pas de numéro personnel dans nos fichiers.','On dit «\u00a0souvent\u00a0», pas «\u00a0sûrement\u00a0».']);
 assert.match(fr.sources.promises[0]!.body,/Aucun envoi automatique/);assert.match(fr.sources.promises[1]!.body,/Les entrepreneurs individuels aussi/);
 assert.match(allCopy,/Sales Navigator vous montre qui contacter\. ProspectOS vous montre quand\./,'the objection (5 Dec. 2026) is answered in the questions');
 const BANNED=/boost|gagne[rz] du temps|save time|révolution|revolution|propulsé par l.IA|AI-powered|powered by AI|ultra[- ]qualifi|hyper[- ]qualifi|10x|game[- ]changer|leads? (chauds|qualifiés)|optimis|solution|levier/i;
 assert.doesNotMatch(allCopy,BANNED);
 assert.doesNotMatch(allCopy,/score|\d+\s*\/\s*100|formule|formula|BOAMP|recrutement en cours|levée de fonds/i,'no score, no formula, no event without a source');
 assert.doesNotMatch(allCopy+home+map,/→|↗|·|—(?! accueil| home)/,'no arrow, no middle dot, no dash as decoration');
 // FR and EN have the same shape.
 const shape=(o:unknown):unknown=>Array.isArray(o)?o.map(shape):o&&typeof o==='object'?Object.fromEntries(Object.entries(o).map(([k,v])=>[k,shape(v)])):typeof o;
 assert.deepEqual(shape(HOME_COPY.en),shape(HOME_COPY.fr));
});
test('trades and zones — the frozen table and the public pages, word for word',()=>{
 assert.deepEqual(HOME_TRADES.map(t=>t.key),TABLE.map(t=>t.key),'every trade of the table, in its order');
 const event=['REPRISE','CREATION','TRANSFERT'];
 for(const [i,t] of HOME_TRADES.entries()){
  assert.equal(t.label.fr,TABLE[i]!.label.replace(/ \(.*\)$/,''));
  for(const k of [0,1,2]){const e=TABLE[i]!.events.find(e=>e.key===event[k]);
   if(!e){assert.equal(t.why[k],null,`${t.key}: ${event[k]} is not an event of this trade`);assert.equal(whyNow(t,k,'en'),null);continue}
   const said=e.why.split(' : ').slice(1).join(' : ');assert.equal(t.why[k],said[0]!.toUpperCase()+said.slice(1),`${t.key} ${event[k]}`);
   assert.match(t.why[k]!,/souvent/,'a need is frequent, never certain')}
 }
 assert.equal(HOME_TRADES[DEFAULT_TRADE]!.key,'nettoyage');
 assert.deepEqual(HOME_ZONES.map(z=>z.code),[...MAP_DEPARTMENTS]);
 for(const z of HOME_ZONES){const d=CREATIONS_DEPARTMENTS.find(d=>d.code===z.code)!;assert.equal(z.name,d.name);assert.equal(z.in,d.in)}
});
// Owner's remark (22 Dec. 2026): « si le métier n'est pas dans la liste, un client peut se sentir pas représenté ».
test('a trade outside the list — last choice of the list, a visible link, a free field, carried to the request form',()=>{
 assert.equal(TRADE_CHOICES.length,TABLE.length+1);assert.equal(TRADE_CHOICES[OTHER_AT],OTHER_TRADE);assert.ok(!TABLE.some(t=>t.key===OTHER_TRADE.key),'never confused with a trade of the table');
 for(const k of [0,1,2])assert.match(whyNow(OTHER_TRADE,k,'fr')!,/souvent/,'a need is frequent, never certain');
 assert.match(home,/TRADE_CHOICES\.map/);assert.match(home,/data-testid="home-other-trade"/);assert.match(home,/<input id="pos-home-own"[^>]*maxLength=\{160\}/);
 assert.ok(home.includes('#activite=${encodeURIComponent(activity)}')&&!home.includes('?activite=')&&!home.includes('&activite='),'typed words stay in the browser until the form is sent');
 assert.ok(home.includes("other?own.trim():chosen?trade.label.fr:''"),'the example trade of the page is never taken for the visitor’s');
 const form=readFileSync(new URL('../src/components/WatchRequestForm.tsx',import.meta.url),'utf8');
 assert.ok(form.includes(".get('activite')")&&form.includes('slice(0,WATCH_LIMITS.activity)')&&form.includes('window.history.replaceState'));
});
// Owner's screenshots (iPhone, 22 Dec. 2026): the main button was under Safari's bar, « 1123 » read as one block, a light strip
// sat above the dark header.
test('phone — the buttons come before the figures of the week; thousands readable; the night behind the page',()=>{
 assert.ok(home.indexOf('className="pos-home__ctas"')>0&&home.indexOf('className="pos-home__ctas"')<home.indexOf('className="pos-home__week"'));
 assert.equal(count(1123,'fr'),'1\u00a0123');assert.equal(count(1123,'en'),'1,123');
 assert.ok(homePaletteCss().includes(`html:has(.pos-ui.pos-home.pos-public),html:has(.pos-ui.pos-home.pos-public) body{background:${NIGHT.bg}}`));
 assert.match(css,/@media \(min-width:480px\)\{[^]*?\.pos-home__sell select\{width:auto;max-width:100%\}/,'full width on a phone, like the fields above');
});
test('dates and numbers — written as each language does',()=>{
 assert.equal(period('2026-12-14','2026-12-20','fr'),'du 14 au 20 décembre');assert.equal(period('2026-11-21','2026-12-01','fr'),'du 21 novembre au 1er décembre');
 assert.equal(period('2026-12-20','2026-12-20','fr'),'le 20 décembre');assert.equal(period('2026-12-14','2026-12-20','en'),'from 14 to 20 December');
 assert.equal(plural(0,['a','b'],'fr'),'a');assert.equal(plural(0,['a','b'],'en'),'b');assert.equal(plural(2,['a','b'],'fr'),'b');
});
test('colour rules — pink on the map and on what has just changed only; no green, no gradient text, no literal colour',()=>{
 const rules=css.replace(/\/\*[\s\S]*?\*\//g,'');
 assert.doesNotMatch(rules,/status-contact|action-contact|green/,'the page itself never paints green');
 assert.doesNotMatch(rules,/background-clip:\s*text|-webkit-text-fill-color/,'no gradient text');
 assert.doesNotMatch(rules,/#[0-9a-f]{3,8}\b|rgba?\(/i,'tokens only, no literal colour');
 assert.match(rules,/\.pos-home__auth \.primary\{[^}]*background:var\(--pos-accent\)/,'the trial button is the page’s ink');
 // Owner feedback (21 Dec. 2026): the pink is dosed. Four rules may use it: the two highlights, the call and the first row.
 assert.deepEqual([...rules.matchAll(/([^{}]+)\{[^{}]*var\(--pos-hot\)[^{}]*\}/g)].map(m=>m[1]!.trim()),['.pos-ui.pos-home mark','.pos-ui.pos-home .pos-home__call mark','.pos-ui .pos-home__rows b.pos-home__fresh']);
 assert.doesNotMatch(rules,/backdrop-filter:blur|glass-highlight|box-shadow:var\(--pos-shadow-float\)[^}]*pos-home__card/,'no glass');
});
test('contrast — every text role of the page passes AA on paper, on night and on pink',()=>{
 const over=(a:string,b:string,min:number,what:string)=>{const r=contrastRatio(a,b);assert.ok(r>=min,`${what} ${r.toFixed(2)}`)};
 for(const [name,g] of [['paper',PAPER],['night',NIGHT]] as const){
  for(const under of [g.bg,g.card,g.inset]){over(g.ink,under,7,`${name} ink`);over(g.soft,under,4.5,`${name} soft`)}
  over(g.bg,g.ink,7,`${name} button`);over(g.bg,g.hover,4.5,`${name} button hover`);
  over(g.soft,g.card,3,`${name} field border`);over(HOT.focus,g.bg,3,`${name} focus ring`);over(HOT.focus,g.card,3,`${name} focus ring on a card`);
 }
 over(HOT.on,HOT.fill,4.5,'ink on pink');
 for(const c of [MAP_RAMP[3],MAP_RAMP[4]])over(HOT.on,c,4.5,`town name on ${c}`);
 over(MAP_RAMP[3],MAP_RAMP[0],3,'a busy commune against a quiet one');
 const p=homePaletteCss();assert.ok(p.startsWith('.pos-ui.pos-home{'));assert.match(p,/\.pos-home__night,\.pos-public__top,\.pos-public__footer/);assert.match(p,/--pos-halo:none/);
 // The shared tokens keep their own contrasts (the other public pages and the application use them).
 for(const t of [light,dark]){
  const c=t.colors;const canvases=[c.bg,...t.haloTints.map(h=>composite(h,c.bg))];
  for(const under of [...canvases,c['surface-card'],c['surface-inset']])for(const role of ['text-1','text-2','text-3','accent'] as const){const r=contrastRatio(c[role],under);assert.ok(r>=4.5,`${t.name} ${role} ${r.toFixed(2)}`)}
  assert.ok(contrastRatio(c['on-accent'],c.accent)>=4.5,`${t.name} on-accent`);
  assert.ok(contrastRatio(c.signal,c['surface-card'])>=4.5,`${t.name} signal`);
  assert.ok(contrastRatio(c['status-verified-fg'],c['surface-card'])>=4.5,`${t.name} verified`);
  assert.ok(contrastRatio(c['status-verify-fg'],composite(c['status-verify-bg'],c['surface-card']))>=4.5,`${t.name} verify note`);
 }
});
test('accessibility guards — reduced motion, forced colours, 44 px, labels, the map without a pointer',()=>{
 assert.match(css,/@media \(prefers-reduced-motion:no-preference\)\{html:has\(\.pos-ui\.pos-home\)\{scroll-behavior:smooth\}\}/,'smooth scrolling only when motion is welcome');
 assert.match(css,/@media \(prefers-reduced-motion:no-preference\)\{\n \.pos-ui \.pos-home__mark i\{animation:pos-home-ring/,'the one animation of the page waits for the same permission');
 assert.equal((css.match(/animation:/g)??[]).length,1);
 assert.match(css,/@media \(forced-colors:active\)\{/);
 assert.match(read('../src/ui/v2/public/styles.ts'),/\.locale-switch>\*\{display:inline-flex;align-items:center;justify-content:center;min-width:40px;min-height:44px/,'shared header: 44 px language targets');
 assert.match(css,/input\[type="password"\]\{display:block;width:100%;min-height:var\(--pos-size-target\)/);
 assert.match(read('../src/ui/v2/public/styles.ts'),/@media \(max-width:359px\)/,'320 px: the logo mark alone');
 assert.match(map,/<canvas ref=\{canvas\} role="img" aria-label=\{c\.aria\}\/>/);
 assert.match(map,/<input type="search" list="pos-home-towns"/,'any commune can be reached from the keyboard');
 assert.match(map,/aria-live=\{playing\?'off':'polite'\}/,'the commune chosen is announced, not each day of the replay');
 const canvas=read('../src/ui/v2/home/map-canvas.ts');
 assert.match(canvas,/this\.calm=matchMedia\('\(prefers-reduced-motion:reduce\)'\)\.matches/);
 assert.match(canvas,/if\(!e\.ctrlKey&&!e\.metaKey\)return;e\.preventDefault\(\)/,'the wheel scrolls the page, never traps it');
 assert.match(css,/touch-action:pan-y/,'one finger scrolls the page over the map');
 // Owner decision (21 Dec. 2026): the approved mockup — first screen with the map, the call, the list, the sources, the
 // prices, the questions, the sign-up. Seven sections, in this order.
 const order=['id="pos-home-title"','id="pos-home-call"','id="pos-home-morning"','id="pos-home-sources"','id="pos-home-pricing"','id="pos-home-faq"','id="pos-home-signup"'].map(k=>home.indexOf(k));
 assert.ok(order.every((x,i)=>x>0&&(i===0||x>order[i-1]!)),`sections in order: ${order}`);
 assert.equal((home.match(/<section /g)??[]).length,7,'seven sections');
 assert.doesNotMatch(home,/#presentation|copy\.hero\.how/,'no link to the withdrawn video');
 assert.match(home,/<div className="pos-legacy">\{children\}<\/div>/,'the legacy pricing dialog keeps its own styles');
});
// The page must stay quick: its text never waits for the map, whose code and outlines are fetched when it comes near.
test('speed — the map is a separate file, loaded when near; the page itself reads one small route',()=>{
 assert.match(home,/const NoticesMap=dynamic\(\(\)=>import\('\.\/NoticesMap\.tsx'\),\{ssr:false\}\);/);
 assert.match(home,/new IntersectionObserver\(/);assert.match(home,/\{near&&<NoticesMap /);
 assert.doesNotMatch(home+copySrc,/map-canvas|communes-idf|target-table/,'neither the drawing, the outlines nor the whole trade table in the first load');
 assert.ok(gzipSync(readFileSync(new URL('../public/geo/communes-idf.json',import.meta.url))).length<72_000,'outlines under 72 kB compressed');
 const hook=read('../src/ui/v2/home/use-notices.ts');
 assert.deepEqual([...(hook+map).matchAll(/fetch\(([^)]*)\)/g)].map(m=>m[1]),["'/api/public/carte'",'OUTLINES'],'our own site only');
});
// Owner decision (30 nov. 2026): the presentation video (and its poster) is withdrawn from every page and not replaced. Its
// file, its poster, its player and its transcript are gone; the public demo link of app/page.tsx stays, in the hero.
test('presentation video — withdrawn everywhere, not replaced; the demo link stays',()=>{
 assert.ok(!existsSync(new URL('../public/videos/prospectos-presentation.mp4',import.meta.url)),'the video file no longer ships');
 assert.ok(!existsSync(new URL('../public/videos/prospectos-presentation-poster.jpg',import.meta.url)),'nor its poster');
 assert.doesNotMatch(home+css,/<video|HOME_VIDEO|prospectos-presentation|\/videos\/|pos-home__video|pos-home__transcript/,'no player, link or poster left');
 for(const l of ['fr','en'] as const)assert.ok(!('video' in HOME_COPY[l]),'no video text left');
 assert.match(home,/onClick=\{onDemo\}>\{demoLabel\}/,'the demo link of app/page.tsx stays on the page');
});

// Owner decision (21 Dec. 2026): the masked example record (14 Dec.) gives way to the real map and to rows of invented
// companies; its rule stays: no real company, no exact date and no person on the homepage.
test('homepage — no person, no exact date typed in the copy, no real company',()=>{
 assert.doesNotMatch(allCopy,/\b\d{1,2}(er)? (janvier|février|mars|avril|mai|juin|juillet|août|septembre|octobre|novembre|décembre)\b|il y a \d|\d+ (days|jours) ago|\bM\. |\bMme /i);
 assert.doesNotMatch(allCopy,/\bSARL\b|\bEURL\b|\bSCI\b/);
});
test('signup — the closing title speaks of pasting the site; no button promising an action that first needs a sign-up',()=>{
 assert.equal(HOME_COPY.fr.signup.title,'Collez votre site. Commencez par une entreprise.');
 assert.doesNotMatch(home,/Collez votre site<\/(a|button)>/);
});
