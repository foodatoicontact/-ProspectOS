import test from 'node:test';
import assert from 'node:assert/strict';
import {readFile} from 'node:fs/promises';
import {DEMO_NOTES,DEMO_NOTES_EN,DEMO_PROJECT,DEMO_PROSPECTS,DEMO_ONBOARDING_STEPS,DEMO_REAL_LABEL,DEMO_REAL_LABEL_EN,DEMO_LIVE_LIMITATIONS,DEMO_LIVE_LIMITATIONS_EN,forgetRealDemo} from '../src/domain/demo.ts';
import {readFileSync} from 'node:fs';
import {FICTIONAL,isFictional} from '../src/domain/to-identify.ts';
import {isUnidentified,prospectRows,prospectsCsv} from '../src/ui/v2/prospects/model.ts';
import {scoreProspect,FOODATOI_CRITERIA,NO_UNAUTHORIZED_LINKEDIN_AUTOMATION} from '../src/domain/core.ts';
import {FIXTURE_COMPANIES,GENERIC_FIXTURE_COMPANIES,FIXTURE_LABEL} from '../src/discovery/providers/fixture.ts';
import {fr} from '../src/i18n/fr.ts';
import {evidenceStatusLabel} from '../src/i18n/labels.ts';

// ------------------------------------------------------------
// A — onboarding content: exists, is the factual 7-step mechanism (no marketing language), and is
// actually rendered by the page (not just defined and unused).
// ------------------------------------------------------------
test('A — DEMO_ONBOARDING_STEPS has exactly the 7 factual steps of the evidence-first mechanism',()=>{
 assert.equal(DEMO_ONBOARDING_STEPS.length,7);
 for(const step of DEMO_ONBOARDING_STEPS){assert.equal(typeof step,'string');assert.ok(step.trim().length>0)}
 assert.match(DEMO_ONBOARDING_STEPS[3],/humain/i);
 assert.match(DEMO_ONBOARDING_STEPS[4],/vérifi/i);
});
test('A — app/page.tsx imports and renders DEMO_ONBOARDING_STEPS, dismissibly, only in demo mode',async()=>{
 const source=await readFile(new URL('../app/page.tsx',import.meta.url),'utf8');
 assert.match(source,/DEMO_ONBOARDING_STEPS/);
 // The i18n bloc picks between the FR/EN sibling arrays by locale — still exactly DEMO_ONBOARDING_STEPS
 // (or its EN sibling) driving the same .map(), never a third, different list.
 assert.match(source,/\(locale==='fr'\?DEMO_ONBOARDING_STEPS:DEMO_ONBOARDING_STEPS_EN\)\.map/);
 assert.match(source,/mode==='demo'&&showDemoHelp/);
 assert.match(source,/dismissDemoHelp/);
});

// ------------------------------------------------------------
// B — the coverage===0 state gets an actionable hint instead of (or in addition to) the generic
// "low score" text — this is the fix for the reported "looks broken" first impression.
// ------------------------------------------------------------
test('B — the prospect detail view gives an actionable hint (not just a generic caption) when coverage is 0',async()=>{
 const source=await readFile(new URL('../app/page.tsx',import.meta.url),'utf8');
 assert.match(source,/scored\.coverage===0/);
 assert.match(source,/tr\('detail\.coverageZero'\)/);
 assert.match(fr['detail.coverageZero'],/J.ai vérifié la source : valider/);
});

