import test from 'node:test';
import assert from 'node:assert/strict';
import {readFile} from 'node:fs/promises';
import {EDITOR, HOSTING, TRANSFERS, MISSING, TO_CONFIRM, MISSING_COMMERCIAL, VAT_REGIME, VAT_PRICE_NOTE, TERMS_VERSION, PRIVACY_VERSION, LEGAL_PAGES, SERVICE_NAME, ACTIVITY_FORMALITY} from '../src/domain/legal.ts';
import {legacyWelcome} from './welcome-screen.ts';

const legalRoutes=['mentions-legales','cgu','confidentialite','cgv'];

// ------------------------------------------------------------
// A — the 4 public legal pages exist, render without authentication, and never call any gated/
// server-authenticated helper (no requireActiveEntitlement, no authenticatedDb, no Supabase call at
// all — same static-source-proof convention as tests/seo-routes.test.ts).
// ------------------------------------------------------------
test('A — the 4 legal routes exist and use the shared LegalPage layout',async()=>{
 for(const slug of legalRoutes){
  const source=await readFile(new URL(`../app/${slug}/page.tsx`,import.meta.url),'utf8');
  assert.match(source,/LegalPage/,`${slug} does not use the shared LegalPage layout`);
 }
});
test('A — none of the 4 legal pages ever call an authenticated/gated helper (public, no auth required)',async()=>{
 for(const slug of legalRoutes){
  const source=await readFile(new URL(`../app/${slug}/page.tsx`,import.meta.url),'utf8');
  for(const forbidden of [/requireActiveEntitlement/,/authenticatedDb/,/createClient\(/,/@supabase\/supabase-js/])
   assert.doesNotMatch(source,forbidden,`${slug} must never depend on authentication or a Supabase client — naming Supabase in prose (as a data processor) is fine, importing/calling its client is not`);
 }
});
test('A — none of the 4 legal pages declare a client component ("use client") — they are static, server-rendered pages with no browser-only API, no cookie/storage access',async()=>{
 for(const slug of legalRoutes){
  const source=await readFile(new URL(`../app/${slug}/page.tsx`,import.meta.url),'utf8');
  assert.doesNotMatch(source,/use client/);
 }
});

// ------------------------------------------------------------
// B — legal identity: every field is either officially provided by the owner (verified in
// conversation, quoted verbatim below) or the exact '[À FOURNIR]' sentinel — never a fabricated value.
// ------------------------------------------------------------
test('B — the owner-provided identity fields are recorded exactly as given, never altered',()=>{
 assert.equal(EDITOR.name,'Kevin Cardia');
 assert.equal(SERVICE_NAME,'ProspectOS');
 assert.equal(EDITOR.legalStatus,'Entrepreneur individuel (EI), régime micro-entreprise');
 assert.equal(EDITOR.siren,'106 540 453');
 assert.equal(EDITOR.siret,'106 540 453 00011');
 assert.equal(EDITOR.rneRegistrationDate,'25/06/2026');
 assert.equal(EDITOR.address,'1 rue Edmond Haraucourt, 31100 Toulouse, France');
 assert.equal(EDITOR.publicationDirector,'Kevin Cardia');
 assert.equal(EDITOR.phone,'06 35 15 10 66');
 assert.equal(EDITOR.legalEmail,'contact@prospectos.fr');
});
test('B — capital social is explicitly stated as not applicable (EI has no share capital), never a fabricated figure',()=>{
 assert.match(EDITOR.capital,/[Nn]on applicable/);
 assert.doesNotMatch(EDITOR.capital,/^\d/,'must never be a bare invented amount');
});
test('B — VAT status: the statutory franchise wording decided by the owner, never a fabricated intracommunity VAT number',()=>{
 // Owner decision (25 nov. 2026, external audit): « TVA non applicable, article 293 B du CGI » (franchise en base, confirmed).
 assert.equal(EDITOR.vatStatus,'TVA non applicable, article 293 B du CGI');
 assert.doesNotMatch(EDITOR.vatStatus,/^FR\d/,'must never look like a fabricated FR-prefixed VAT number');
});
test('B — the mentions légales page states the confirmed VAT regime (franchise en base) without inventing a VAT number or quoting a fiscal article',async()=>{
 const source=await readFile(new URL('../app/mentions-legales/page.tsx',import.meta.url),'utf8');
 assert.match(source,/L’éditeur relève du régime de franchise en base de TVA : aucune TVA n’est collectée sur les sommes facturées\./);
 assert.match(source,/Aucun numéro de TVA intracommunautaire n’est affiché à ce stade ; un numéro sera indiqué ici s’il est attribué\./);
 assert.doesNotMatch(source,/293 ?B|n’est pas présumé applicable ou non applicable/,'no article quoted; the old neutral framing is superseded by the confirmed regime');
});
test('B — RCS is left explicitly unresolved as "to confirm" (not asserted as either applicable or not applicable) since no number or greffe city was provided, and the pending activity formality is why',()=>{
 assert.equal(EDITOR.rcs,TO_CONFIRM);
});
test('B — the legal/RGPD contact email is a dedicated channel, never silently filled with the owner\'s registered business address',()=>{
 assert.notEqual(EDITOR.legalEmail,EDITOR.address);
 assert.match(EDITOR.legalEmail,/^[^\s@]+@[^\s@]+\.[^\s@]+$/,'must be a real-shaped email, not a placeholder');
});
test('B — the ProspectOS activity formality is described as filed and pending, never as already validated/registered — kept to the minimal factual statement, no unnecessary commercial description',()=>{
 assert.match(ACTIVITY_FORMALITY.status,/en cours/);
 assert.doesNotMatch(ACTIVITY_FORMALITY.status,/validée définitivement|définitivement enregistrée/);
 // Owner decision (14 nov. 2026): the formality was signed and filed on 13/11/2026 (INPI filing summary), not 21/09.
 assert.equal(ACTIVITY_FORMALITY.filedAt,'13/11/2026');
 assert.equal(ACTIVITY_FORMALITY.declaredStartDate,'18/09/2026');
 assert.equal(('description' in ACTIVITY_FORMALITY),false,'the activity description was deliberately dropped — the owner asked for the minimal factual statement only');
});
test('B — mentions légales never claim the activity is already validated by the INSEE — the page explicitly says the opposite instead',async()=>{
 const source=await readFile(new URL('../app/mentions-legales/page.tsx',import.meta.url),'utf8');
 assert.match(source,/ACTIVITY_FORMALITY/,'the formality status must actually be rendered on the page');
 assert.match(source,/n’est pas présentée comme définitivement enregistrée/,'the required disclaimer must be present');
 assert.doesNotMatch(source,/déjà validée/);
});
test('B — hosting providers are named from the real architecture (Vercel, Supabase); Vercel\'s verified official address is used exactly as supplied, Supabase\'s remains explicit rather than guessed',()=>{
 assert.equal(HOSTING.application.name,'Vercel Inc.');
 assert.equal(HOSTING.application.address,'440 N Barranca Avenue #4133, Covina, CA 91723, United States');
 assert.equal(HOSTING.database.name,'Supabase');
 assert.equal(HOSTING.database.address,MISSING);
 assert.equal(HOSTING.database.region,'eu-west-1 — Europe (Irlande)');
});
test('B — international transfer status is stated per-provider from what is actually verified, never extrapolated: Vercel/Anthropic reference their own real DPA, Supabase never claims zero transfer just because primary storage is EU, and Brave Search\'s status is explicitly unresolved rather than borrowed from Brave Ads\' unrelated DPA',()=>{
 assert.match(TRANSFERS.vercel,/Clauses Contractuelles Types|CCT|SCC/);
 assert.match(TRANSFERS.anthropic,/Commercial Terms/);
 assert.doesNotMatch(TRANSFERS.supabase,/aucun transfert|jamais.*hors UE/i);
 assert.match(TRANSFERS.braveSearch,/\[À CONFIRMER\]/);
 assert.match(TRANSFERS.braveSearch,/Brave Ads/);
 assert.match(TRANSFERS.braveSearch,/n’a pas été vérifiée/,'must state the Brave Ads mechanism is unverified for Brave Search, never presumed to apply');
});
test('B — no page ever renders a fabricated SIREN/SIRET-shaped number or a fictional address',async()=>{
 for(const slug of legalRoutes){
  const source=await readFile(new URL(`../app/${slug}/page.tsx`,import.meta.url),'utf8');
  assert.doesNotMatch(source,/\b\d{9}\b/,`${slug} must never contain a 9-digit-looking SIREN`);
  assert.doesNotMatch(source,/\b\d{14}\b/,`${slug} must never contain a 14-digit-looking SIRET`);
 }
});

// ------------------------------------------------------------
// J — regression guard (legal identity hotfix): ProspectOS and Foodatoi are two distinct projects
// operated by the same entrepreneur individuel. An earlier version of these pages named Foodatoi as
// ProspectOS's own "nom commercial" and said ProspectOS was developed "dans le cadre du projet
// Foodatoi" — a real misattribution, since a reader could conclude ProspectOS belongs to or is
// operated by/under Foodatoi. Foodatoi must never reappear anywhere in these 4 pages or in
// src/domain/legal.ts; the service these pages describe is named directly (SERVICE_NAME/ProspectOS).
// ------------------------------------------------------------
test('J — "Foodatoi" never appears anywhere in any of the 4 legal pages',async()=>{
 for(const slug of legalRoutes){
  const source=await readFile(new URL(`../app/${slug}/page.tsx`,import.meta.url),'utf8');
  assert.doesNotMatch(source,/Foodatoi/i,`${slug} must never mention Foodatoi — ProspectOS and Foodatoi are distinct projects`);
 }
});
test('J — no exported constant value in src/domain/legal.ts is or contains "Foodatoi" (a code comment may still name it historically, to explain why this hotfix exists — it is never rendered on any page)',()=>{
 for(const value of [EDITOR.name,EDITOR.legalStatus,EDITOR.siren,EDITOR.siret,EDITOR.rneRegistrationDate,EDITOR.rcs,EDITOR.vatStatus,EDITOR.address,EDITOR.phone,EDITOR.legalEmail,EDITOR.publicationDirector,EDITOR.capital,SERVICE_NAME,ACTIVITY_FORMALITY.status,HOSTING.application.name,HOSTING.application.address,HOSTING.database.name,HOSTING.database.address,TRANSFERS.vercel,TRANSFERS.supabase,TRANSFERS.anthropic,TRANSFERS.braveSearch])
  assert.doesNotMatch(String(value),/Foodatoi/i);
});
test('J — mentions légales identify the service concerned as SERVICE_NAME (ProspectOS), never as operating "dans le cadre du projet" of anything else',async()=>{
 const source=await readFile(new URL('../app/mentions-legales/page.tsx',import.meta.url),'utf8');
 assert.match(source,/SERVICE_NAME/,'the service field must actually be rendered from SERVICE_NAME');
 assert.doesNotMatch(source,/dans le cadre du projet/,'the phrasing that caused the misattribution must never reappear');
 assert.equal(SERVICE_NAME,'ProspectOS');
});

// ------------------------------------------------------------
// C — CGV describe the real paid offer (paid launch): prices and quotas read from plans.ts, never typed; VAT as the
// owner confirmed it (franchise en base, INPI record): no VAT collected, invoices without VAT carrying the mention
// required for that regime — no rate, no fiscal article reference, no VAT number asserted.
// ------------------------------------------------------------
test('C — the CGV state the real offers from plans.ts, the free trial, monthly renewal, cancellation and access rules, and the VAT franchise regime',async()=>{
 const source=await readFile(new URL('../app/cgv/page.tsx',import.meta.url),'utf8');
 assert.doesNotMatch(source,/n’a pas encore ouvert d’offre payante|MISSING_COMMERCIAL|BLOCKED_VAT_DECISION/,'no placeholder left in the CGV');
 assert.match(source,/import \{CHECKOUT_PRICES, PLAN_QUOTAS, TEAM_PRICING\} from '..\/..\/src\/domain\/plans'/);
 assert.doesNotMatch(source,/\b(49|99|179|60)\s?€/,'amounts are never typed in the CGV: they come from plans.ts');
 for(const re of [/essai gratuit de 7 jours, sans carte bancaire/,/mensuel et sans engagement/,/Gérer mon abonnement/,/reste ouvert jusqu’à la fin de la période mensuelle déjà payée/,/accès en lecture/,/L\. 441-10 du Code de commerce/,/politique de confidentialité/])assert.match(source,re);
 assert.match(source,/Les prix sont indiqués en euros\. L’éditeur bénéficie actuellement du régime de franchise en base de TVA et ne collecte pas de TVA sur les sommes facturées, sous réserve du maintien de ce régime fiscal\./);
 assert.match(source,/Elles sont émises sans TVA collectée, conformément au régime de franchise en base applicable à l’éditeur, et comportent la mention légale requise pour ce régime\./);
 assert.doesNotMatch(source,/\bHT\b|hors taxes/,'no "HT" under the franchise regime: the price shown is the price paid');
});
test('C — VAT: the franchise regime is stated, no rate, no fiscal article, no TTC/HT price, no invented VAT number',async()=>{
 assert.equal(VAT_REGIME,'Franchise en base de TVA');assert.equal(VAT_PRICE_NOTE,'TVA non applicable (franchise en base)');
 // Owner decision (25 nov. 2026, external audit): the mentions légales quote article 293 B through EDITOR.vatStatus only;
 // the pages listed below still quote no fiscal article themselves.
 assert.equal(EDITOR.vatStatus,'TVA non applicable, article 293 B du CGI','the franchise wording, no intracommunity VAT number');
 const files=['../app/cgv/page.tsx','../app/cgu/page.tsx','../app/mentions-legales/page.tsx','../app/confidentialite/page.tsx','../src/domain/seo-content.ts','../src/domain/geo.ts','../src/domain/seo.ts','../src/components/PricingPage.tsx','../src/components/PricingPlans.tsx','../src/components/BillingSection.tsx','../src/i18n/fr.ts','../src/i18n/en.ts'];
 for(const f of files){
  const src=await readFile(new URL(f,import.meta.url),'utf8');
  assert.doesNotMatch(src,/293 ?B|\bCGI\b|\d+(?:[.,]\d+)? ?% ?(de )?TVA|TVA (à|de) \d|\bTTC\b|€ ?HT|HT ?\/|HT par|hors taxes|excl\. VAT|BLOCKED_VAT_DECISION/,f);
  assert.doesNotMatch(src,/FR ?\d{2} ?\d{3} ?\d{3} ?\d{3}/,`${f}: no intracommunity VAT number`);
 }
 const notice=await readFile(new URL('../app/mentions-legales/page.tsx',import.meta.url),'utf8');
 assert.match(notice,/<Field label="Régime de TVA" value=\{VAT_REGIME\}\/>/);
 assert.match(notice,/<Field label="Numéro de TVA intracommunautaire" value=\{EDITOR\.vatStatus\}\/>/);
 assert.doesNotMatch(await readFile(new URL('../src/domain/seo.ts',import.meta.url),'utf8'),/valueAddedTaxIncluded/,'schema.org does not claim VAT excluded or included');
});
test('C — the CGU describe the self-service trial and the paid offers, never a manual 10-place beta',async()=>{
 const source=await readFile(new URL('../app/cgu/page.tsx',import.meta.url),'utf8');
 assert.doesNotMatch(source,/accordé manuellement|10 places|Phase bêta|phase bêta|ouverture d’une offre payante/);
 assert.match(source,/essai gratuit de 7 jours, sans moyen de paiement à fournir/);
 assert.match(source,/<a href="\/cgv">conditions générales de vente<\/a>/);
});

// ------------------------------------------------------------
// D — CGU never over-promises (accuracy, results, conversion, automatic legal compliance).
// ------------------------------------------------------------
test('D — the CGU explicitly disclaim absolute accuracy, commercial results, conversion rates, and automatic legality of contact',async()=>{
 const source=await readFile(new URL('../app/cgu/page.tsx',import.meta.url),'utf8');
 assert.match(source,/ne garantit pas.*exactitude absolue/s);
 assert.match(source,/résultat commercial/);
 assert.match(source,/taux de conversion/);
 assert.match(source,/licéité automatique d’une prise de contact/);
 assert.match(source,/Sources d’abord\. Action humaine toujours\./);
});

// ------------------------------------------------------------
// E — privacy policy correctly reflects the real architecture: public-data nuance (never "public =
// free to use"), the real providers, the real export/delete mechanism, and the cookie conclusion.
// ------------------------------------------------------------
test('E — the privacy policy states the required negation ("public data ≠ freely usable without restriction") exactly once, in that negated form, never as a bare positive claim elsewhere on the page',async()=>{
 const source=await readFile(new URL('../app/confidentialite/page.tsx',import.meta.url),'utf8');
 assert.match(source,/ne signifie pas qu’elle est librement exploitable sans restriction/,'the required negation must be present');
 const occurrences=source.match(/librement exploitable sans restriction/g)??[];
 assert.equal(occurrences.length,1,'the phrase must appear exactly once — inside the required negation, never repeated as a separate bare claim');
 assert.match(source,/base juridique appropriée/);
});
test('E — the privacy policy names the real providers (Supabase, Vercel, Anthropic, Brave Search) and never claims data is sold or shared with a data broker',async()=>{
 const source=await readFile(new URL('../app/confidentialite/page.tsx',import.meta.url),'utf8');
 for(const provider of ['Supabase','Vercel','Anthropic','Brave Search'])assert.match(source,new RegExp(provider));
 assert.match(source,/[Aa]ucune donnée n’est vendue/);
});
test('E — the privacy policy describes export and deletion exactly as they behave (anonymization, not physical deletion; organizational data retained; audit references retained)',async()=>{
 const source=await readFile(new URL('../app/confidentialite/page.tsx',import.meta.url),'utf8');
 assert.match(source,/anonymisées/);
 assert.match(source,/ne sont.*pas.*supprimées|ne sont pas supprimées/);
 assert.match(source,/références.*d.audit|d.audit.*conservées/);
 assert.doesNotMatch(source,/suppression (physique|totale|définitive de toutes)/i,'must never claim total physical erasure of all historical data');
});
test('E — the privacy policy concludes no cookie consent banner is required and states why (strictly necessary session storage only)',async()=>{
 const source=await readFile(new URL('../app/confidentialite/page.tsx',import.meta.url),'utf8');
 assert.match(source,/ne requièrent pas de recueil de consentement/);
 assert.match(source,/[Aa]ucune bannière de consentement/);
});
test('E — no analytics/marketing tracker (Google Analytics, Meta Pixel, Hotjar) is ever mentioned as present, and none exists in package.json',async()=>{
 const source=await readFile(new URL('../app/confidentialite/page.tsx',import.meta.url),'utf8');
 for(const tracker of [/Google Analytics/,/Meta Pixel/,/Hotjar/,/Mixpanel/])assert.doesNotMatch(source,tracker);
 // Checked against actual dependency package names only — never the raw file text, which also
 // contains this app's own script/feature names (e.g. the internal "beta-analytics" admin dashboard,
 // an in-house usage report, not a third-party marketing tracker).
 const pkg=JSON.parse(await readFile(new URL('../package.json',import.meta.url),'utf8'));
 const dependencyNames=Object.keys({...pkg.dependencies,...pkg.devDependencies}).join(' ').toLowerCase();
 for(const tracker of ['analytics','gtag','hotjar','mixpanel','segment','posthog'])
  assert.doesNotMatch(dependencyNames,new RegExp(tracker),`package.json must not depend on ${tracker}`);
});
test('E — CNIL complaint right is mentioned',async()=>{
 const source=await readFile(new URL('../app/confidentialite/page.tsx',import.meta.url),'utf8');
 assert.match(source,/CNIL/);
});

// ------------------------------------------------------------
// F — footer: present on the public landing screen, links to all 4 legal pages, mobile-first (reuses
// the existing responsive .site-footer rule, no design regression to the existing layout classes).
// ------------------------------------------------------------
const page=await readFile(new URL('../app/page.tsx',import.meta.url),'utf8');
const css=await readFile(new URL('../app/globals.css',import.meta.url),'utf8');
test('F — the welcome/landing screen renders a site-footer with the copyright line and all 4 legal page links',()=>{
 const welcomeMatch=[legacyWelcome(page)];
 assert.ok(welcomeMatch,'welcome screen JSX not found');
 const welcome=welcomeMatch[0];
 assert.match(welcome,/className="site-footer"/);
 assert.match(welcome,/© 2026 ProspectOS/);
 // The footer renders all 4 pages via LEGAL_PAGES.map (single source of truth, see src/domain/legal.ts)
 // rather than 4 literal hrefs — asserting the map call is the correct proof, not a per-page literal.
 const footerMatch=welcome.match(/<footer className="site-footer">[\s\S]*?<\/footer>/);
 assert.ok(footerMatch,'site-footer block not found');
 assert.match(footerMatch[0],/LEGAL_PAGES\.map\(p=><a key=\{p\.href\} href=\{p\.href\}>\{p\.label\}<\/a>\)/);
});
test('F — the footer CSS is mobile-first: a base rule plus an explicit narrow-viewport override, matching the existing responsive pattern',()=>{
 assert.match(css,/\.site-footer\{/);
 assert.match(css,/@media\(max-width:700px\)\{\.site-footer\{/);
});
test('F — the authenticated app also links to the 4 legal pages (from the account modal), without adding a permanent nav item that would clutter the main interface',()=>{
 const accountModalMatch=page.match(/\{modal==='account'&&<div className="modal-backdrop"[\s\S]*?<\/section><\/div>\}/);
 const accountModal=accountModalMatch?.[0]??'';
 assert.ok(accountModal,'account modal JSX not found');
 assert.match(accountModal,/className="legal-nav"/);
 const navMatch=accountModal.match(/<nav className="legal-nav">[\s\S]*?<\/nav>/);
 assert.ok(navMatch,'legal-nav block not found in account modal');
 assert.match(navMatch[0],/LEGAL_PAGES\.map\(p=><a key=\{p\.href\} href=\{p\.href\} target="_blank" rel="noreferrer">\{p\.label\}<\/a>\)/);
});

// ------------------------------------------------------------
// G — signup: legal links accessible before acceptance, checkbox never pre-checked, gates only the
// signup button (never the login button for an existing account).
// ------------------------------------------------------------
test('G — the signup checkbox defaults to unchecked (never pre-checked) via useState(false)',()=>{
 assert.match(page,/const \[legalAccepted,setLegalAccepted\]=useState\(false\)/);
});
test('G — the CGU/confidentialité links are present in the signup form, opening in a new tab so they remain reachable before ticking the box',()=>{
 const welcomeMatch=[legacyWelcome(page)];
 const welcome=welcomeMatch![0];
 assert.match(welcome,/href="\/cgu" target="_blank"/);
 assert.match(welcome,/href="\/confidentialite" target="_blank"/);
});
test('G — "Créer un compte" is disabled until the checkbox is checked; "Se connecter" (existing accounts) is never gated by it',()=>{
 const welcomeMatch=[legacyWelcome(page)];
 const welcome=welcomeMatch![0];
 assert.match(welcome,/onClick=\{\(\)=>login\(true\)\}>\{tr\(trialFull\?'landing\.createAccountCta':'landing\.trialCta'\)\}/);
 const createAccountButton=welcome.match(/<button type="button" className="primary" disabled=\{[^}]*\} onClick=\{\(\)=>login\(true\)\}>\{tr\(trialFull\?'landing\.createAccountCta':'landing\.trialCta'\)\}<\/button>/);
 assert.ok(createAccountButton,'signup CTA button not found with an expected disabled expression');
 assert.match(createAccountButton[0],/!legalAccepted/);
 const loginButton=welcome.match(/<button className="primary" disabled=\{[^}]*\}>\{tr\('landing\.loginButton'\)\}<\/button>/);
 assert.ok(loginButton,'Se connecter button not found');
 assert.doesNotMatch(loginButton[0],/legalAccepted/,'the existing-account login button must never depend on the new signup-only checkbox');
});
test('G — login() re-checks acceptance server-request-side (not just via the disabled button) before ever calling signUp, so a bypassed disabled attribute still can\'t sign up without acceptance',()=>{
 assert.match(page,/if\(signup&&!legalAccepted\)\{setNotice\(tr\('login\.legalRequired'\)\);return\}/);
});

// ------------------------------------------------------------
// H — versioned acceptance: recorded via Supabase Auth's own user_metadata on signUp (no new table,
// no new migration), and never read back anywhere to gate/block anything (so an existing account,
// including the historical INTERNAL one, is never affected).
// ------------------------------------------------------------
test('H — signUp records terms_version/privacy_version/terms_accepted_at via Supabase Auth\'s own options.data (user_metadata) — no new table, no new migration',()=>{
 // Owner request (25 nov. 2026, programme partenaires, migration 052): the optional partner code travels in the same
 // user_metadata, only with NEXT_PUBLIC_PARTNERS_ENABLED; the three acceptance fields are unchanged and still never read.
 assert.match(page,/auth\.auth\.signUp\(\{email,password,options:\{emailRedirectTo:confirmationRedirect\(window\.location\.origin\),data:\{terms_accepted_at:new Date\(\)\.toISOString\(\),terms_version:TERMS_VERSION,privacy_version:PRIVACY_VERSION,\.\.\.\(PARTNERS\?partnerSignupData\(partnerCode\):\{\}\),\.\.\.signupChoiceData\(window\.location\.search\)\}\}\}\)/);
});
test('H — TERMS_VERSION and PRIVACY_VERSION are non-empty version strings, single source of truth shared by the pages and the signup call',()=>{
 assert.match(TERMS_VERSION,/^\d{4}-\d{2}-\d{2}$/);
 assert.match(PRIVACY_VERSION,/^\d{4}-\d{2}-\d{2}$/);
});
test('H — the acceptance metadata is never read back anywhere in the codebase to gate or block an action — it is a pure evidentiary record, never an enforcement mechanism (so an existing account, including INTERNAL, is never retroactively blocked)',async()=>{
 for(const path of ['../src/server/entitlement.ts','../app/api/v1/[...path]/route.ts','../src/discovery/api.ts']){
  const source=await readFile(new URL(path,import.meta.url),'utf8');
  assert.doesNotMatch(source,/terms_accepted_at|terms_version|privacy_version/,`${path} must never read the acceptance metadata — it must never become a gate`);
 }
});
test('H — no migration exists for versioned acceptance specifically (it uses Supabase Auth user_metadata instead) — 012, when present, belongs to the unrelated later self-service-trial bloc, never to this one',async()=>{
 const {readdir}=await import('node:fs/promises');
 const files=await readdir(new URL('../db/migrations/',import.meta.url));
 for(const f of files.filter(f=>/^\d+_/.test(f))){
  const content=await readFile(new URL(`../db/migrations/${f}`,import.meta.url),'utf8');
  assert.doesNotMatch(content,/terms_accepted_at|terms_version|privacy_version/,`${f} must never persist versioned-acceptance fields — that stays in Supabase Auth user_metadata`);
 }
});

// ------------------------------------------------------------
// I — no secret ever appears in any legal/domain file added by this bloc.
// ------------------------------------------------------------
test('I — no secret-shaped string (API key, ciphertext, master key name) appears in any legal page or the legal domain module',async()=>{
 const files=['../src/domain/legal.ts',...legalRoutes.map(s=>`../app/${s}/page.tsx`)];
 for(const path of files){
  const source=await readFile(new URL(path,import.meta.url),'utf8');
  for(const forbidden of [/BYOK_MASTER_KEY\s*=/,/SUPABASE_SERVICE_ROLE_KEY\s*=/,/sk-ant-/,/encrypted_secret/,/auth_tag/])
   assert.doesNotMatch(source,forbidden,`${path} must never reference a secret value`);
 }
});
