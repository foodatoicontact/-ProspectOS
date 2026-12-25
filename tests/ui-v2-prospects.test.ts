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
import {prospectRows,matchOf,enoughContacts,fitBadge,criteriaView,situationOf,advancedOf,criterionStateLabel,outreachDescriptionKey,pendingChecks} from '../src/ui/v2/prospects/model.ts';
import {BENCH_CRITERIA,benchProspects} from '../src/ui/v2/prospects/fixture.ts';
import {scoreProspect,type Prospect} from '../src/domain/core.ts';
import {MIN_SAMPLE} from '../src/domain/feedback.ts';
import {estimateFit} from '../src/domain/fit-estimate.ts';
import {fitDisplay} from '../src/domain/score-display.ts';
import type {ReviewSummary} from '../src/components/evidence-presentation.ts';

const read=(p:string)=>readFileSync(new URL(p,import.meta.url),'utf8');
const NOW=new Date('2026-10-18T12:00:00Z');
const ALL=benchProspects(NOW);
const by=(id:string)=>ALL.find(p=>p.id===id)!;
// The legacy list filter, verbatim (app/page.tsx `visible`): Prospects 2.0 receives this very array.
const legacyVisible=(ps:Prospect[],query:string,filter:string)=>ps.filter(p=>p.project_id==='bench'&&p.name.toLowerCase().includes(query.toLowerCase())&&(filter==='Tous'||p.status===filter));
const READY=(id:string):ReviewSummary=>({criteria:{},linkedEvidenceIds:[],contextEvidenceIds:[],ready:true,prospectId:id});
const record=(id:string,summary:ReviewSummary=READY(id))=>{const p=by(id);return criteriaView(scoreProspect(BENCH_CRITERIA,p.evidence,NOW).breakdown,estimateFit(BENCH_CRITERIA,p.evidence,NOW),summary,p,'fr')};