// ------------------------------------------------------------
// C — real vs. fixture labeling: two textually distinct labels, both surfaced in the UI, neither
// invented (DEMO_REAL_LABEL, « Exemple fictif », for the 5 examples, FIXTURE_LABEL — ProspectOS's own existing
// constant — for Discovery-found TEST companies). No new "is this fixture" logic duplicated: the page
// must reuse the existing isFixtureUrl rather than re-deriving it from a URL pattern itself.
// ------------------------------------------------------------
test('C — DEMO_REAL_LABEL and FIXTURE_LABEL are distinct, non-empty, and both rendered in app/page.tsx',async()=>{
 assert.notEqual(DEMO_REAL_LABEL,FIXTURE_LABEL);
 assert.ok(DEMO_REAL_LABEL.trim().length>0);
 const source=await readFile(new URL('../app/page.tsx',import.meta.url),'utf8');
 assert.match(source,/DEMO_REAL_LABEL/);
 assert.match(source,/FIXTURE_LABEL/);
 assert.match(source,/isFixtureUrl/);
});
test('C — app/page.tsx imports isFixtureUrl from the fixture module rather than redefining fixture-detection logic',async()=>{
 const source=await readFile(new URL('../app/page.tsx',import.meta.url),'utf8');
 assert.match(source,/import\s*\{FIXTURE_LABEL,isFixtureUrl\}\s*from\s*'\.\.\/src\/discovery\/providers\/fixture'/);
});

