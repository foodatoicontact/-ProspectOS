// UI-5A Prospects 2.0 (docs/UI_V2.md): v2 presentation of the Prospects entry on top of the legacy data and handlers.
// Pins the list (same visible prospects, FIT said in words, never a leading /100), the record hierarchy, the honest
// rendering of evidence (VERIFIED = proof, USER_DECLARED = "Déclaré par vous", never green, INFERRED / NOT_VERIFIED = to
// check), the reuse of the legacy handlers and dialogs, and the flag gating (flag OFF = the legacy screen, unchanged).
// Browser behaviour (320 px, desktop, light / dark, keyboard, reduced motion, actions) is checked with Playwright on
// the /ui-v2/prospects bench (Preview).
import test from 'node:test';
import assert from 'node:assert/strict';
import {readFileSync} from 'node:fs';
import {execSync} from 'node:child_process';
import {withoutSelfOutreach} from './self-outreach-strip.ts';
import {setApart,prospectRows,chosenStatus,notedWord,fitBadge,criteriaView,situationOf,advancedOf,criterionStateLabel,outreachDescriptionKey} from '../src/ui/v2/prospects/model.ts';
import {BENCH_CRITERIA,BENCH_EVENTS,benchProspects} from '../src/ui/v2/prospects/fixture.ts';
import {scoreProspect,type Prospect} from '../src/domain/core.ts';
import {estimateFit} from '../src/domain/fit-estimate.ts';
import {fitDisplay} from '../src/domain/score-display.ts';
import type {ReviewSummary} from '../src/components/evidence-presentation.ts';

const read=(p:string)=>readFileSync(new URL(p,import.meta.url),'utf8');
const NOW=new Date('2026-10-18T12:00:00Z');
const ALL=benchProspects(NOW);
const by=(id:string)=>ALL.find(p=>p.id===id)!;
// Owner request (25 Dec. 2026): the companies that refused prospecting are apart; the list is made of the others.
const LISTED=setApart(ALL).listed;
// The legacy list filter, verbatim (app/page.tsx `visible`): Prospects 2.0 receives this very array.
const legacyVisible=(ps:Prospect[],query:string,filter:string)=>ps.filter(p=>p.project_id==='bench'&&p.name.toLowerCase().includes(query.toLowerCase())&&(filter==='Tous'||p.status===filter));
const READY=(id:string):ReviewSummary=>({criteria:{},linkedEvidenceIds:[],contextEvidenceIds:[],ready:true,prospectId:id});
const record=(id:string,summary:ReviewSummary=READY(id))=>{const p=by(id);return criteriaView(scoreProspect(BENCH_CRITERIA,p.evidence,NOW).breakdown,estimateFit(BENCH_CRITERIA,p.evidence,NOW),summary,p,'fr')};

