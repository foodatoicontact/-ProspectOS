// « Votre cible » after the production test on the fire-safety demo, 77 (owner decisions, 7 Dec. 2026):
//  1. the old manual form is hidden under « Votre cible », reachable only through « Réglages avancés », with « Importance »;
//     the anti-jargon guard (ICP, NAF, poids) covers THE WHOLE PAGE, not only the new screen;
//  2. an event without a connected source is not shown at all; no « … » nor empty number on screen;
//  3. the total in large type, « X entreprises à contacter ce mois-ci », each company once;
//  4. the morning recap card only after « C'est bon », with the words of the automatic verification;
//  5. « Nom affiché » in the account settings, not on « Votre cible ».
import test from 'node:test';
import {strict as assert} from 'node:assert';
import {readFileSync} from 'node:fs';
import {createElement,Fragment} from 'react';
import {renderToStaticMarkup} from 'react-dom/server';
import {withoutLegacyForm} from '../src/ui/v2/onboarding/legacy-form.ts';
import {handleOnboarding,type OnboardingDeps} from '../src/onboarding/api.ts';
import {proposalSentence,defaultProposal} from '../src/onboarding/proposal.ts';
import {eventHasSource,eventShown,EVENT_SOURCE} from '../src/onboarding/event-sources.ts';
import {EVENT_KEYS,TABLE,tradeByKey} from '../src/onboarding/target-table.ts';
import {viewTitle,NAV_LABEL} from '../src/ui/v2/shell/nav.ts';
import {ICP_MESSAGES} from '../src/icp-import/messages.ts';