test('list — empty: no row',()=>{
 assert.deepEqual(prospectRows([],BENCH_CRITERIA,'fr',NOW),[]);
});
test('list — one row per visible prospect, same order; name, place, human status, FIT in words',()=>{
 const rows=prospectRows(ALL,BENCH_CRITERIA,'fr',NOW);
 assert.deepEqual(rows.map(r=>r.id),ALL.map(p=>p.id));
 const k=rows[0]!;
 assert.deepEqual([k.name,k.initial,k.place,k.statusLabel],['Kantina','K','Toulouse','À contacter']);
 assert.equal(rows.find(r=>r.id==='crousti')!.place,null,'no city: shown as "Localisation à confirmer", never invented');
 const fit=Object.fromEntries(rows.map(r=>[r.id,[r.fit.kind,r.fit.label,r.fit.hint]]));
 assert.deepEqual(fit,{
  kantina:['estimated','Estimé','1 source à vérifier · déclaré par vous'],
  mojo:['estimated','Estimé','déclaré par vous'],
  crousti:['document','À documenter','Aucune information documentée'],
  pausa:['verified','Vérifié',null],
  brasserie:['estimated','Estimé','1 source à vérifier'],
 });
 for(const r of rows)assert.doesNotMatch(JSON.stringify(r),/\/100|\bscore\b/i,'no /100 in the list');
});
test('list — search and status filter: the legacy filter, untouched (the component only renders `visible`)',()=>{
 assert.deepEqual(legacyVisible(ALL,'PAU','Tous').map(p=>p.id),['pausa']);
 assert.deepEqual(legacyVisible(ALL,'','Contacté').map(p=>p.id),['crousti']);
 assert.deepEqual(legacyVisible(ALL,'zzz','Tous'),[]);
 const page=read('../app/page.tsx');
 assert.match(page,/const visible=prospects\.filter\(p=>p\.project_id===projectId&&p\.name\.toLowerCase\(\)\.includes\(query\.toLowerCase\(\)\)&&\(filter==='Tous'\|\|p\.status===filter\)\);/);
 assert.match(page,/<v2\.ProspectsV2 locale=\{locale\} busy=\{busy\} visible=\{visible\} total=\{all\.length\}/);
 assert.match(page,/query=\{query\} onQuery=\{setQuery\} filter=\{filter\} onFilter=\{setFilter\}/);
 const ui=read('../src/ui/v2/prospects/ProspectsV2.tsx');
 assert.match(ui,/<option value="Tous">\{t\.all\}<\/option>\{p\.statuses\.map\(s=><option key=\{s\} value=\{s\}>\{statusLabel\(s,p\.locale\)\}<\/option>\)\}/,'same values as the legacy select');
 assert.match(ui,/onClick=\{\(\)=>\{p\.onQuery\(''\);p\.onFilter\('Tous'\)\}\}/,'no match: one action clears both');
});
test('FIT badge — fitDisplay wording; a declaration makes it "Estimé", never "Vérifié"',()=>{
 const e=(id:string)=>estimateFit(BENCH_CRITERIA,by(id).evidence,NOW);
 assert.equal(fitDisplay(e('mojo')).kind,'none','the legacy badge rule does not count declarations');
 assert.equal(fitBadge(fitDisplay(e('mojo')),e('mojo'),'fr').kind,'estimated');
 assert.equal(fitBadge(fitDisplay(e('pausa')),e('pausa'),'en').label,'Verified');
 assert.equal(fitBadge(fitDisplay(e('crousti')),e('crousti'),'en').label,'To document');
});
test('record — USER_DECLARED is "Déclaré par vous" (its own basis), VERIFIED is a proof, NOT_VERIFIED / INFERRED are to check',()=>{
 const v=record('kantina');
 assert.deepEqual(v.map(c=>[c.key,c.state,c.stateLabel]),[
  ['target_fit','verified','Vérifié'],['local_decision','declared','Déclaré par vous'],['need_fit','to_verify','À vérifier'],['contactability','unknown','Non documenté']]);
 const declared=v[1]!.items[0]!;
 assert.deepEqual([declared.basis,declared.text,declared.note,declared.href,declared.verifiable],['declared','Critère rempli selon vous','Le gérant décide seul, vu au salon.',null,false],
  'a declaration: the person’s words, no source link, nothing to "verify"');
 assert.match(declared.statusLabel,/Déclaré par vous/);assert.doesNotMatch(declared.statusLabel,/^Vérifi/);
 const verified=v[0]!.items[0]!;
 assert.deepEqual([verified.basis,verified.href,verified.verifiable],['verified','https://presse.example/kantina',false]);
 const toCheck=v[2]!.items[0]!;
 assert.deepEqual([toCheck.basis,toCheck.verifiable,toCheck.statusLabel],['to_verify',true,'À confirmer']);
 const b=record('brasserie');assert.deepEqual([b[2]!.state,b[2]!.items[0]!.statusLabel],['to_verify','Supposée']);
 const m=record('mojo');assert.deepEqual(m.slice(0,2).map(c=>c.state),['declared','declared_false']);
 assert.equal(criterionStateLabel('declared_false','fr'),'Déclaré non rempli par vous');
});
test('record — evidence the observations block already shows is not listed twice (legacy rule)',()=>{
 assert.deepEqual(record('kantina',{criteria:{},linkedEvidenceIds:[],contextEvidenceIds:[]}).flatMap(c=>c.items),[],'not loaded yet: nothing listed');
 const linked=record('kantina',{...READY('kantina'),linkedEvidenceIds:['k-n']});
 assert.deepEqual(linked.flatMap(c=>c.items.map(i=>i.id)),['k-v','k-d']);
 const pending=record('kantina',{...READY('kantina'),criteria:{contactability:{anchorId:'criterion-review-contactability',pending:2,total:2,tone:'pending' as never,statusLabel:'',excerpts:[]}}});
 assert.deepEqual([pending[3]!.state,pending[3]!.reviewAnchor],['to_verify','criterion-review-contactability']);
});
test('record — situation in one sentence; scores only in the advanced details',()=>{
 assert.equal(situationOf(record('kantina'),'fr'),'1 critère sur 4 vérifié · 1 déclaré par vous · 1 à vérifier · 1 à documenter.');
 assert.equal(situationOf(record('pausa'),'en'),'2 of 4 criteria verified · 2 to document.');
 const p=by('pausa');const s=scoreProspect(BENCH_CRITERIA,p.evidence,NOW);
 assert.deepEqual(advancedOf(s,fitDisplay(estimateFit(BENCH_CRITERIA,p.evidence,NOW)),'fr').map(f=>f.value),['50/100','—','0','50%','50/100']);
 assert.deepEqual(advancedOf(s,fitDisplay(estimateFit(BENCH_CRITERIA,p.evidence,NOW)),'fr',{score:20,estimated:{score:45}}).slice(0,2).map(f=>f.value),['20/100','45/100'],'INTENT in the details');
 assert.match(read('../src/ui/v2/prospects/prospects.css'),/\.pos-ui \.pos-island \.intent-pill\{display:none\}/,'no INTENT pill in the context section');
 assert.match(read('../app/page.tsx'),/summary:reviewSummary,intent:detailIntent,/);
 const ui=read('../src/ui/v2/prospects/ProspectsV2.tsx');
 const hero=ui.slice(ui.indexOf('<header className="pos-prec__hero">'),ui.indexOf('</header>',ui.indexOf('<header className="pos-prec__hero">')));
 assert.doesNotMatch(hero,/score|\/100|coverage|fit\.main/i,'no score in the hero');
 assert.ok(ui.indexOf('advancedOf(')>ui.indexOf('data-testid="record-advanced"'),'the numbers live in "Détails avancés"');
});
// Owner decision (22 Dec. 2026): the order of a call. Why now, how to reach the person, the message, what came out of it, then
// why the company matches with its evidence, then the context, the history and the figures on demand.
test('record — hierarchy: company, why now, contact, message, after the call, match and evidence, details on demand',()=>{
 const ui=read('../src/ui/v2/prospects/ProspectsV2.tsx');
 const at=(n:string)=>{const i=ui.indexOf(n,ui.indexOf('function Record('));assert.ok(i>0,n);return i};
 const order=[at('className="pos-prec__hero"'),at('{r.whyCall}'),at('{!opposed&&!unidentified&&r.contact}'),at('<Outreach '),at('id="pos-prec-decision"'),at('id="pos-prec-situation"'),at('id="pos-prec-evidence"'),at('id="pos-prec-context"'),at('data-testid="record-history"'),at('data-testid="record-advanced"')];
 assert.deepEqual(order,[...order].sort((a,b)=>a-b));
});
test('colours — declared never borrows the verified green; the commercial status is neutral',()=>{
 const css=read('../src/ui/v2/prospects/prospects.css');
 assert.match(css,/\.pos-pev--declared\{border-left-color:var\(--pos-status-declared-dot\)/);
 assert.match(css,/\.pos-pcrit__icon--declared\{color:var\(--pos-status-declared-fg\)\}/);
 for(const [,sel,body] of css.matchAll(/([^{}]+)\{([^{}]*)\}/g))if(/declared/.test(sel!))assert.doesNotMatch(body!,/verified/,`no verified colour on ${sel!.trim()}`);
 assert.match(css,/\.pos-pstatus\{[^}]*background:var\(--pos-surface-muted\)/);
 // 22 Dec. 2026: one place, the number to call (a link drawn as the action button takes the text made for it).
 assert.deepEqual([...css.matchAll(/([^{}\n]+)\{[^{}]*action-contact[^{}]*\}/g)].map(m=>m[1]!.trim()),['.pos-ui .pos-prec a.pos-btn--contact'],'the action colour marks the call only');
 assert.equal((read('../src/ui/v2/prospects/ProspectsV2.tsx').match(/variant="contact"/g)??[]).length,0);assert.equal((read('../src/ui/v2/prospects/PhoneBlock.tsx').match(/variant="contact"/g)??[]).length,1);
 const ui=read('../src/ui/v2/prospects/ProspectsV2.tsx');
 assert.match(ui,/const BASIS_STATUS=\{verified:'verified',declared:'declared',to_verify:'verify'\} as const;/);
});
test('actions — the record calls the legacy handlers and dialogs; nothing is sent from here',()=>{
 const page=read('../app/page.tsx');
 const v2=page.slice(page.indexOf(' if(v2){'),page.indexOf(' return <div className="shell">'));
 assert.match(v2,/onStatus:status,onAddEvidence:\(\)=>setModal\('evidence'\),onAnalyze:\(\)=>setModal\('analyze'\),onAddChannel:\(\)=>setModal\('channel'\),onVerify:verifyEvidence,onReview:reviewCriterion,/);
 assert.match(v2,/onChange:setDraft,onGenerate:generate,onSave:saveDraft,onApprove:approveDraft,onCopy:copyApproved\}/);
 assert.match(v2,/onAdd=\{\(\)=>\{setQuickResume\(null\);setModal\(project\?'prospect':mode==='live'\?'quickstart':'project'\)\}\} onExport=\{download\}/);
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
 assert.match(page,/onOpen=\{id=>\{revision\.current\+\+;setSelected\(id\);setFromDiscovery\(false\);setFromList\(true\);setV2Record\(id\)\}\}/,'the legacy row click, plus "open"');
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
 assert.match(css,/@media \(prefers-reduced-motion:reduce\)\{\n \.pos-ui \.pos-prow,\.pos-ui \.pos-pdetails>summary \.pos-icon\{transition:none\}/);
 assert.match(css,/@media \(forced-colors:active\)/);
 for(const rule of css.match(/^\.pos-ui[^{]*\{/gm)??[])assert.ok(rule.startsWith('.pos-ui '),rule);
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
test('mobile polish — export quieter than add, unknown place quieter, compact cards (320–390 px)',()=>{
 const ui=read('../src/ui/v2/prospects/ProspectsV2.tsx'),css=read('../src/ui/v2/prospects/prospects.css');
 assert.match(ui,/<Button variant="secondary" size="sm" className="pos-plist__export" onClick=\{p\.onExport\}>/);
 assert.match(ui,/<Button variant="primary" size="sm" iconStart="plus" disabled=\{p\.busy\} onClick=\{p\.onAdd\}>/,'add stays the primary action');
 assert.match(css,/@media \(max-width:640px\)\{[^]*\.pos-ui \.pos-btn\.pos-plist__export\{order:1;background:transparent;border-color:transparent;/);
 assert.match(ui,/className=\{`pos-prow__meta\$\{row\.place\?'':' pos-prow__meta--unknown'\}`\}/);
 assert.match(css,/\.pos-ui \.pos-prow__meta--unknown\{color:var\(--pos-text-3\);font-size:var\(--pos-text-xs\)\}/);
 // Owner decision (22 Dec. 2026): one sentence and one action per row; nothing is cut any more (« Aucune inf… »).
 assert.match(ui,/aria-label=\{t\.open\(row\.name\)\} aria-describedby=\{next\}/);assert.match(ui,/id=\{next\}/);
 assert.doesNotMatch(css.slice(css.indexOf('.pos-prow__next{'),css.indexOf('.pos-prow__action{')),/ellipsis|nowrap|line-clamp/,'the sentence is never cut');
});
test('list — one sentence and one action, true to what is known (owner decision, 22 Dec. 2026)',()=>{
 const rows=prospectRows(ALL,BENCH_CRITERIA,'fr',NOW);const next=Object.fromEntries(rows.map(r=>[r.id,[r.next.kind,r.next.text,r.next.action]]));
 assert.deepEqual(next.kantina,['call','Semble correspondre à votre cible.','Préparer l’appel'],'an estimate only seems to match');
 assert.deepEqual(next.pausa!.slice(0,2),['done','Intéressée : rendez-vous à proposer.'],'what the person did comes before the match');
 assert.deepEqual(next.brasserie,['identify','À confirmer au registre avant d’appeler.','Confirmer l’entreprise'],'no SIREN: no call');
 const one=(over:Partial<Prospect>)=>prospectRows([{...by('mojo'),status:'À analyser',...over} as Prospect],BENCH_CRITERIA,'fr',NOW)[0]!.next;
 const title=one({name:'Commande en ligne : solution click & collect | Resto Fictif',siren:null} as Partial<Prospect>);
 assert.deepEqual([title.kind,title.text],['identify','Titre d’une page web : l’entreprise reste à confirmer.'],'a page title is said as such, the stored name is not rewritten');
 assert.doesNotMatch(JSON.stringify(rows.map(r=>r.next)),/À analyser|À documenter|Aucune information|FIT|\/\s*100|score/i);
 const en=prospectRows(ALL,BENCH_CRITERIA,'en',NOW).map(r=>r.next.text).join(' ');assert.doesNotMatch(en,/[éèà]/);
});
test('list — « Correspond » needs verified facts: full, so far, partial, off, unknown',()=>{
 const m=(states:string[],kind:'verified'|'estimated',estimated=0)=>matchOf({kind} as never,{verified:{breakdown:states.map(state=>({state}))},estimated:{score:estimated}} as never,'fr');
 assert.equal(m(['TRUE','TRUE'],'verified').text,'Correspond à votre cible.');
 assert.equal(m(['TRUE','UNKNOWN'],'verified').text,'Correspond à votre cible sur ce qui est vérifié.');
 assert.equal(m(['TRUE','FALSE'],'verified').kind,'partial');assert.equal(m(['TRUE','CONFLICT'],'verified').kind,'partial');
 assert.equal(m(['FALSE','UNKNOWN'],'verified').kind,'off');assert.equal(m(['UNKNOWN'],'verified').kind,'unknown');
 assert.equal(m(['TRUE','UNKNOWN'],'estimated',40).kind,'seems');assert.equal(m(['UNKNOWN'],'estimated',0).kind,'unknown');
});
test('« Ce qui produit des réponses » — shown once there are enough contacts to say something (owner decision, 22 Dec. 2026)',()=>{
 const n=(k:number,status:string)=>Array.from({length:k},()=>({status}) as Prospect);
 assert.equal(enoughContacts(n(MIN_SAMPLE-1,'Contacté')),false);assert.equal(enoughContacts(n(MIN_SAMPLE,'Contacté')),true);
 assert.equal(enoughContacts(n(40,'À analyser')),false,'a prospect not contacted says nothing about answers');
 const page=read('../app/page.tsx'),v2=page.slice(page.indexOf(' if(v2){'));
 assert.match(v2,/\{v2\.enoughContacts\(all\)&&<FeedbackPanel /);
});
test('record without a SIREN — the register’s companies are offered at the top, with the control the app already has',()=>{
 const ui=read('../src/ui/v2/prospects/ProspectsV2.tsx'),page=read('../app/page.tsx');
 assert.match(ui,/\{unidentified&&r\.identify&&<Section id="pos-prec-identify" title=\{t\.identify\}>/);
 assert.match(page,/identify:mode==='live'&&!\(current as \{siren\?:string\|null\}\)\.siren\?<div className="pos-pidentify"><v2\.PublicRecordsControl /);
});
test('evidence excerpt — the quoted source takes its background AND its text from the theme (readable in dark mode)',()=>{
 const css=read('../src/ui/v2/prospects/prospects.css');
 assert.match(css,/\.pos-ui \.pos-island \.observations blockquote\{background:var\(--pos-surface-card\);border-left-color:var\(--pos-border-strong\);color:var\(--pos-text-1\)\}/);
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

// The evidence is folded since 22 Dec. 2026: its heading must say when something waits for a person.
test('the folded evidence says how many proposals wait for a check, for this prospect only',()=>{
 const line=(pending:number)=>({anchorId:'a',pending,total:3,tone:'neutral' as any,statusLabel:'',excerpts:[]});
 const summary={criteria:{a:line(2),b:line(1),c:line(0)},linkedEvidenceIds:[],contextEvidenceIds:[],ready:true,prospectId:'p1'};
 assert.equal(pendingChecks(summary,'p1'),3);
 assert.equal(pendingChecks(summary,'p2'),0);
 assert.equal(pendingChecks({...summary,ready:false},'p1'),0);
 assert.match(read('../src/ui/v2/prospects/ProspectsV2.tsx'),/\{t\.evidence\}\{pending>0&&<b data-testid="record-evidence-pending">\{t\.toCheck\(pending\)\}<\/b>\}/);
});

// Owner request (25 Dec. 2026): « deux étiquettes ne se chevauchent jamais, elles passent à la ligne ». Measured in a browser
// at 320, 375 and 430 px with the longest texts; what made them overlap (a line that could not wrap) must not come back.
test('labels: they wrap onto the next line, never over one another, whatever the width',()=>{
 const css=read('../src/ui/v2/prospects/prospects.css').replace(/\/\*[^]*?\*\//g,'');
 assert.match(css,/\.pos-ui \.pos-prec__tags\{[^}]*display:flex;flex-wrap:wrap;gap:/);
 const rules=[...css.matchAll(/([^{}]+)\{([^{}]*)\}/g)].filter(r=>/pos-(pstatus|prec__tags|prow__(main|name|meta|next|facts)|fit)\b/.test(r[1]!));
 assert.ok(rules.length>=6);
 for(const [,selector,body] of rules)assert.doesNotMatch(body!,/nowrap|text-overflow|flex:none|position:absolute|margin[^:]*:-|;height:/,selector!.trim());
 const ui=read('../src/ui/v2/prospects/ProspectsV2.tsx');const row=ui.slice(ui.indexOf('className="pos-prow"'),ui.indexOf('pos-prow__chevron'));
 assert.doesNotMatch(row,/pos-pstatus/,'a row says one sentence: no label to line up');
});
