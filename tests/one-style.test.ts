// Owner request (27 Dec. 2026): « Le style de l'accueil devient le seul style de ProspectOS. » What is refused, in the code:
// decorative gradients, soft shadows, glass, corners above 4 px, pills, an initial in a square, small titles in spaced capitals,
// decorative icons, emoji, long dashes, and any colour or typeface written outside src/ui/v2/home/palette.ts.
// COVERED grows with each PR of the plan: 1. Aujourd'hui and the record; 2. Prospects, Recherche, Activité; 3. sign-up,
// sign-in, « Votre cible », the end of the trial; 4. public pages (here); 5. e-mails and demo link. A file leaves the list only with the owner's word.
import './helpers/tsx.ts';
import test from 'node:test';
import assert from 'node:assert/strict';
import {readFileSync} from 'node:fs';
import {createElement} from 'react';
import {renderToStaticMarkup} from 'react-dom/server';
import {appPaletteCss} from '../src/ui/v2/shell/palette.ts';
import {dialogCss} from '../src/ui/v2/shell/dialogs.ts';
import {PAPER,NIGHT,HOT,STATE,FONT_TEXT,FONT_TITLE} from '../src/ui/v2/home/palette.ts';
import {EVENT_LABEL} from '../src/onboarding/target-table.ts';
import {eventSince,movePlaces,reasonOf,saidEvent} from '../src/ui/v2/fresh.ts';