const read=(p:string)=>readFileSync(new URL(p,import.meta.url),'utf8');
const JARGON=/\b(ICP|NAF|APE)\b|\bpoids\b|pond[ée]ration|\bweights?\b/i;
// What a person can read: the string literals and the JSX text of a file — not its comments, imports, CSS, class names,
// test ids or keys (code identifiers, never shown).
function visibleText(src:string):string[]{
 const s=src.split('\n').filter(l=>!/^\s*(\/\/|import )/.test(l)).join('\n')
  .replace(/const CSS=`[^`]*`/g,'').replace(/\/\*[^]*?\*\//g,'')
  .replace(/\b(className|data-testid|key|href|precedence|id|htmlFor|aria-labelledby|aria-describedby|inputMode|type|autoComplete)=("[^"]*"|\{[^}]*\})/g,'');
 const out:string[]=[];
 for(const m of s.matchAll(/'((?:[^'\\\n]|\\.)*)'|"((?:[^"\\\n]|\\.)*)"|`((?:[^`\\]|\\.)*)`/g))out.push(m[1]??m[2]??m[3]??'');
 for(const m of s.matchAll(/(?<![=-])>([^<>{}]*[A-Za-zÀ-ÿ][^<>{}]*)</g))out.push(m[1]!);
 return out;
}
// Every file whose words appear on the v2 « Offre et cible » page (app/page.tsx, view 'icp').
const PAGE_FILES=['../src/ui/v2/onboarding/TargetScreen.tsx','../src/ui/v2/onboarding/WatchSetup.tsx','../src/ui/v2/onboarding/AdvancedTarget.tsx',
 '../src/ui/v2/today/MorningDigestToggle.tsx','../src/components/IcpImport.tsx','../src/icp-import/messages.ts','../src/onboarding/api.ts','../src/onboarding/target-table.ts'];

test('1. the whole page speaks plainly: never ICP, NAF, poids — in every file it shows, the sentences, the menu and the title',()=>{
 for(const f of PAGE_FILES)for(const t of visibleText(read(f)))assert.doesNotMatch(t,JARGON,`${f}: ${t}`);
 for(const loc of ['fr','en'] as const){
  for(const v of Object.values(ICP_MESSAGES[loc]))assert.doesNotMatch(v,JARGON,v);
  assert.doesNotMatch(viewTitle('icp',loc),JARGON);for(const v of Object.values(NAV_LABEL[loc]))assert.doesNotMatch(v,JARGON);
 }
 const zone={departments:['77'],radius_km:30,centre_label:'Annet-sur-Marne',communes:[],postal_codes:[]};
 for(const t of TABLE){const p=defaultProposal(t);assert.doesNotMatch(proposalSentence({trade:t,city:'Annet-sur-Marne',targets:p.targets,zone,events:p.events}),JARGON)}
 // The local dictionary of the advanced form (a .tsx, read as text: covered by visibleText above).
 assert.match(read('../src/ui/v2/onboarding/AdvancedTarget.tsx'),/importance:'Importance'/);
});
test('1. the old manual form is NOT RENDERED on « Votre cible » — not hidden by CSS: no flash, nothing for a screen reader',()=>{
 const page=read('../app/page.tsx');const v2=page.slice(page.indexOf(' if(v2){'));
 // The frozen part still builds it inside the shared workspace…
 assert.match(page.slice(0,page.indexOf(' if(v2){')),/\{view==='icp'&&<div className="icp-grid">/,'the element removed is the legacy form');
 // …and the v2 shell renders the workspace without it on this view.
 // Owner decision (23 Dec. 2026): a new account coming with the trade it chose on the home page first sees that trade; without
 // one, HomeTradeStart renders the same workspace, untouched. Owner request (28 Dec. 2026): it also brings back who left before the end.
 assert.match(v2,/\{view==='icp'\?<>\{v2\.withoutLegacyForm\(workspace,notice===tr\('project\.createdNotice'\)\)\}<\/>:showQuickStart\?<v2\.HomeTradeStart api=\{api\} busy=\{busy\} remembered=\{homeChoice\.current\} resume=\{!!resumeProject&&!homeStarted\.current\} onForget=\{\(\)=>keepHomeChoice\(NO_CHOICE\)\} onStart=\{[^]*?\}\}>\{workspace\}<\/v2\.HomeTradeStart>:workspace\}/);
 assert.doesNotMatch(read('../src/ui/v2/onboarding/TargetScreen.tsx'),/display:none|pos-cible-legacy/,'never a CSS mask');
 // Rendered for real: the form is absent from the markup, everything else of the workspace stays, in order.
 const form=createElement('div',{className:'icp-grid'},createElement('section',null,'Poids · Total 100/100 · Enregistrer l’offre et la cible'));
 const ws=createElement(Fragment,null,createElement('div',{className:'paywall-banner'},'bandeau'),false,createElement('div',{className:'notice'},'note'),form,null);
 const html=renderToStaticMarkup(createElement(Fragment,null,...withoutLegacyForm(ws)));
 // Owner decision (23 Dec. 2026): the banner « Projet créé avec une cible générique … scoring » is not shown there either; only
 // that notice (app/page.tsx compares it), never another one.
 assert.equal(renderToStaticMarkup(createElement(Fragment,null,...withoutLegacyForm(ws,true))),'<div class="paywall-banner">bandeau</div>');
 assert.equal(html,'<div class="paywall-banner">bandeau</div><div class="notice">note</div>');
 assert.match(renderToStaticMarkup(ws),/icp-grid/,'other views keep the workspace as it is');
});
test('1. the plain-words form: only through a discreet « Réglages avancés », for a live account',()=>{
 const screen=read('../src/ui/v2/onboarding/TargetScreen.tsx');
 assert.match(screen,/\{live&&<button type="button" className="pos-cible__more" aria-expanded=\{open\} onClick=\{\(\)=>setOpen\(o=>!o\)\}>\{open\?t\.hide:t\.advanced\}<\/button>\}/);
 assert.match(screen,/\{live&&open&&advanced\}/);
 assert.match(screen,/advanced:'Réglages avancés'/);
 const v2=read('../app/page.tsx').slice(read('../app/page.tsx').indexOf(' if(v2){'));
 assert.match(v2,/advanced=\{<>\{mode==='live'&&<v2\.IcpImport [^]*?<v2\.AdvancedTarget locale=\{locale\} offer=\{offer\} onOffer=\{setOffer\} criteria=\{weights\} [^]*?onSave=\{saveIcp\}\/><\/>\}/);
 assert.doesNotMatch(v2,/<v2\.(WatchSetup|MorningDigestToggle|DisplayNameField) /,'mounted by TargetScreen / the account dialog, never directly on the page');
});
test('demo: never a form — no « Importance », no « Poids », no legacy form, in the app demo nor on the shared link',()=>{
 const screen=read('../src/ui/v2/onboarding/TargetScreen.tsx');
 // Everything TargetScreen renders is behind `live` (the demo project has no saved target: nothing is shown).
 const body=screen.slice(screen.indexOf('return <div className="pos-cible">'));
 for(const m of body.matchAll(/\n  \{([^/][^\n]*)/g))assert.match(m[1]!,/^live&&/,m[1]);
 // The legacy form is removed on that view in the demo too (the same v2 line, whatever the mode).
 const v2=read('../app/page.tsx').slice(read('../app/page.tsx').indexOf(' if(v2){'));
 assert.doesNotMatch(v2,/mode==='demo'[^;]{0,80}icp-grid/);
 // The public demo page (/d/…): no form, no input, none of these words. Owner decision (2026-12-07, 077): it also shows
 // « Votre cible » read-only — counts only (tests/demo-target.test.ts).
 const shared=read('../src/demo-share/page.ts');
 assert.doesNotMatch(shared,/<form|<input|<textarea|Importance|\bpoids\b|icp-grid/i);
});

test('2. an event whose source is not connected yet is not shown, named nor counted',async()=>{
 assert.equal(eventHasSource('ETABLISSEMENT'),false,'SIRENE is not connected yet');
 for(const k of EVENT_KEYS)assert.ok(k in EVENT_SOURCE,`every event of the table has its source: ${k}`);
 for(const k of ['TRANSFERT','REPRISE','CEDANT','FUSION','CREATION'])assert.equal(eventHasSource(k),true,k);
 const w=read('../src/ui/v2/onboarding/WatchSetup.tsx');
 assert.match(w,/const ordered=pick\?pick\.events\.filter\(e=>events\.includes\(e\.key\)&&eventShown\(e\.key\)\):\[\];/); // Owner decision (22 Dec. 2026): eventShown also hides a merger
 assert.match(w,/pick\.events\.filter\(e=>eventShown\(e\.key\)\)\.map\(e=><label className="check"/);
 // Owner decision (22 Dec. 2026): a merger keeps its source (collected for the group rule) but is never shown.
 assert.equal(eventShown('FUSION'),false);assert.equal(eventShown('TRANSFERT'),true);assert.equal(eventShown('ETABLISSEMENT'),false);
 const t=tradeByKey('securite-incendie')!;const p=defaultProposal(t);
 const s=proposalSentence({trade:t,city:'Annet-sur-Marne',targets:p.targets,zone:{departments:['77'],radius_km:0,centre_label:null,communes:[],postal_codes:[]},events:p.events});
 assert.doesNotMatch(s,/établissement/,'the sentence does not name it either');
 // The server neither asks the database for it nor returns a line for it.
 const calls:any[]=[];const db={rpc:async(_f:string,a:any)=>{calls.push(a);return {data:{days:30,events:{TRANSFERT:{contactable:4,opposed_hidden:0}}},error:null}}};
 const one=await run({events:['TRANSFERT','ETABLISSEMENT']},db);
 assert.deepEqual(calls[0].p_events,['TRANSFERT']);assert.deepEqual(Object.keys(one.events),['TRANSFERT']);
 calls.length=0;const none=await run({events:['ETABLISSEMENT']},db);
 assert.equal(calls.length,0);assert.deepEqual(none,{days:30,events:{}});
});
test('2. no « … » nor empty number on screen',()=>{
 for(const f of ['../src/ui/v2/onboarding/TargetScreen.tsx','../src/ui/v2/onboarding/WatchSetup.tsx','../src/ui/v2/onboarding/AdvancedTarget.tsx','../src/ui/v2/today/MorningDigestToggle.tsx'])
  for(const t of visibleText(read(f)))assert.doesNotMatch(t,/…|\.\.\./,`${f}: ${t}`);
 const w=read('../src/ui/v2/onboarding/WatchSetup.tsx');
 // The list waits for the counts (a sentence meanwhile); an event the database did not return shows 0, never a blank.
 assert.match(w,/\{!counts&&<p className="note">\{previewFailed\?'Les chiffres de votre zone ne sont pas disponibles pour le moment\.':'Nous comptons les entreprises de votre zone\.'\}<\/p>\}/);
 // Owner decision (23 Dec. 2026): the split by event is folded under « Voir le détail ».
 assert.match(w,/\{counts&&<details data-testid="cible-detail"><summary>Voir le détail<\/summary><ul>\{ordered\.map\(e=>\{const c=counts\.events\[e\.key\];const n=c\?\.contactable\?\?0;/);
 assert.match(w,/<span className="count">\{n\}<\/span>/);
 // Owner decision (23 Dec. 2026): the lines « X autres écartées » are gone — one sentence at the bottom says it.
 assert.doesNotMatch(w.split('\n').filter(l=>!l.trim().startsWith('//')).join('\n'),/écartée/);
 // Owner correction (27 Dec. 2026): they accepted nothing, they did not object.
 assert.ok(w.includes('Nous vous proposons seulement des sociétés actives qui ne se sont pas opposées à la prospection. Jamais une entreprise individuelle.'));assert.doesNotMatch(w,/acceptent d’être contactées/);
});

const json=(v:unknown,status=200)=>new Response(JSON.stringify(v),{status,headers:{'content-type':'application/json'}});
const deps:OnboardingDeps={readPages:async()=>[],fetch:(async()=>json({results:[]})) as unknown as typeof fetch,communes:async()=>[]};
async function run(body:object,db:unknown){
 const id='00000000-0000-4000-8000-000000000001';const path=`projects/${id}/watch-preview`;
 const r=await handleOnboarding(new Request(`https://x/api/v1/${path}`,{method:'POST',body:JSON.stringify({trade_key:'securite-incendie',targets:['restaurants'],departments:['77'],communes:[],...body})}),
  path.split('/'),db as never,json,deps);
 assert.equal(r!.status,200);return await r!.json() as any;
}
test('3. the total: each company once, given by the database — never the sum of the per-event counts',async()=>{
 // A company that moved AND was taken over this month: 3 + 2 per event, 4 companies in all.
 const db={rpc:async()=>({data:{days:30,total:4,events:{TRANSFERT:{contactable:3,opposed_hidden:0},REPRISE:{contactable:2,opposed_hidden:0}}},error:null})};
 const r=await run({events:['TRANSFERT','REPRISE']},db);
 assert.equal(r.total,4);
 // A database without the total (before 077): no total at all, never 5.
 const old={rpc:async()=>({data:{days:30,events:{TRANSFERT:{contactable:3,opposed_hidden:0},REPRISE:{contactable:2,opposed_hidden:0}}},error:null})};
 assert.equal('total' in await run({events:['TRANSFERT','REPRISE']},old),false);
 const w=read('../src/ui/v2/onboarding/WatchSetup.tsx');
 assert.match(w,/const total=typeof counts\?\.total==='number'\?counts\.total:null;/);
 assert.match(w,/\{total!==null&&<p className="total" data-testid="cible-total"><b>\{total\}<\/b> \{total>1\?'entreprises':'entreprise'\} à contacter <span className="nb">ce mois-ci<\/span><\/p>\}/); // Owner decision (23 Dec. 2026): « 428 entreprises à contacter ce mois-ci »
 // Right after the identification sentence.
 assert.ok(w.indexOf('data-testid="cible-total"')>w.indexOf('{pick.sentence&&!editing&&'));
 assert.ok(w.indexOf('data-testid="cible-total"')<w.indexOf('{counts&&<details'));
});

test('4. the morning recap card: only after « C’est bon », in the words of the automatic verification',()=>{
 const screen=read('../src/ui/v2/onboarding/TargetScreen.tsx');
 assert.match(screen,/\{live&&phase==='saved'&&<MorningDigestToggle api=\{api\} locale=\{locale\}\/>\}/);
 const w=read('../src/ui/v2/onboarding/WatchSetup.tsx');
 assert.match(w,/useEffect\(\(\)=>\{onPhase\?\.\(saved\?'saved':pick\|\|answer\|\|fallback\?'active':'idle'\)\}/);
 assert.match(w,/setSaved\(true\);setEditing\(false\);onConfirmed\?\.\(\)\}\);/,'« C’est bon » saves, then « Votre cible est enregistrée » and Aujourd’hui (owner decision, 2026-12-07)');
 const toggle=read('../src/ui/v2/today/MorningDigestToggle.tsx');
 assert.match(toggle,/help:'Recevez chaque matin les nouvelles entreprises à contacter autour de vous\. Pas d’e-mail les jours sans nouveauté\.'/);
 assert.doesNotMatch(toggle,/à vérifier/);
});
test('5. « Nom affiché » is in the account settings, not on « Votre cible »',()=>{
 const page=read('../app/page.tsx');const v2=page.slice(page.indexOf(' if(v2){'));
 assert.match(v2,/:workspace\}<\/div>\{mode==='live'&&auth&&<v2\.AccountDisplayName open=\{modal==='account'\} [^]*?<\/Shell>\{overlays\}\{productTracker\}\{trialEnded\}<\/>\}/);
 assert.doesNotMatch(read('../src/ui/v2/onboarding/TargetScreen.tsx').split('\n').filter(l=>!/^\s*\/\//.test(l)).join('\n'),/DisplayName/);
 assert.match(read('../src/ui/v2/shell/AccountDisplayName.tsx'),/return createPortal\(<DisplayNameField initial=\{initial\} locale=\{locale\} save=\{save\}\/>,host\);/);
});

// Owner decisions (2026-12-07): « C'est bon » visible without scrolling on a phone (a bar fixed above the bottom navigation
// while the target is not confirmed); after the click, « Votre cible est enregistrée » and Aujourd'hui; product measurement.
test('the « C’est bon » bar: fixed above the bottom navigation on a phone, until the target is confirmed',()=>{
 const w=read('../src/ui/v2/onboarding/WatchSetup.tsx');
 assert.match(w,/<div className=\{saved\?'row':'row confirm-bar'\} data-testid="cible-confirm">\{!saved&&<button className="primary"/); // Owner request (27 Dec. 2026): a state is shown only if it changes what to do — no « Enregistré » button once saved
 assert.match(w,/@media \(max-width:1023px\)\{\n \.watch \.confirm-bar\{position:fixed;left:0;right:0;bottom:calc\(var\(--pos-bottomnav-h,64px\) \+ env\(safe-area-inset-bottom,0px\)\)/);
 assert.match(w,/\.watch:has\(\.confirm-bar\)\{padding-bottom:84px\}/,'nothing hidden under the bar');
});
test('after « C’est bon »: « Votre cible est enregistrée », then Aujourd’hui',()=>{
 assert.match(read('../src/ui/v2/onboarding/TargetScreen.tsx'),/saved:'Votre cible est enregistrée\.'/);
 const v2=read('../app/page.tsx').slice(read('../app/page.tsx').indexOf(' if(v2){'));
 // Owner request (28 Dec. 2026): the choices of the homepage are forgotten once a target is saved.
 assert.match(v2,/<v2\.TargetScreen [^>]*? onConfirmed=\{m=>\{void targetSaved\(project\.id\);setNotice\(m\);v2Navigate\('today'\)\}\}/);
});
test('measured, anonymous: « cible_proposee » once when figures show (not for a restored profile), « cible_confirmee » by the server after the save',async()=>{
 const w=read('../src/ui/v2/onboarding/WatchSetup.tsx');
 assert.match(w,/if\(!proposed\.current&&!restored\)\{proposed\.current=true;measure\('cible_proposee'\)\}/);
 assert.match(w,/body:JSON\.stringify\(\{kind,project_id:projectId\}\)/,'the kind and the project, nothing else');
 const seen:string[]=[];
 const db={from:(t:string)=>{const q:any={select:()=>q,eq:()=>q,maybeSingle:async()=>({data:t==='projects'?{id:'p',organization_id:'o'}:null,error:null}),
  upsert:async()=>({error:null}),insert:async()=>({error:null}),update:()=>({eq:async()=>({error:null})})};return q}};
 const id='00000000-0000-4000-8000-000000000001';const path=`projects/${id}/watch-profile`;
 const r=await handleOnboarding(new Request(`https://x/api/v1/${path}`,{method:'PUT',body:JSON.stringify({source:'SITE',client_siren:null,trade_key:'securite-incendie',targets:['restaurants'],
  departments:['77'],communes:[],postal_codes:[],events:['TRANSFERT'],radius_km:0,centre_label:null})}),path.split('/'),db as never,json,{...deps,event:async(k,p)=>{seen.push(`${k}:${p}`)}});
 assert.equal(r!.status,200);assert.deepEqual(seen,[`cible_confirmee:${id}`]);
 // A measurement that fails never breaks the save.
 const r2=await handleOnboarding(new Request(`https://x/api/v1/${path}`,{method:'PUT',body:JSON.stringify({source:'SITE',client_siren:null,trade_key:'securite-incendie',targets:['restaurants'],
  departments:['77'],communes:[],postal_codes:[],events:['TRANSFERT'],radius_km:0,centre_label:null})}),path.split('/'),db as never,json,{...deps,event:async()=>{throw Error('down')}});
 assert.equal(r2!.status,200);
});