test('list — empty: no row',()=>{
 assert.deepEqual(prospectRows([],'fr',BENCH_EVENTS),[]);
});
// Owner decisions (22-23 Dec. 2026): the card says who, why and what to do. « À documenter », « Aucune information » and the
// default « À analyser » are gone; how the FIT is known stays in the record, folded.
test('list — one row per visible prospect, same order; name, place, chosen status, event and reason, or the one action',()=>{
 const rows=prospectRows(LISTED,'fr',BENCH_EVENTS);
 assert.deepEqual(rows.map(r=>r.id),LISTED.map(p=>p.id));
 const k=rows[0]!;
 // Owner request (27 Dec. 2026, one style for ProspectOS): the event and since when, said as everywhere; no initial, a state only when it changes what to do.
 assert.deepEqual([k.name,k.place,k.noted],['Cantine Exemple','De Blagnac à Toulouse',null]);assert.ok(!('initial' in k));
 assert.equal(rows.find(r=>r.id==='rotisserie')!.place,null,'no city: nothing is said, never invented');
 assert.deepEqual(Object.fromEntries(rows.map(r=>[r.id,[r.noted,r.event,!!r.why,r.todo]])),{
  cantine:[null,'Transfert de siège annoncé il y a 9 jours',true,null],
  burger:[null,null,false,'Identifier l’entreprise'],
  rotisserie:['contactée','Création annoncée il y a 6 jours',true,null],
  pizzeria:['intéressée','Reprise annoncée il y a 11 jours',true,null],
  brasserie:[null,null,false,'Trouver le numéro'],
 });
 assert.equal(chosenStatus('À analyser','fr'),null);assert.equal(chosenStatus('Ignoré','fr'),'Ignoré');
 // « entreprise » is feminine; and no « Trouver le numéro » for an example, nor for a company already answered about.
 assert.deepEqual(['Contacté','Intéressé','Gagné','Perdu'].map(s=>notedWord(s,'fr')),['contactée','intéressée','gagnée','perdue']);
 const quiet=LISTED.find(p=>p.id==='brasserie')!;const todo=(o:object)=>prospectRows([{...quiet,...o} as typeof quiet],'fr',{})[0]!.todo;
 assert.equal(todo({}),'Trouver le numéro');for(const status of ['Ignoré','Perdu','Gagné','Contacté'])assert.equal(todo({status}),null,status);
 assert.equal(todo({website:'https://a.fixture.example'}),null);
 // Not read yet, not readable, demo without an account, English: nothing is said about events, and nothing is claimed missing.
 for(const r of prospectRows(LISTED,'fr',null))assert.deepEqual([r.event,r.why,r.todo],[null,null,null]);
 for(const {status:_,...r} of rows)assert.doesNotMatch(JSON.stringify(r),/\/100|\bscore\b|À analyser|À documenter|Aucune information|manque/i,'no /100, no empty state in the list');
});
test('list — search and status filter: the legacy filter, untouched (the component only renders `visible`)',()=>{
 assert.deepEqual(legacyVisible(ALL,'PIZ','Tous').map(p=>p.id),['pizzeria']);
 assert.deepEqual(legacyVisible(ALL,'','Contacté').map(p=>p.id),['rotisserie']);
 assert.deepEqual(legacyVisible(ALL,'zzz','Tous'),[]);
 const page=read('../app/page.tsx');
 assert.match(page,/const visible=prospects\.filter\(p=>p\.project_id===projectId&&p\.name\.toLowerCase\(\)\.includes\(query\.toLowerCase\(\)\)&&\(filter==='Tous'\|\|p\.status===filter\)\);/);
 assert.match(page,/<v2\.ProspectsV2 locale=\{locale\} busy=\{busy\} visible=\{all\.filter\(p=>v2\.matchesName\(p,query\)&&\(filter==='Tous'\|\|p\.status===filter\)\)\} total=\{kept\.listed\.length\} apart=\{kept\.apart\}/);
 assert.match(page,/query=\{query\} onQuery=\{setQuery\} filter=\{filter\} onFilter=\{setFilter\}/);
 const ui=read('../src/ui/v2/prospects/ProspectsV2.tsx');
 assert.match(ui,/<option value="Tous">\{t\.all\}<\/option>\{p\.statuses\.map\(s=><option key=\{s\} value=\{s\}>\{statusLabel\(s,p\.locale\)\}<\/option>\)\}/,'same values as the legacy select');
 assert.match(ui,/onClick=\{\(\)=>\{p\.onQuery\(''\);p\.onFilter\('Tous'\)\}\}/,'no match: one action clears both');
});
test('FIT badge — fitDisplay wording; a declaration makes it "Estimé", never "Vérifié"',()=>{
 const e=(id:string)=>estimateFit(BENCH_CRITERIA,by(id).evidence,NOW);
 assert.equal(fitDisplay(e('burger')).kind,'none','the legacy badge rule does not count declarations');
 assert.equal(fitBadge(fitDisplay(e('burger')),e('burger'),'fr').kind,'estimated');
 assert.equal(fitBadge(fitDisplay(e('pizzeria')),e('pizzeria'),'en').label,'Verified');
 assert.equal(fitBadge(fitDisplay(e('rotisserie')),e('rotisserie'),'en').label,'To document');
});
test('record — USER_DECLARED is "Déclaré par vous" (its own basis), VERIFIED is a proof, NOT_VERIFIED / INFERRED are to check',()=>{
 const v=record('cantine');
 assert.deepEqual(v.map(c=>[c.key,c.state,c.stateLabel]),[
  ['target_fit','verified','Vérifié'],['local_decision','declared','Déclaré par vous'],['need_fit','to_verify','À vérifier'],['contactability','unknown','Non documenté']]);
 const declared=v[1]!.items[0]!;
 assert.deepEqual([declared.basis,declared.text,declared.note,declared.href,declared.verifiable],['declared','Critère rempli selon vous','Le gérant décide seul, vu au salon.',null,false],
  'a declaration: the person’s words, no source link, nothing to "verify"');
 assert.match(declared.statusLabel,/Déclaré par vous/);assert.doesNotMatch(declared.statusLabel,/^Vérifi/);
 const verified=v[0]!.items[0]!;
 assert.deepEqual([verified.basis,verified.href,verified.verifiable],['verified','https://presse.example/cantine',false]);
 const toCheck=v[2]!.items[0]!;
 assert.deepEqual([toCheck.basis,toCheck.verifiable,toCheck.statusLabel],['to_verify',true,'À confirmer']);
 const b=record('brasserie');assert.deepEqual([b[2]!.state,b[2]!.items[0]!.statusLabel],['to_verify','Supposée']);
 const m=record('burger');assert.deepEqual(m.slice(0,2).map(c=>c.state),['declared','declared_false']);
 assert.equal(criterionStateLabel('declared_false','fr'),'Déclaré non rempli par vous');
});
test('record — evidence the observations block already shows is not listed twice (legacy rule)',()=>{
 assert.deepEqual(record('cantine',{criteria:{},linkedEvidenceIds:[],contextEvidenceIds:[]}).flatMap(c=>c.items),[],'not loaded yet: nothing listed');
 const linked=record('cantine',{...READY('cantine'),linkedEvidenceIds:['k-n']});
 assert.deepEqual(linked.flatMap(c=>c.items.map(i=>i.id)),['k-v','k-d']);
 const pending=record('cantine',{...READY('cantine'),criteria:{contactability:{anchorId:'criterion-review-contactability',pending:2,total:2,tone:'pending' as never,statusLabel:'',excerpts:[]}}});
 assert.deepEqual([pending[3]!.state,pending[3]!.reviewAnchor],['to_verify','criterion-review-contactability']);
});
test('record — situation in one sentence; scores only in the advanced details',()=>{
 assert.equal(situationOf(record('cantine'),'fr'),'1 critère sur 4 vérifié · 1 déclaré par vous · 1 à vérifier · 1 à documenter.');
 assert.equal(situationOf(record('pizzeria'),'en'),'2 of 4 criteria verified · 2 to document.');
 const p=by('pizzeria');const s=scoreProspect(BENCH_CRITERIA,p.evidence,NOW);
 assert.deepEqual(advancedOf(s,fitDisplay(estimateFit(BENCH_CRITERIA,p.evidence,NOW)),'fr').map(f=>f.value),['50/100','non établi','0','50%','50/100'],'one style (owner request, 27 Dec. 2026): a word, not a long dash');
 assert.deepEqual(advancedOf(s,fitDisplay(estimateFit(BENCH_CRITERIA,p.evidence,NOW)),'fr',{score:20,estimated:{score:45}}).slice(0,2).map(f=>f.value),['20/100','45/100'],'INTENT in the details');
 assert.match(read('../src/ui/v2/prospects/record.css'),/\.pos-ui \.pos-island \.intent-pill\{display:none\}/,'no INTENT pill in the context section');
 assert.match(read('../app/page.tsx'),/summary:reviewSummary,intent:detailIntent,/);
 const ui=read('../src/ui/v2/prospects/ProspectsV2.tsx');
 const hero=ui.slice(ui.indexOf('<header className="pos-prec__hero">'),ui.indexOf('</header>',ui.indexOf('<header className="pos-prec__hero">')));
 assert.doesNotMatch(hero,/score|\/100|coverage|fit\.main/i,'no score in the hero');
 assert.ok(ui.indexOf('advancedOf(')>ui.indexOf('data-testid="record-advanced"'),'the numbers live in "Détails avancés"');
});
// Owner decision (22 Dec. 2026): three lines, then the follow-up, then everything else folded.
test('record — hierarchy: company, the three lines, follow-up, then folded: message, evidence, details',()=>{
 const ui=read('../src/ui/v2/prospects/ProspectsV2.tsx');
 const at=(n:string)=>{const i=ui.indexOf(n,ui.indexOf('function Record('));assert.ok(i>0,n);return i};
 const order=[at('className="pos-prec__hero"'),at('{r.whyCall}'),at('id="pos-prec-decision"'),at('id="record-message-fold"'),at('<Outreach '),at('id="record-proof-fold"'),at('id="pos-prec-situation"'),at('id="pos-prec-context"'),at('id="pos-prec-evidence"'),at('data-testid="record-history"'),at('data-testid="record-advanced"')];
 assert.deepEqual(order,[...order].sort((a,b)=>a-b));
});
test('colours — declared never borrows the verified green; the commercial status is neutral',()=>{
 // Owner request (27 Dec. 2026, one style for ProspectOS): the record has its own file; how a criterion is known is said in words, the icon is gone.
 const css=read('../src/ui/v2/prospects/prospects.css')+read('../src/ui/v2/prospects/record.css');
 assert.match(css,/\.pos-pev--declared\{border-left-color:var\(--pos-status-declared-dot\)/);
 assert.match(css,/\.pos-pcrit\[data-state="verified"\] \.pos-pcrit__label small\{color:var\(--pos-status-verified-fg\)\}/);
 assert.doesNotMatch(css,/data-state="declared"/,'declared stays neutral');
 for(const [,sel,body] of css.matchAll(/([^{}]+)\{([^{}]*)\}/g))if(/declared/.test(sel!))assert.doesNotMatch(body!,/verified/,`no verified colour on ${sel!.trim()}`);
 assert.doesNotMatch(css,/pos-pstatus/,'what the person noted is a sentence, not a label in a box');
 assert.doesNotMatch(css,/action-contact/,'the CONTACT green is not used on this screen');
 const ui=read('../src/ui/v2/prospects/ProspectsV2.tsx');
 assert.match(ui,/const BASIS_STATUS=\{verified:'verified',declared:'declared',to_verify:'verify'\} as const;/);
});
test('actions — the record calls the legacy handlers and dialogs; nothing is sent from here',()=>{
 const page=read('../app/page.tsx');
 const v2=page.slice(page.indexOf(' if(v2){'),page.indexOf(' return <div className="shell">'));
 assert.match(v2,/onStatus:status,onAddEvidence:\(\)=>setModal\('evidence'\),onAnalyze:\(\)=>setModal\('analyze'\),onAddChannel:\(\)=>setModal\('channel'\),onVerify:verifyEvidence,onReview:reviewCriterion,/);
 assert.match(v2,/onChange:setDraft,onGenerate:generate,onSave:saveDraft,onApprove:approveDraft,onCopy:copyApproved\}/);
 assert.match(v2,/onAdd=\{\(\)=>\{setQuickResume\(null\);setModal\(project\?'prospect':mode==='live'\?'quickstart':'project'\)\}\} onExport=\{\(\)=>v2\.saveProspectsCsv\(all,criteria,locale,project\?\.name\)\}/);
 assert.match(v2,/\{v2\.ProspectsV2|<v2\.ProspectsV2 /);
 // Owner decision (5 Dec. 2026): the product measurement (src/ui/v2/shell/ProductTracker.tsx, renders nothing) and the end-of-trial
 // screen (src/ui/v2/shell/TrialEnded.tsx, migration 062) follow the dialogs; the dialogs themselves stay the same and outside the shell.
 assert.match(page,/<\/Shell>\{overlays\}\{productTracker\}\{trialEnded\}<\/>\}/,'the legacy dialogs (prospect, evidence, analyze, channel) stay the same, outside the shell');
 const ui=read('../src/ui/v2/prospects/ProspectsV2.tsx');
 assert.doesNotMatch(ui,/fetch\(|api\(|mailto:|\.send\(|navigator\.clipboard/,'no network call, no sending, no copying from the component');
 assert.match(ui,/\{drafted&&o\.status==='APPROVED'&&<Button variant="secondary" size="md" disabled=\{busy\} onClick=\{o\.onCopy\}>/,'copy only once approved');
 assert.match(ui,/readOnly=\{o\.status!=='DRAFT'\}/);
 assert.match(ui,/target="_blank" rel="noopener noreferrer">\{t\.source\}/,'a source opens in a new tab');
 assert.match(v2,/linkedin:\(\(\)=>\{const c=current\.channels\?\.find\(c=>c\.kind==='linkedin'&&c\.verified&&safeLink\(c\.value\)\);return c\?safeLink\(c\.value\):null\}\)\(\)/,'LinkedIn only when verified and a safe link');
});
test('navigation — list until a record is opened; back returns to the list and focuses the row',()=>{
 const page=read('../app/page.tsx');
 assert.match(page,/record=\{current&&scored&&fit&&v2Record===current\.id\?/);
 // 26 Dec. 2026: the message prepared on another record is cleared before this one is drawn (it opened the fold).
 assert.match(page,/onOpen=\{id=>\{revision\.current\+\+;if\(v2DraftFor\.current&&v2DraftFor\.current!==id\)clearDraft\(\);setSelected\(id\);setFromDiscovery\(false\);setFromList\(true\);setV2Record\(id\)\}\}/,'the legacy row click, plus "open"');
 assert.match(page,/back:origin==='discovery'\?\{label:tr\('discovery\.backToSearch'\)\.replace\(\/\^←\\s\*\/,''\),onBack:backToDiscovery\}:\{label:tr\('detail\.backToProspects'\)\.replace\(\/\^←\\s\*\/,''\),onBack:\(\)=>\{setV2Focus\(current\.id\);setV2Record\(''\)\}\}/);
 assert.match(page,/if\(target==='prospects'\)\{setV2Record\(''\);setV2Focus\(null\);setFromDiscovery\(false\)\}/,'the nav entry always shows the list');
 for(const open of ["setSelected(p.id);setFromDiscovery(false);setFromList(true);setV2Record(p.id);","clearDraft();setSelected(prospectId);setV2Record(prospectId);","onOpenProspect={id=>{setSelected(id);setV2Record(id);"])
  assert.ok(page.includes(open),open);
 assert.match(page,/if\(v2DraftFor\.current&&v2DraftFor\.current!==v2Record\)clearDraft\(\)/,'a draft never follows another record');
 const ui=read('../src/ui/v2/prospects/ProspectsV2.tsx');
 assert.match(ui,/useEffect\(\(\)=>\{if\(p\.focusId\)refs\.current\.get\(p\.focusId\)\?\.focus/);
 assert.match(ui,/<h2 id="pos-prec-name" ref=\{heading\} tabIndex=\{-1\}/);
});
test('accessibility — labelled controls, keyboard rows, 44 px targets, reduced motion, forced colours',()=>{
 const ui=read('../src/ui/v2/prospects/ProspectsV2.tsx');
 assert.match(ui,/aria-label=\{t\.open\(row\.name\)\}/);
 assert.match(ui,/<span className="pos-visually-hidden">\{t\.search\}<\/span>/);
 assert.match(ui,/<span className="pos-visually-hidden">\{t\.filter\}<\/span>/);
 assert.match(ui,/e\.key!=='ArrowDown'&&e\.key!=='ArrowUp'/);
 assert.match(ui,/aria-live="polite"/);
 const css=read('../src/ui/v2/prospects/prospects.css');
 assert.match(css,/\.pos-prow\{[^}]*min-height:var\(--pos-size-target\)/);
 assert.match(css,/@media \(forced-colors:active\)\{\.pos-ui \.pos-prow__line\{border-bottom-color:CanvasText\}\}/);
 assert.doesNotMatch(css,/transition|animation/,'nothing moves in the list');
 const rec=read('../src/ui/v2/prospects/record.css');
 assert.match(rec,/@media \(prefers-reduced-motion:reduce\)\{\.pos-ui \.pos-pdetails>summary \.pos-icon\{transition:none\}\}/);
 assert.match(rec,/@media \(forced-colors:active\)/);assert.match(rec,/\.pos-pdetails>summary\{[^}]*min-height:52px/);
 for(const rule of (css+rec).match(/^\.pos-ui[^{]*\{/gm)??[])assert.ok(rule.startsWith('.pos-ui '),rule);
});
test('flag OFF — the legacy Prospects screen is unchanged (its markup is byte-identical to main)',()=>{
 const before=execSync('git show 8a927c4:app/page.tsx',{cwd:new URL('..',import.meta.url),encoding:'utf8'});
 const page=withoutSelfOutreach(read('../app/page.tsx')); // Self-Outreach (035) fragments aside
 const region=(src:string)=>src.slice(src.indexOf(" {view==='prospects'&&!showQuickStart&&<div className="),src.indexOf(' const overlays=<>'));
 assert.ok(region(before).length>1000);
 assert.equal(region(page),region(before),'legacy list + record');
 const shell=(src:string)=>src.slice(src.indexOf(' return <div className="shell">'));
 assert.equal(shell(page),shell(before),'legacy shell');
 assert.equal(page.slice(page.indexOf(' const overlays=<>'),page.indexOf(' const contentClass=')),before.slice(before.indexOf(' const overlays=<>'),before.indexOf(' const contentClass=')),'same dialogs');
});
test('scope — no migration, NBA, ZF, Discovery, Stripe, pricing or public site file changed',()=>{
 const changed=execSync('git diff --name-only 8a927c4 836d8e9',{cwd:new URL('..',import.meta.url),encoding:'utf8'}).split('\n').filter(Boolean);
 for(const f of changed)assert.doesNotMatch(f,/^db\/|^src\/(nba|ux|discovery|signal-discovery|server|domain|outreach)\/|stripe|pricing|^src\/ui\/v2\/(public|home)\/|^app\/(api|tarifs)/,f);
});
test('mobile polish — export quieter than add, nothing said of an unknown place, lines that wrap (320–390 px)',()=>{
 const ui=read('../src/ui/v2/prospects/ProspectsV2.tsx'),css=read('../src/ui/v2/prospects/prospects.css');
 assert.match(ui,/<Button variant="quiet" size="md" className="pos-plist__export" onClick=\{p\.onExport\}>/);
 assert.match(ui,/<Button variant="primary" size="md" disabled=\{p\.busy\} onClick=\{p\.onAdd\}>/,'add stays the primary action');
 // Owner request (27 Dec. 2026, one style for ProspectOS): lines separated by a rule, no card, no label in a box.
 assert.match(ui,/\{row\.place&&<span className="pos-prow__place">\{row\.place\}<\/span>\}/);
 // Owner request (26 Dec. 2026): « deux étiquettes ne se chevauchent jamais, elles passent à la ligne » — each on its own line, whole.
 assert.match(css,/\.pos-prow__say\{display:grid;[^}]*overflow-wrap:anywhere/);assert.match(css,/\.pos-prow__name\{[^}]*overflow-wrap:anywhere/);
 assert.doesNotMatch(css.match(/^\.pos-ui[^\n]*\.pos-prow[^\n]*$/gm)!.join('\n'),/nowrap|overflow:hidden|ellipsis/);
 assert.match(css,/\.pos-prow__line\{border-bottom:1px solid var\(--pos-hairline\)\}/);assert.doesNotMatch(ui.slice(ui.indexOf('function Row('),ui.indexOf('function Banners(')),/<Icon|initial/);
});
test('evidence excerpt — the quoted source takes its background AND its text from the theme (readable in dark mode)',()=>{
 const css=read('../src/ui/v2/prospects/record.css');
 // Owner request (27 Dec. 2026, one style for ProspectOS): no box around the quote; its text and the ground under it both come from the theme.
 assert.match(css,/\.pos-ui \.pos-island \.observations blockquote\{background:none;border-left:2px solid var\(--pos-border-strong\);border-radius:0;color:var\(--pos-text-1\)\}/);
 // The legacy light rule stays as is for the legacy screen (flag OFF); only the v2 island overrides it.
 assert.match(read('../app/globals.css'),/\.observations blockquote\{margin:10px 0;padding:8px 12px;border-left:3px solid #bad498;background:#f7f9f3;/);
});

// Vidéo démo (3 déc. 2026) : « Message générique » was shown above a draft whose angle was a verified signal.
test('a draft built on a verified angle is never described as generic', () => {
 assert.equal(outreachDescriptionKey('',[],null),'outreach.noDraftDesc');
 assert.equal(outreachDescriptionKey('Bonjour',[],'signal'),'outreach.withEvidenceDesc');
 assert.equal(outreachDescriptionKey('Bonjour',[],'public_content_pinned'),'outreach.withEvidenceDesc');
 assert.equal(outreachDescriptionKey('Bonjour',['e1'],null),'outreach.withEvidenceDesc');
 assert.equal(outreachDescriptionKey('Bonjour',[],'generic'),'outreach.genericDesc');
 assert.equal(outreachDescriptionKey('Bonjour',[],null),'outreach.genericDesc');
 assert.match(readFileSync(new URL('../app/page.tsx',import.meta.url),'utf8'),/description:tr\(v2\.outreachDescriptionKey\(draft,draftEvidenceIds,draftAngle\?\.type\)\)/);
});
