// PR C, step C1 — « Votre cible » (src/ui/v2/onboarding/WatchSetup.tsx). Owner decision (6 Dec. 2026): the screen speaks
// plainly — never the words ICP, NAF nor poids — it offers « C'est bon » and « Modifier », the two fallbacks (free phrase,
// three questions) and lets the person choose among candidates (never chosen for them); it is mounted in the v2 shell.
import test from 'node:test';
import {strict as assert} from 'node:assert';
import {readFileSync} from 'node:fs';
const read=(p:string)=>readFileSync(new URL(p,import.meta.url),'utf8');
const code=(s:string)=>s.split('\n').filter(l=>!l.trim().startsWith('//')).join('\n');
test('the screen never shows ICP, NAF nor poids',()=>{
 const src=code(read('../src/ui/v2/onboarding/WatchSetup.tsx'));
 assert.doesNotMatch(src,/\b(ICP|NAF|APE)\b|poids|pond[ée]ration/i);
});
test('the screen: paste the site, choose a candidate, confirm or change, the free field and the list',()=>{
 const src=read('../src/ui/v2/onboarding/WatchSetup.tsx');
 for(const s of ['Collez l’adresse de votre site','Laquelle est votre entreprise ?','C’est bon','Modifier',
  // Owner decision (23 Dec. 2026): the two fallbacks are « Que vendez-vous ? » in the person's own words (the customers apart)
  // and the whole list; the refused companies are said once, at the bottom.
  'Que vendez-vous ?','Ex. : extincteurs','Vos clients','Choisir dans la liste des métiers','sur 30 jours',
  'Nous vous proposons seulement des sociétés actives qui ne se sont pas opposées à la prospection. Jamais une entreprise individuelle.'])assert.ok(src.includes(s),s);
 assert.match(src,/onboarding\/candidate/);assert.match(src,/watch-preview/);assert.match(src,/watch-profile/);
});
test('mounted in the v2 shell, in the « cible » view',()=>{
 // Owner decision (6 Dec. 2026, after the Today fix): the shell also exports requestSiteFocus (« Voir mes entreprises »).
 // Owner request (27 Dec. 2026: the homepage at 95 at least on a phone): the screens are in screens.tsx, loaded with the shell's first drawing.
 assert.match(read('../src/ui/v2/shell/screens.tsx'),/export \{WatchSetup\} from '\.\.\/onboarding\/WatchSetup\.tsx';/);
 assert.match(read('../src/ui/v2/shell/AppShell.tsx'),/export \{requestSiteFocus,requestWiden\} from '\.\.\/onboarding\/focus\.ts';/,'asked before the screen exists');
 // Owner decision (2026-12-07): « Votre cible » is mounted by TargetScreen (the old manual form behind « Réglages avancés »).
 assert.match(read('../app/page.tsx'),/view==='icp'&&project&&<v2\.TargetScreen key=\{`cible-\$\{project\.id\}`\} live=\{mode==='live'\} projectId=\{project\.id\} token=\{token\}/);
 // Owner decision (2026-12-07, fixed « C'est bon » bar): after « C'est bon » the page says « Votre cible est enregistrée » and goes to Aujourd'hui.
 assert.match(read('../src/ui/v2/onboarding/TargetScreen.tsx'),/\{live&&<WatchSetup projectId=\{projectId\} token=\{token\} onPhase=\{onPhase\} onConfirmed=\{\(\)=>onConfirmed\?\.\(t\.saved\)\}\/>\}/);
});