// ------------------------------------------------------------
// D — the real-site AI analysis form is disabled up front in demo mode (not just erroring on submit),
// and still never bypasses entitlement/quota in live mode.
// ------------------------------------------------------------
test('D — the offer-analysis form is disabled and explained up front in demo mode, not just erroring on submit',async()=>{
 const source=await readFile(new URL('../app/page.tsx',import.meta.url),'utf8');
 assert.match(source,/mode==='demo'&&<p className="muted">\{tr\('icp\.demoAnalyzeNote'\)\}/);
 assert.match(source,/disabled=\{busy\|\|mode==='demo'\}>\{tr\('icp\.analyzeOffer'\)\}/);
 assert.match(fr['icp.demoAnalyzeNote'],/L.analyse IA devient disponible une fois votre compte créé \(essai gratuit de 7 jours\)/);
});
test('D — analyze-company is still only ever called through the api() helper (server-side, entitlement-gated), never a direct provider call from the client',async()=>{
 const source=await readFile(new URL('../app/page.tsx',import.meta.url),'utf8');
 assert.match(source,/api\('analyze-company','POST'/);
 assert.doesNotMatch(source,/anthropic\.com/i);
});

// ------------------------------------------------------------
// E — REGRESSION GUARDS: nothing about the evidence-first invariant, the demo's default (unverified)
// state, Copy!=Contacted, or LinkedIn automation was weakened by this UI-only change.
// ------------------------------------------------------------
test('E — every DEMO_PROSPECTS evidence item is still NOT_VERIFIED with no verifier by default (no auto-verify introduced)',()=>{
 for(const p of DEMO_PROSPECTS)for(const e of p.evidence){assert.equal(e.status,'NOT_VERIFIED');assert.equal(e.verified_by,null)}
});
test('E — scoring an untouched demo prospect still yields score 0 and coverage 0 (the initial state was not artificially boosted)',()=>{
 const first=DEMO_PROSPECTS[0];
 const scored=scoreProspect(FOODATOI_CRITERIA,first.evidence);
 assert.equal(scored.score,0);
 assert.equal(scored.coverage,0);
 for(const b of scored.breakdown)assert.equal(b.state,'UNKNOWN');
});
test('E — Copy vs Marquer contacté remain two distinct, human-driven actions',async()=>{
 const source=await readFile(new URL('../app/page.tsx',import.meta.url),'utf8');
 assert.match(source,/tr\('outreach\.copyNotice'\)/);
 assert.match(source,/tr\('outreach\.markContacted'\)/);
 assert.match(fr['outreach.copyNotice'],/Ce clic ne prouve pas un envoi/);
 assert.match(fr['outreach.markContacted'],/Marquer contacté/);
});
test('E — no LinkedIn automation was introduced; the product invariant flag is unchanged',()=>{
 assert.equal(NO_UNAUTHORIZED_LINKEDIN_AUTOMATION,true);
});
test('E — no LinkedIn automation keywords appear anywhere in app/page.tsx',async()=>{
 const source=await readFile(new URL('../app/page.tsx',import.meta.url),'utf8');
 assert.doesNotMatch(source,/linkedin.*(automat|scrape|bot|bulk)/i);
});
test('E — analyze-company remains entitlement-gated server-side (route.ts unchanged in this area)',async()=>{
 const source=await readFile(new URL('../app/api/v1/[...path]/route.ts',import.meta.url),'utf8');
 assert.match(source,/resource==='analyze-company'&&request\.method==='POST'/);
 assert.match(source,/await requireActiveEntitlement\(db,user\.id\)/);
});

// ------------------------------------------------------------
// F — reset: exists, is demo-scoped only, never touches session/auth/account state, and actually
// restores the pristine onboarding + prospects.
// ------------------------------------------------------------
test('F — a resetDemo action exists, guarded to demo mode, and is only rendered as a demo-mode button',async()=>{
 const source=await readFile(new URL('../app/page.tsx',import.meta.url),'utf8');
 assert.match(source,/function resetDemo\(\)\{if\(mode!=='demo'\)return;/);
 assert.match(source,/mode==='demo'&&<button className="text-button" disabled=\{busy\} onClick=\{resetDemo\}>/);
});
test('F — resetDemo touches only the two demo-scoped localStorage keys, then replays demo() — never an api() call, never token/session/account state',async()=>{
 const source=await readFile(new URL('../app/page.tsx',import.meta.url),'utf8');
 const fn=source.match(/function resetDemo\(\)\{[^}]*\}/)?.[0]??'';
 assert.ok(fn,'resetDemo body not found');
 assert.match(fn,/localStorage\.removeItem\('prospectos-demo-v1'\)/);
 assert.match(fn,/localStorage\.removeItem\('prospectos-demo-help-dismissed'\)/);
 assert.match(fn,/demo\(\)/);
 assert.doesNotMatch(fn,/api\(/);
 assert.doesNotMatch(fn,/setToken|setUserEmail|setOrgName|setRole|setBetaActive|setEntitlementPlan|signOut/);
});
test('F — resetDemo never removes any localStorage key other than the two demo-scoped ones (no wildcard clear)',async()=>{
 const source=await readFile(new URL('../app/page.tsx',import.meta.url),'utf8');
 const fn=source.match(/function resetDemo\(\)\{[^}]*\}/)?.[0]??'';
 const removals=[...fn.matchAll(/localStorage\.removeItem\('([^']+)'\)/g)].map(m=>m[1]);
 assert.deepEqual(new Set(removals),new Set(['prospectos-demo-v1','prospectos-demo-help-dismissed']));
 assert.doesNotMatch(fn,/localStorage\.clear\(\)/);
});

// ------------------------------------------------------------
// G — Discovery discloses, in demo mode, that results are synthetic TEST data and that no real web
// search ever runs — placed where the confusion is actually created, not just in the onboarding panel.
// ------------------------------------------------------------
test('G — DiscoveryPanel explicitly discloses TEST/synthetic data and "no real search" in demo mode',async()=>{
 const source=await readFile(new URL('../src/components/DiscoveryPanel.tsx',import.meta.url),'utf8');
 assert.match(source,/mode==='demo'&&<div className="note">\{tr\('discovery\.demoNote'\)\}/);
 assert.match(fr['discovery.demoNote'],/entreprises TEST synthétiques/);
 assert.match(fr['discovery.demoNote'],/aucune recherche web réelle/);
});
test('H — Brave is still unconditionally disabled in demo mode (no real Discovery activated)',async()=>{
 const source=await readFile(new URL('../src/components/DiscoveryPanel.tsx',import.meta.url),'utf8');
 assert.match(source,/disabled=\{mode==='demo'\|\|!available\}/);
 assert.match(source,/if\(mode==='demo'\)\{const p=new FixtureProvider\(\)/);
});

// ------------------------------------------------------------
// I — owner decision (26 Dec. 2026): « exemples fictifs, avec « Exemple fictif » visible sur chaque fiche. Aucun nom, adresse
// ou SIREN réel, même proche. »
// ------------------------------------------------------------
test('I — the demo holds fictional examples only: no real name, address, phone, SIREN or site',()=>{
 assert.equal(DEMO_REAL_LABEL,'Exemple fictif');assert.equal(DEMO_REAL_LABEL_EN,'Fictional example');assert.equal(DEMO_PROSPECTS.length,5);
 for(const p of DEMO_PROSPECTS){
  assert.match(p.name,/^(Restaurant|Pizzeria|Salon de thé) (fictif|fictive) [A-E]$/);assert.equal(p.city,'Ville fictive');assert.deepEqual(p.channels,[]);
  for(const u of [p.website,...p.evidence.map(e=>e.source_url)])assert.match(u,/^https:\/\/[a-z-]+\.exemple-fictif\.example\/$/);
  assert.ok(isFictional(p)&&isUnidentified(p));
 }
 const all=JSON.stringify([DEMO_PROSPECTS,DEMO_PROJECT.name,DEMO_PROJECT.offer,DEMO_NOTES,DEMO_NOTES_EN,DEMO_LIVE_LIMITATIONS,DEMO_LIVE_LIMITATIONS_EN]);
 assert.doesNotMatch(all.replace(/20\d\d-\d\d-\d\d/g,''),/\d{2,}/,'no number that could be a street, a phone or a SIREN');
 assert.doesNotMatch(all,/Foodatoi|Uber|Deliveroo|Rushour|Toulouse|Lombez|Tacos|Fuzion|Pimp|Bapz|\b(rue|avenue|boulevard)\b/i);
 for(const [k,v] of Object.entries({...DEMO_NOTES,...DEMO_NOTES_EN})){assert.ok(DEMO_PROSPECTS.some(p=>p.id===k),k);assert.ok(v)}
});
test('I — « Exemple fictif » on every record, its links closed, nothing to contact it with; a real company never carries it',()=>{
 for(const locale of ['fr','en'] as const){const label=FICTIONAL[locale];
  const rows=prospectRows(DEMO_PROSPECTS,FOODATOI_CRITERIA,locale,new Date('2026-12-26'));assert.ok(rows.every(r=>r.fictional&&!r.toIdentify));
  assert.equal(prospectsCsv(DEMO_PROSPECTS,FOODATOI_CRITERIA,locale,scoreProspect,r=>JSON.stringify(r)).split(label).length-1,5,'in the export too')}
 const ui=readFileSync(new URL('../src/ui/v2/prospects/ProspectsV2.tsx',import.meta.url),'utf8');
 assert.match(ui,/\{row\.fictional&&<span className="pos-pstatus pos-pstatus--muted" data-testid="prospect-row-fictional">\{t\.fictional\}/);
 assert.match(ui,/const unidentified=isUnidentified\(pr\)\|\|fictional/);assert.match(ui,/site=fictional\?null:safeLink\(pr\.website\)/);
 assert.ok(isFictional({website:FIXTURE_COMPANIES[0]!.website}),'the TEST companies of the demo search as well');
 for(const c of [...FIXTURE_COMPANIES,...GENERIC_FIXTURE_COMPANIES]){assert.match(c.name,/^TEST — (Société fictive (Alpha|Nova|Horizon)|(Burger|Boulangerie|Snack) Démonstration)$/);assert.match(c.address,/rue fictive — TEST$/)}
 for(const w of ['https://exemple-fictif.fr/','https://exemple-fictif.example.com/','https://client.example/','https://fixture.example/','',null,undefined])assert.equal(isFictional({website:w}),false,String(w));
});
test('I — a device that kept the former demo forgets it once; what was done in the new one is kept',()=>{
 const store=(v:string|null)=>{let kept=v;const gone:string[]=[];return {gone,getItem:()=>kept,removeItem:(k:string)=>{gone.push(k);if(k==='prospectos-demo-v1')kept=null},get kept(){return kept}}};
 const old=store(JSON.stringify({projects:[{id:'foodatoi-demo'}],prospects:[{id:'newschool'}]}));assert.equal(forgetRealDemo(old),true);assert.equal(old.kept,null);assert.ok(old.gone.includes('prospectos-signals:newschool')&&old.gone.includes('prospectos-observations:bapz'),'what quoted a real name as well');
 const copied=store(JSON.stringify({projects:[{id:'x'}],prospects:[{id:'bapz'}]}));assert.equal(forgetRealDemo(copied),true);
 const broken=store('{');assert.equal(forgetRealDemo(broken),true);
 const now=store(JSON.stringify({projects:[DEMO_PROJECT],prospects:DEMO_PROSPECTS}));assert.equal(forgetRealDemo(now),false);assert.ok(now.kept);
 assert.equal(forgetRealDemo(store(null)),false);assert.equal(forgetRealDemo(),false,'no storage');
 assert.match(readFileSync(new URL('../src/ui/v2/home/HomeV2.tsx',import.meta.url),'utf8'),/useEffect\(\(\)=>\{forgetRealDemo\(\)\},\[\]\);/,'on the home page, before the demo can be opened');
});

// ------------------------------------------------------------
// J — verification attribution: a demo-mode self-declared verification never reads the same as a bare
// "Vérifiée" that could be mistaken for an automatic/system check.
// ------------------------------------------------------------
test('J — evidence verified by the demo self-declaration flow is labeled as a human declaration, not a bare "Vérifiée"',async()=>{
 // This branching now lives in evidenceStatusLabel (src/i18n/labels.ts), called from app/page.tsx as
 // evidenceStatusLabel(e.status,e.verified_by,locale) — verified directly here at the behavioral level.
 const source=await readFile(new URL('../app/page.tsx',import.meta.url),'utf8');
 assert.match(source,/evidenceStatusLabel\(e\.status,e\.verified_by,locale\)/);
 assert.equal(evidenceStatusLabel('VERIFIED','demo-human','fr'),'Vérifiée · déclaration humaine (démo)');
 assert.equal(evidenceStatusLabel('VERIFIED',null,'fr'),'Vérifiée');
});

// ------------------------------------------------------------
// K — the live-capability limitation is stated explicitly and never overclaims (never "discovered
// live", never claims Brave or a live analysis ran in this public demo).
// ------------------------------------------------------------
test('K — DEMO_LIVE_LIMITATIONS states the real limitation without overclaiming a live capability',()=>{
 assert.equal(DEMO_LIVE_LIMITATIONS.length,4);
 const joined=DEMO_LIVE_LIMITATIONS.join(' ');
 assert.doesNotMatch(joined,/découvert(e|es)? en direct/i);
 assert.doesNotMatch(joined,/analyse live réelle/i);
 assert.match(joined,/aucune recherche web réelle/i);
 assert.match(joined,/n.est pas exécutée dans cette démo publique/i);
});
test('K — app/page.tsx renders DEMO_LIVE_LIMITATIONS inside the onboarding panel',async()=>{
 const source=await readFile(new URL('../app/page.tsx',import.meta.url),'utf8');
 assert.match(source,/\(locale==='fr'\?DEMO_LIVE_LIMITATIONS:DEMO_LIVE_LIMITATIONS_EN\)\.map/);
});

// ------------------------------------------------------------
// L — no new external API surface was added by this follow-up patch (text/state only).
// ------------------------------------------------------------
test('L — no new fetch/api call was introduced by the follow-up patch (reset and disclosures are local-only)',async()=>{
 const page=await readFile(new URL('../app/page.tsx',import.meta.url),'utf8');
 const panel=await readFile(new URL('../src/components/DiscoveryPanel.tsx',import.meta.url),'utf8');
 for(const source of [page,panel])assert.doesNotMatch(source,/fetch\(['"`]https?:/);
});