const read=(p:string)=>readFileSync(new URL(`../src/ui/v2/${p}`,import.meta.url),'utf8');
const between=(s:string,a:string,b:string)=>{const i=s.indexOf(a),j=s.indexOf(b,i);assert.ok(i>=0&&j>i,`${a} … ${b}`);return s.slice(i,j)};
const record=()=>between(read('prospects/ProspectsV2.tsx'),'const BASIS_STATUS=','export function ProspectsV2(');
const COVERED:Record<string,()=>string>={
 ...Object.fromEntries(['shell/shell.css','shell/palette.ts','shell/dialogs.ts','shell/AppShell.tsx','shell/NotificationBell.tsx','shell/Popover.tsx','shell/ProjectSwitcher.tsx','shell/UserMenu.tsx','ThemeSwitcher.tsx','fresh.ts',
  'today/today.css','today/TodayV2.tsx','today/TrialBanner.tsx','today/RecapOffer.tsx','today/MorningDigestToggle.tsx','today/NoticesBlock.tsx','today/TendersBlock.tsx',
  'prospects/prospects.css','prospects/record.css','prospects/WhyCallBlock.tsx','prospects/PhoneBlock.tsx','prospects/ContactSheet.tsx','prospects/NoticeConfirm.tsx','prospects/IdentifiedNote.tsx',
  'search/search.css','search/SearchV2.tsx','search/SearchNative.tsx','search/SaleOptions.tsx','search/model.ts','activity/activity.css','activity/ActivityV2.tsx',
  'onboarding/setup.css','onboarding/WatchSetup.tsx','onboarding/HomeTradeStart.tsx','onboarding/TargetScreen.tsx','onboarding/AdvancedTarget.tsx','shell/TrialEnded.tsx',
  '../../components/IcpImport.tsx','../../components/QuickStart.tsx','../../icp-import/messages.ts','../../partners/SignupCode.tsx'].map(f=>[f,()=>read(f)])),
 // The public pages. Their validated texts (src/domain, PricingPage, the legal pages) are frozen elsewhere: only the style is judged here.
 ...Object.fromEntries(['public/styles.ts','public/request-form.ts','public/text.ts','../../components/CreationsMap.tsx',
  '../../components/WatchRequestForm.tsx','../../components/ProspectRequestForm.tsx','../../components/InstallHelpCaptures.tsx','../../../app/alerte-bodacc/page.tsx','../../../app/veille-entreprises/page.tsx'].map(f=>[f,()=>read(f)])),
 // The header and the footer of the site keep the official logo, as on the homepage: the logo, not a company's initial.
 'public/PublicSite.tsx':()=>read('public/PublicSite.tsx').replaceAll('<Mark/>',''),
 // The name of the official source for search engines keeps its own form: never shown on the page.
 '../../components/CompanyCreations.tsx':()=>read('../../components/CompanyCreations.tsx').replace("name:'BODACC — annonces commerciales'",''),
 'the articles (SeoPageV2)':()=>read('../../components/PublicSeoPage.tsx').split('// WEB-2 (docs/UI_V2.md)')[1]!,
 'the legal pages (LegalPageV2)':()=>read('../../components/LegalPage.tsx').split('// WEB-2 (docs/UI_V2.md)')[1]!,
 'home/home.css (sign-up and sign-in)':()=>between(read('home/home.css'),'.pos-ui .pos-home__auth{','/* ── Larger screens'),
 'i18n (the words of sign-up and sign-in)':()=>['fr','en'].flatMap(l=>read(`../../i18n/${l}.ts`).split('\n').filter(x=>/^ '(?:auth\.|landing\.(?:trial|login|legal|email|password|createAccount)|pricing\.(?:trialLimits|afterTrial|terms|seePricing))/.test(x))).join('\n'),
 'prospects/ProspectsV2.tsx (the record)':record,
 'prospects/ProspectsV2.tsx (the list)':()=>read('prospects/ProspectsV2.tsx').replace(record(),''),
 'prospects/model.ts':()=>read('prospects/model.ts'),
 // The sentences these screens show, wherever they are written.
 'today/model.ts (the words)':()=>between(read('today/model.ts'),'export const PANEL_TEXT=','\n} as const;'),
};
// Comments may name what is refused; the code may not use it.
const code=(s:string)=>s.replace(/\/\*[^]*?\*\//g,'').replace(/(^|[\s;{}])\/\/ .*$/gm,'$1');

// Each rule returns what it refuses in a piece of code. The system's own colour words (forced colours) are not a colour of ours.
const RULES:Record<string,(c:string)=>string[]>={
 'decorative gradient':c=>c.match(/(?:linear|radial|conic)-gradient\(/g)??[],
 'soft shadow':c=>[...c.matchAll(/(?:box-shadow|boxShadow|text-shadow|textShadow)['"]?\s*:\s*['"]?([^;}'",\n]+)/g)].map(m=>m[1]!.trim()).filter(v=>v!=='none').concat(c.match(/drop-shadow\(/g)??[]),
 'glass':c=>[...c.matchAll(/backdrop-?filter['"]?\s*:\s*['"]?([^;}'",\n]+)/gi)].map(m=>m[1]!.trim()).filter(v=>v!=='none').concat(c.match(/\bblur\(|pos-glass(?![-\w])/g)??[]),
 'corner above 4 px':c=>[...c.matchAll(/border(?:-[a-z]+)*-radius\s*:\s*([^;}\n]+)|borderRadius\s*:\s*['"]?([^,}'"\n]+)/g)].map(m=>(m[1]??m[2])!.trim())
  .filter(v=>!v.split(/[\s/]+/).every(x=>/^(?:0|[0-4](?:\.\d+)?(?:px)?|var\(--pos-radius-(?:sm|md|lg|xl|sheet|shell)\)|inherit)$/.test(x))),
 'spaced capitals':c=>[...c.matchAll(/([^{}\n]*)\{[^{}]*text-transform\s*:\s*uppercase/g)].map(m=>m[1]!.trim()).filter(sel=>!sel.endsWith('::first-letter'))
  .concat([...c.matchAll(/letter-?spacing['"]?\s*:\s*['"]?([^;}'",\n]+)/gi)].map(m=>m[1]!.trim()).filter(v=>!/^(?:0|normal|var\(--pos-tracking-title\))$/.test(v))).concat(c.match(/textTransform/g)??[]),
 'colour written here':c=>(c.match(/#[0-9a-f]{8}\b|#[0-9a-f]{6}\b|#[0-9a-f]{3,4}\b(?!-)|\b(?:rgba?|hsla?|hwb|lab|lch|oklab|oklch|color|color-mix)\(/gi)??[])
  .concat([...c.matchAll(/(?:^|[{;"'\s])(?:color|background(?:-color)?|border(?:-[a-z]+)*|outline(?:-color)?|fill|stroke|text-decoration(?:-color)?)\s*:\s*['"]?([^;}'"\n]*)/gi)].map(m=>m[1]!)
   .filter(v=>/(?:^|\s)(?!(?:none|solid|dashed|dotted|inherit|currentcolor|transparent|unset|initial|underline|auto|collapse|separate|center|top|bottom|left|right|cover|contain|fixed|scroll|repeat|no-repeat|canvas|canvastext|buttontext|linktext|graytext|highlight|highlighttext)(?:\s|$))[a-z]{3,}(?=\s|$)/i.test(v.replace(/(?:var|calc|min|max|clamp)\([^]*?\)(?=\s|$|,)/g,'')))),
 'typeface written here':c=>[...c.matchAll(/font-?family['"]?\s*:\s*['"`]?([^;}'"`\n]+)/gi)].map(m=>m[1]!.trim()).filter(v=>!/^(?:inherit|var\(--pos-font-(?:ui|display|mono)\)|\$\{FONT_(?:TEXT|TITLE)$|var\(--font-dm-sans,)/.test(v))
  .concat([...c.matchAll(/(?:^|[{;\s])font\s*:\s*([^;}\n]+)/g)].map(m=>m[1]!.trim()).filter(v=>!/^(?:inherit|unset)$|var\(--pos-font-(?:ui|display|mono)\)$/.test(v))),
 'emoji':c=>[...c.matchAll(/\p{Extended_Pictographic}/gu)].map(m=>m[0]).filter(x=>!'©®™'.includes(x)),
 'long dash':c=>c.match(/.{0,30}(?:[—–]|&[mn]dash;|&#(?:8211|8212|x201[34]);|\\u201[34]).{0,30}/gi)??[],
 'initial, logo tile or badge':c=>c.match(/<Mark\b|<StatusBadge\b|\binitials?\b|__initial|__avatar|\[0\]\??\?*[^;\n]{0,12}\.toUpperCase\(\)\}/g)??[],
 // An icon stays where it is the control or tells what the tap does: close, open, back, leave the application, the account, the project in use.
 'decorative icon':c=>[...c.matchAll(/(?:<Icon\b[^>]*?\bname=|iconStart=|iconEnd=|\bicon=)(?:"([a-z-]+)"|\{([^}]*)\})/g)].map(m=>m[1]??m[2]!)
  .filter(n=>!['close','chevron-down','chevron-left','chevron-right','external','check'].includes(n)).filter(n=>n!=='declared'||(c.match(/name="declared"/g)??[]).length>1||!/pos-iconbtn[^]{0,400}name="declared"/.test(c)),
};
const refused=(c:string)=>Object.entries(RULES).flatMap(([rule,find])=>find(code(c)).map(x=>`${rule}: ${x}`));

test('the rules catch each forbidden thing, and nothing of what is allowed',()=>{
 const bad:Record<string,string>={'decorative gradient':'.a{background:linear-gradient(red,blue)}','soft shadow':'.a{box-shadow:0 8px 24px var(--x)}','glass':'.a{backdrop-filter:blur(8px)}','corner above 4 px':'.a{border-radius:12px}',
  'spaced capitals':'.a{letter-spacing:.08em;text-transform:uppercase}','colour written here':".a{color:#4338ca}",'typeface written here':".a{font-family:'DM Sans',sans-serif}",'emoji':"const t='Bravo 🎉'",
  'long dash':"const t='Une phrase — une autre'",'initial, logo tile or badge':'<Mark size={26}/>','decorative icon':'<Button iconStart="ai">Préparer</Button>'};
 assert.deepEqual(Object.keys(bad).sort(),Object.keys(RULES).sort(),'one example per rule');
 for(const [rule,c] of Object.entries(bad))assert.ok(refused(c).some(r=>r.startsWith(`${rule}: `)),rule);
 for(const c of ['.a{border-radius:999px}','.a{border-radius:50%}','.a{border-radius:var(--pos-radius-pill)}','<p style={{borderRadius:20}}>x</p>','<p style={{boxShadow:"0 1px 2px var(--x)"}}>x</p>',
  '<header className="pos-topbar pos-glass">','{(name.trim()[0]??"?").toUpperCase()}','<Icon name="signal" size={16}/>','<Item icon="sun"/>','.a{color:rgb(1,2,3)}','.a{color:white}','.a{border:1px solid pink}','.a{color:hwb(1 2% 3%)}','.a{background:lab(1 2 3)}','.a{font:16px Inter}','<p>Une phrase &mdash; une autre</p>',"const t='a \\u2014 b'"])assert.ok(refused(c).length>0,c);
 assert.deepEqual(refused('/* a gradient — 🎉 #fff */ .a{border-radius:4px;box-shadow:none;letter-spacing:0;color:var(--pos-text-1);border:1px solid var(--pos-hairline);border-bottom:2px solid currentColor;background:none;font:inherit}\n.b::first-letter{text-transform:uppercase}\n// long — dash'),[]);
});
test('no forbidden thing in the screens already moved to the one style',()=>{
 for(const [file,source] of Object.entries(COVERED))assert.deepEqual(refused(source()),[],file);
});
test('one source — the application takes its colours, typefaces and corners from the homepage’s palette',()=>{
 const css=appPaletteCss();
 const known=new Set([...Object.values(PAPER),...Object.values(NIGHT),...Object.values(HOT),...Object.values(STATE.light),...Object.values(STATE.dark)].map(x=>x.toUpperCase()));
 for(const [hex] of css.matchAll(/#[0-9a-f]{6}/gi))assert.ok(known.has(hex.toUpperCase()),hex);
 for(const m of css.matchAll(/--pos-radius-[a-z]+:([^;]+);/g))assert.ok(parseFloat(m[1]!)<=4,m[0]);
 for(const m of css.matchAll(/--pos-font-[a-z]+:([^;]+);/g))assert.ok([FONT_TEXT,FONT_TITLE].includes(m[1]!),m[0]);
 for(const n of ['halo','shadow-card','shadow-float','shadow-accent','shadow-sheet','signal-glow','mark-shadow','glass-highlight'])assert.match(css,new RegExp(`--pos-${n}:none;`));
 for(const n of ['blur-glass','blur-glass-compact'])assert.match(css,new RegExp(`--pos-${n}:0px;`));
});
test('pink — what has just changed only: the « mark », once on the first company, once on the record',async()=>{
 for(const [file,source] of Object.entries(COVERED))if(!file.startsWith('shell/')&&!file.endsWith('CompanyCreations.tsx'))assert.doesNotMatch(code(source()),/--pos-(?:on-)?hot|action-contact|signal-dot/,file);
 // The pages of a department: the companies created in the last 30 days, once (tests/company-creations.test.ts).
 assert.equal(code(read('shell/shell.css')).match(/--pos-hot\b/g)!.length,1,'the « mark » rule');
 assert.equal(code(read('today/TodayV2.tsx')).match(/<mark>/g)!.length,1);assert.match(read('today/TodayV2.tsx'),/\{first\?<mark>\{c\.fresh\.event\}<\/mark>:c\.fresh\.event\}/);
 assert.doesNotMatch(record(),/<mark/);
 const {WhyCallView}=await import('../src/ui/v2/prospects/WhyCallBlock.tsx');
 const html=renderToStaticMarkup(createElement(WhyCallView,{w:{event:'Création',date:'20 décembre 2026',days:7,source_url:'https://www.bodacc.fr/x',why_now:null,activity:null,move:null,verified:null} as never,maps:'https://www.google.com/maps/search/?api=1&query=x'}));
 assert.equal(html.match(/<mark>/g)!.length,1);assert.ok(html.includes('<mark>Création annoncée il y a 7 jours</mark>'));assert.equal(html.match(/pos-btn--primary/g)!.length,1);
});
test('one main button — every covered file is known: the main buttons are where they are expected, and nowhere else',()=>{
 // Today: the first company (secondary while a panel is open), then one per panel (declare, complete, verify) and one when there is nobody to call (the site to paste, or the area to widen).
 const main:Record<string,number>={'today/TodayV2.tsx':6,'prospects/WhyCallBlock.tsx':1,'prospects/ProspectsV2.tsx (the record)':1,
  // Prospects: « Ajouter un prospect », or the one of an empty list (never both). Recherche: « Lancer la recherche », gone once the form is folded. Activité: none, its lines are equal.
  'prospects/ProspectsV2.tsx (the list)':3,'search/SearchNative.tsx':1,
  // The end of the trial: « Recevoir une démo et un devis ».
  'shell/TrialEnded.tsx':1};
 for(const [file,source] of Object.entries(COVERED))if(!file.startsWith('shell/')&&!file.endsWith('.css'))
  assert.equal((code(source()).match(/variant=(?:"(?:primary|contact)"|\{[^}]*(?:primary|contact)[^}]*\})|pos-btn--(?:primary|contact)/g)??[]).length,main[file]??0,file);
});
// « Votre cible »: one question at a time (the site, the free field, the confirmation), each with one button in ink; the lists
// of choices have none, nor a target already saved. « Réglages avancés » is on the same page as « C'est bon »: its forms keep
// outlined buttons (setup.css), except the bar that applies an imported document.
test('sign-up, « Votre cible », end of trial — one main button per step, choices are lines, nothing in a box',()=>{
 const w=code(read('onboarding/WatchSetup.tsx')),css=code(read('onboarding/setup.css'));
 const steps=w.slice(w.indexOf('return <section className="watch"')).split(/\n  \{/).slice(1);
 for(const s of steps)assert.ok((s.match(/className="primary"/g)??[]).length<=1,s.slice(0,80));
 assert.equal(w.match(/className="primary"/g)!.length,3);assert.match(w,/\{!saved&&<button className="primary"/,'nothing left to confirm once saved');
 assert.equal(code(read('onboarding/HomeTradeStart.tsx')).match(/className="primary"/g)!.length,1);
 assert.match(css,/\.pos-cible :is\(\.icp-import>\.card>\*:not\(\.icp-bar\),\.icp-import form,\.pos-adv\) button\.primary\{border-color:var\(--pos-border-strong\);background:var\(--pos-surface-card\);color:var\(--pos-text-1\)\}/);
 assert.match(css,/:is\(\.card,section,form\.card\)\{min-width:0;padding:0;border:0;border-radius:0;background:none\}/,'no card');
 assert.match(css,/\.watch \.choice button\{[^}]*border:0;border-top:1px solid var\(--pos-hairline\);border-radius:0;[^}]*background:none/);
 const auth=code(COVERED['home/home.css (sign-up and sign-in)']!());
 for(const c of ['.auth-switch{','.pricing-offer{','.plan-intent{','.pill{'])assert.match(auth.slice(auth.indexOf(c),auth.indexOf('}',auth.indexOf(c))),/border-radius:0;[^]*background:none|background:none/,c);
});
// Second review (27 Dec. 2026): two rules that a stronger one had silenced. Their strength is part of the promise.
test('« Votre cible » keeps room under the « C’est bon » bar; the end of the trial takes no room in the page',()=>{
 assert.ok(read('onboarding/TargetScreen.tsx').includes('@media (max-width:1023px){.pos-ui.pos-app .pos-legacy .pos-cible:has(.confirm-bar){padding-bottom:92px}}'));
 assert.ok(read('shell/TrialEnded.tsx').includes('.pos-ui.pos-app.pos-trialroot{display:contents}'));
});
test('« Votre cible » — the event first, in the owner’s words, then its figure',()=>{
 const w=read('onboarding/WatchSetup.tsx');
 assert.ok(w.includes("{TRANSFERT:'Transferts de siège',REPRISE:'Reprises',CREATION:'Créations'}"));
 assert.match(w,/<span>\{eventName\(e\)\} : <span className="count">\{n\}<\/span> \{n>1\?'entreprises':'entreprise'\} sur 30 jours<\/span>/);
});
test('Prospects, Recherche, Activité — lines, not cards: no box around a company, no label in a box, no coloured edge',()=>{
 for(const [f,line] of [['prospects/prospects.css','.pos-prow__line'],['search/search.css','.pos-sres'],['activity/activity.css','.pos-aitem']] as const){const c=code(read(f));
  assert.doesNotMatch(c,/\.pos-(?:stag|schip|pstatus|chip|status)\b|border-left:(?!2px solid var\(--pos-border-strong\))/,f);
  for(const m of c.matchAll(new RegExp(`\\${line}\\{([^}]*)\\}`,'g')))assert.doesNotMatch(m[1]!,/background:(?!none)|border:(?!0)|border-radius:(?!0)/,`${f}: ${m[0]}`)}
 for(const f of ['prospects/ProspectsV2.tsx','search/SearchNative.tsx','search/SearchV2.tsx','activity/ActivityV2.tsx'])assert.doesNotMatch(code(read(f)),/className="[^"]*\bpos-(?:card|stag|schip|pstatus)\b/,f);
});
// Owner request (27 Dec. 2026): « remplace tout nom qui peut être celui d'une vraie entreprise, le dépôt est public. »
test('the example screens — invented names only, each saying so',()=>{
 for(const f of ['prospects/fixture.ts','today/fixture.ts','search/fixture.ts','activity/ActivityBench.tsx']){const s=read(f);
  assert.doesNotMatch(s,/Kantina|Quick\b|Mojo|Crousti|La Pausa|Verger des Halles|Comptoir des Halles|Bistro Nîmois|ladepeche|infoccitanie|mcdonald|burger king/i,f);
  for(const [,name] of s.matchAll(/(?:prospect_name|\bname):\s*'([^']+)'/g))if(!/^Banc |^Offre d’emploi /.test(name!))assert.match(name!,/exemple|ficti(?:f|ve)|TEST/i,`${f}: ${name}`);
  for(const [u] of s.matchAll(/https?:\/\/[^'"`\s)$]+/g))if(u!=='https://')assert.match(new URL(u).hostname,/(?:^|\.)(?:example|example\.org|example\.com|exemple-fictif\.example|bodacc\.fr|bodacc-datadila\.opendatasoft\.com)$|\.example$/,`${f}: ${u}`)}
});
test('one main button — the record keeps its other actions secondary',()=>{
 const r=code(record());
 assert.deepEqual(r.match(/variant=(?:"primary"|\{[^}]*primary[^}]*\})/g),["variant={main?'primary':'secondary'}"],'« Préparer le message » is the main one only when the three lines are not there');
 for(const f of ['prospects/PhoneBlock.tsx','prospects/ContactSheet.tsx','prospects/NoticeConfirm.tsx','today/TrialBanner.tsx','today/RecapOffer.tsx','today/NoticesBlock.tsx','today/TendersBlock.tsx'])assert.doesNotMatch(code(read(f)),/variant="(?:primary|contact)"|pos-btn--primary/,f);
});
test('the date is the notice’s — Today and the record say « annoncé », never that the event happened that day (owner rule, 22 Dec. 2026)',()=>{
 for(const k of ['TRANSFERT','REPRISE','CREATION'] as const)assert.match(saidEvent(k)!,/ annoncée?$/);
});
test('words — the event and its date, in few words, for every event the client can receive; never a promise the notice does not make',()=>{
 for(const k of ['TRANSFERT','REPRISE','CREATION'] as const){const said=saidEvent(k);assert.ok(said,k);// Owner request (27 Dec. 2026): the age in the sentence, the exact date beside the official notice.
  assert.equal(eventSince(EVENT_LABEL[k],9),`${said} il y a 9 jours`);assert.equal(eventSince(EVENT_LABEL[k],1),`${said} il y a 1 jour`);assert.equal(eventSince(EVENT_LABEL[k],0),`${said} aujourd’hui`);assert.equal(eventSince(EVENT_LABEL[k],null),said)}
 assert.equal(saidEvent('REPRISE'),'Reprise annoncée','« de fonds » is clear only to an accountant (owner)');
 assert.equal(eventSince('Un autre événement',3),'Un autre événement, il y a 3 jours');assert.equal(eventSince('Un autre événement',null),'Un autre événement');
 assert.equal(movePlaces('A transféré son siège de Lyon 3e à Annecy (74) · il y a 12 jours'),'de Lyon 3e à Annecy (74)');assert.equal(movePlaces('A transféré son siège à Nanterre · il y a 2 jours'),'à Nanterre');
 assert.equal(movePlaces('A transféré son siège · il y a 12 jours'),null,'no known commune: the age is not said twice');assert.equal(movePlaces(null),null);assert.equal(movePlaces('Lyon'),null);
 assert.equal(reasonOf('Elle vient de reprendre un fonds de commerce : un repreneur revoit souvent les contrats en place.'),'Un repreneur revoit souvent les contrats en place.');
 assert.equal(reasonOf('Correspond à votre cible.'),'Correspond à votre cible.');assert.equal(reasonOf(null),null);
});

test('the windows of the application take the one style, under the v2 application only (owner, 27 Dec. 2026)',()=>{
 const css=dialogCss().split('\n');
 for(const l of css)assert.ok(l.startsWith('html:has(.pos-ui.pos-app) .modal-backdrop '),l.slice(0,80));
 assert.ok(appPaletteCss().includes(dialogCss()),'served with the palette of the application');
 // The parts of the legacy windows that had a card, a pill or a green of their own: each one is named.
 for(const c of ['.modal .eyebrow','.quick-progress li{','.quick-summary>div{','.quick-suggestion','.plan-card','.plan-badge','.plan-identity','.subscription-card','.subscription-unavailable','.status-pill','.team-link','.team-members li','.upgrade','.text-button','.note','.legal-nav a'])assert.ok(dialogCss().includes(c),c);
 assert.match(dialogCss(),/\.modal\{[^}]*color-scheme:light/);assert.doesNotMatch(dialogCss(),/dark/);
});
