// WEB-1 — ProspectOS 2.0 public homepage (docs/UI_V2.md). Pins the flag (runtime, Preview only), the flag-OFF parity of the
// legacy welcome screen with main, the commercial behaviour taken verbatim from app/page.tsx (trial CTA, destination, sign-up
// card, prices, legal links), invented demo companies only, no generic SaaS wording, the colour rules and the contrast of the
// tokens the page uses. Browser behaviour (320 / 390 / 768 / 1440, overflow, CTA above the fold, demo detail, sign-in, measured
// contrast, reduced motion / transparency, forced colours) is checked with Playwright against a flag-ON build.
import test from 'node:test';
import assert from 'node:assert/strict';
import {createHash} from 'node:crypto';
import {existsSync,readFileSync} from 'node:fs';
import {HOME_COPY,demoCompanies,HERO_DEMO_ID} from '../src/ui/v2/home/copy.ts';
import {light,dark} from '../src/ui/v2/tokens.ts';
import {composite,contrastRatio} from '../src/ui/v2/color.ts';
import {legacyWelcome} from './welcome-screen.ts';
import {withoutPartners} from './self-outreach-strip.ts';

const read=(p:string)=>readFileSync(new URL(p,import.meta.url),'utf8');
const page=read('../app/page.tsx');
const home=read('../src/ui/v2/home/HomeV2.tsx');
const copySrc=read('../src/ui/v2/home/copy.ts');
const css=read('../src/ui/v2/home/home.css');
const allCopy=JSON.stringify([HOME_COPY,demoCompanies('fr'),demoCompanies('en')]);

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
 assert.match(home,/<a className="pos-btn pos-btn--primary pos-btn--lg" href="\/demande-veille" data-testid="home-demo-cta">Recevoir une démo de ma zone<\/a>/,'the demo is the main button');
 assert.match(home,/<a className="pos-home__textlink" href="#inscription" data-testid="home-cta">Essai gratuit 7 jours/,'the trial stays, secondary, same destination');
 assert.match(home,/\{cta\.sub&&<p className="pos-home__cta-sub">\{cta\.sub\}<\/p>\}/);
 assert.doesNotMatch(home+copySrc,/fetch\(|\/api\/|stripe|checkout|supabase|localStorage/i,'presentation only: no call, no payment, no storage');
});
test('no price, trial or legal wording of its own — it all comes from src/i18n',()=>{
 assert.doesNotMatch(allCopy,/€|\beur\b|\d+\s*(jours|days)\b.*essai|essai|trial|gratuit|free|carte bancaire|credit card|CGU|CGV|Terms/i);
 assert.doesNotMatch(allCopy,/\b(49|99|179|60)\b/);
});
test('demo — invented companies only, labelled as such; no real brand, logo or photo',()=>{
 assert.deepEqual(demoCompanies('fr').map(c=>c.name),['Atelier Norde','Maison Alba','Café Lumen']);
 assert.equal(demoCompanies('fr').find(c=>c.id===HERO_DEMO_ID)!.name,'Maison Alba');
 const REAL=/\b(Quick|Mojo|O.?Crousti|McDonald|Burger King|KFC|Starbucks|Subway|Domino|Five Guys|Paul|Brioche Dorée|Pizza Hut|Buffalo Grill|Hippopotamus|Courtepaille|Flunch|Del Arte|Big Fernand|Pret A Manger|Carrefour|Leclerc|Auchan|Decathlon|Fnac|Darty)\b/i;
 assert.doesNotMatch(allCopy+home,REAL);
 // Owner decision (30 nov. 2026): the one image (the video's poster) is withdrawn with the video: no image at all.
 assert.doesNotMatch(home+css,/<img|<Image|\.png|\.jpe?g|\.webp|\.svg['"]/i,'no logo or photo');
 assert.doesNotMatch(css,/\burl\(/,'no background image either');
 assert.match(HOME_COPY.fr.demo.label,/fictif/i);assert.match(HOME_COPY.en.demo.label,/fictitious/i);
 assert.match(HOME_COPY.fr.demo.caption,/inventée/);
 assert.doesNotMatch(home,/demoCompanies|DemoCard|TodayPreview/,'the demo companies are not shown on the homepage');
 assert.doesNotMatch(allCopy,/client|utilise(nt)? ProspectOS|use ProspectOS|trust(ed)? by|nous font confiance/i,'no company presented as a customer');
});
test('copy — the hero, positioning and workflow asked for; no generic SaaS claims',()=>{
 const fr=HOME_COPY.fr;
 // Owner decision (1 nov. 2026, after Lucas Iannone's feedback): the title says what the visitor gets, not what to stop.
 // Owner decision (14 Dec. 2026, positioning): « Les entreprises à appeler cette semaine dans votre zone, et pourquoi
 // maintenant. » — the full sentence with « ProspectOS vous dit » stays in the meta description, llms.txt, /tarifs and the
 // content pages (the logo already says ProspectOS).
 assert.equal(fr.hero.title,'Les entreprises à appeler cette semaine dans votre zone, et pourquoi maintenant.');
 assert.match(home,/<h1 id="pos-home-title" className="pos-home__title">\{copy\.hero\.title\}<\/h1>\n     <p className="pos-home__lead pos-home__subtitle">\{copy\.hero\.subtitle\}<\/p>/,'the subtitle under the title');
 assert.deepEqual(fr.hero.lines,['Qui appeler.','Pourquoi maintenant.','Sur quelle source.']);
 // Owner decision (14 Dec. 2026): only the events read in the official registers (no « ouvertures, recrutements »).
 assert.equal(fr.hero.subtitle,'Créations, transferts de siège, reprises : ProspectOS les lit chaque jour dans les registres officiels et vous dit lesquelles appeler, avec la raison et la source.');
 // Owner decision (30 nov. 2026): hero.how (« Voir comment ça fonctionne ») is withdrawn with the video.
 assert.ok(!('how' in fr.hero));
 assert.equal(fr.positioning.line1,'Une liste vous dit qui existe.');
 assert.equal(fr.positioning.line2,'ProspectOS vous dit qui mérite votre attention maintenant.');
 // Owner decision (14 Dec. 2026): four pillars, in this order; the score and the AI site analysis are not promises here.
 assert.deepEqual(fr.positioning.pillars.map(p=>[p.key,p.question]),[['Le bon moment','Pourquoi appeler maintenant ?'],['Votre zone, votre métier','Comment le régler ?'],['Prospecter proprement','Puis-je l’appeler ?'],['Prêt à appeler','Que lui dire ?']]);
 assert.match(fr.positioning.pillars[2]!.body,/opposées à la prospection et les entrepreneurs individuels sont retirés/);
 assert.doesNotMatch(fr.positioning.pillars.map(p=>p.body).join(' '),/score|recrutement|levée de fonds|ouverture/i);
 assert.deepEqual(fr.workflow.steps.map(s=>s.name),['Cible','Signaux publics','Preuves','Recommandation','Action humaine']);
 assert.deepEqual(fr.workflow.motto,['L’IA propose.','Vous vérifiez.','Vous décidez.']);
 assert.match(fr.workflow.guarantee,/Aucun envoi automatique.*sans votre validation/);
 const BANNED=/boost|gagne[rz] du temps|save time|révolution|revolution|propulsé par l.IA|AI-powered|powered by AI|ultra[- ]qualifi|hyper[- ]qualifi|10x|game[- ]changer|leads? (chauds|qualifiés)/i;
 assert.doesNotMatch(allCopy,BANNED);
 assert.doesNotMatch(allCopy,/score|\d+\s*\/\s*100|formule|formula/i,'no score or formula on the homepage');
 // FR and EN have the same shape.
 const shape=(o:unknown):unknown=>Array.isArray(o)?o.map(shape):o&&typeof o==='object'?Object.fromEntries(Object.entries(o).map(([k,v])=>[k,shape(v)])):typeof o;
 assert.deepEqual(shape(HOME_COPY.en),shape(HOME_COPY.fr));
});
test('colour rules — green for CONTACT only, indigo for the primary actions, no gradient text',()=>{
 for(const l of ['fr','en'] as const){
  for(const c of demoCompanies(l)){
   assert.equal(c.action?.tone==='contact',c.status==='contact',`${c.name}: green action only for CONTACT`);
  }
 }
 assert.doesNotMatch(css,/status-contact|action-contact|green/,'the page itself never paints green');
 assert.doesNotMatch(css,/background-clip:\s*text|-webkit-text-fill-color/,'no gradient text');
 assert.doesNotMatch(css,/#[0-9a-f]{3,8}\b|rgba?\(/i,'tokens only, no literal colour');
 assert.match(css,/\.pos-home__auth \.primary\{[^}]*background:var\(--pos-accent\)/,'the trial button is indigo');
});
test('contrast — the text roles the page uses pass AA on cards, on the canvas and on its strongest halos (both themes)',()=>{
 for(const t of [light,dark]){
  const c=t.colors;const canvases=[c.bg,...t.haloTints.map(h=>composite(h,c.bg))];
  for(const under of [...canvases,c['surface-card'],c['surface-inset']]){
   for(const role of ['text-1','text-2','text-3','accent'] as const){
    const r=contrastRatio(c[role],under);assert.ok(r>=4.5,`${t.name} ${role} ${r.toFixed(2)}`);
   }
  }
  assert.ok(contrastRatio(c['on-accent'],c.accent)>=4.5,`${t.name} on-accent`);
  assert.ok(contrastRatio(c.signal,c['surface-card'])>=4.5,`${t.name} signal`);
  assert.ok(contrastRatio(c['status-verified-fg'],c['surface-card'])>=4.5,`${t.name} verified`);
  assert.ok(contrastRatio(c['status-verify-fg'],composite(c['status-verify-bg'],c['surface-card']))>=4.5,`${t.name} verify note`);
 }
});
test('accessibility guards — reduced motion, reduced transparency, forced colours, 44 px, 320 px',()=>{
 assert.match(css,/@media \(prefers-reduced-motion:no-preference\)\{html:has\(\.pos-ui\.pos-home\)\{scroll-behavior:smooth\}\}/,'smooth scrolling only when motion is welcome');
 assert.match(css,/@media \(prefers-reduced-motion:reduce\)\{[^@]*pos-fade/);
 assert.match(css,/@media \(prefers-reduced-transparency:reduce\)\{[^@]*backdrop-filter:none/);
 assert.match(css,/@supports not \(\(backdrop-filter:blur\(1px\)\)/);
 assert.match(css,/@media \(forced-colors:active\)\{/);
 assert.match(read('../src/ui/v2/public/styles.ts'),/\.locale-switch>\*\{display:inline-flex;align-items:center;justify-content:center;min-width:40px;min-height:44px/,'shared header: 44 px language targets');
 assert.match(css,/input\[type="password"\]\{display:block;width:100%;min-height:var\(--pos-size-target\)/);
 assert.match(read('../src/ui/v2/public/styles.ts'),/@media \(max-width:359px\)/,'320 px: the logo mark alone');
 // Short page (mobile feedback, oct. 2026): hero, the three pillars with the guarantee, sign-up. Nothing else.
 // Owner decision (30 nov. 2026): the presentation video is withdrawn (purple logo, signals and sources no longer offered,
 // invented companies) and not replaced: three sections only.
 // Owner request (5 Dec. 2026): one short section answering « j'ai déjà Sales Navigator », right after the presentation (four).
 const order=['id="pos-home-title"','id="pos-home-positioning"','{copy.workflow.guarantee}','id="pos-home-navigator"','id="pos-home-signup"'].map(k=>home.indexOf(k));
 assert.ok(order.every((x,i)=>x>0&&(i===0||x>order[i-1]!)),`sections in order: ${order}`);
 assert.equal((home.match(/<section /g)??[]).length,4,'four sections only');
 assert.doesNotMatch(home,/pos-home-workflow|pos-home-product|pos-home__dark/,'no step list and no light / dark previews any more');
 // Owner decision (30 nov. 2026): « Voir comment ça fonctionne » led to the withdrawn video; it is gone with it.
 assert.doesNotMatch(home,/#presentation|copy\.hero\.how/,'no link to the withdrawn video');
 assert.match(home,/<div className="pos-legacy">\{children\}<\/div>/,'the legacy pricing dialog keeps its own styles');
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

// Owner decision (14 Dec. 2026, positioning): the masked example record — real activity, month and department of an
// official notice whose company carries neither a domiciliation nor a group mark (073, 086); never an exact date, a
// relative date, a real commune, a company name or « HT »; the « why now » is the trade table's real sentence.
test('example — masked: activity, month, department; generic communes; no date, no name, no HT',()=>{
 for(const l of ['fr','en'] as const){
  const e=HOME_COPY[l].example;const all=Object.values(e).join(' ');
  assert.doesNotMatch(all,/\b\d{1,2}(er)? (janvier|février|mars|avril|mai|juin|juillet|août|septembre|octobre|novembre|décembre)\b|\b\d{1,2}\/\d{1,2}\/\d{2,4}\b|il y a \d|\d+ (days|jours) ago|\bHT\b|hors taxes/i);
  assert.doesNotMatch(all,/\bSAS\b|\bSARL\b|\bEURL\b|\bSCI\b/,'no legal name pattern');
 }
 const fr=HOME_COPY.fr.example;
 assert.equal(fr.company,'Une société de restauration traditionnelle · novembre 2026 · Paris');
 assert.equal(fr.event,'A transféré son siège de Commune A à Commune B');
 assert.equal(fr.reason,'Elle a transféré son siège : quand une entreprise change de locaux, elle a souvent besoin de les équiper et de les faire vérifier (extincteurs, alarme, registre de sécurité).');
 assert.match(fr.source,/BODACC/);assert.match(fr.caption,/Exemple masqué/);assert.match(HOME_COPY.en.example.caption,/Masked example/);
 assert.match(home,/<figure className="pos-home__example"/);
 assert.ok(home.indexOf('pos-home__pillars')<home.indexOf('pos-home__example'),'under the four pillars');
});
// Owner decision (20 Dec. 2026): the hero's main button is the demo; the trial is the secondary link « Essai gratuit 7 jours ».
test('signup — the bottom title speaks of pasting the site; the trial stays reachable as a secondary link',()=>{
 assert.equal(HOME_COPY.fr.signup.title,'Collez votre site, ProspectOS règle votre zone et votre métier.');
 assert.doesNotMatch(home,/Collez votre site<\/(a|button)>/,'no button promising an action that first needs a sign-up');
 assert.match(home,/data-testid="home-cta">Essai gratuit 7 jours/,'the trial link keeps its test id and its destination');
});
