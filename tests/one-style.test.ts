// Owner request (27 Dec. 2026): « Le style de l'accueil devient le seul style de ProspectOS. » What is refused, in the code:
// decorative gradients, soft shadows, glass, corners above 4 px, pills, an initial in a square, small titles in spaced capitals,
// decorative icons, emoji, long dashes, and any colour or typeface written outside src/ui/v2/home/palette.ts.
// COVERED grows with each PR of the plan: 1. Aujourd'hui and the record (here); 2. Prospects, Recherche, Activité; 3. sign-up,
// sign-in, « Votre cible »; 4. public pages; 5. e-mails and demo link. A file leaves the list only with the owner's word.
import './helpers/tsx.ts';
import test from 'node:test';
import assert from 'node:assert/strict';
import {readFileSync} from 'node:fs';
import {createElement} from 'react';
import {renderToStaticMarkup} from 'react-dom/server';
import {appPaletteCss} from '../src/ui/v2/shell/palette.ts';
import {PAPER,NIGHT,HOT,STATE,FONT_TEXT,FONT_TITLE} from '../src/ui/v2/home/palette.ts';
import {EVENT_LABEL} from '../src/onboarding/target-table.ts';
import {eventOn,movePlaces,reasonOf,saidEvent} from '../src/ui/v2/fresh.ts';

const read=(p:string)=>readFileSync(new URL(`../src/ui/v2/${p}`,import.meta.url),'utf8');
const between=(s:string,a:string,b:string)=>{const i=s.indexOf(a),j=s.indexOf(b,i);assert.ok(i>=0&&j>i,`${a} … ${b}`);return s.slice(i,j)};
// The record lives in the same file as the list of prospects (PR 2): only its part is covered here.
const record=()=>between(read('prospects/ProspectsV2.tsx'),'const BASIS_STATUS=','export function ProspectsV2(');
const COVERED:Record<string,()=>string>={
 ...Object.fromEntries(['shell/shell.css','shell/palette.ts','shell/AppShell.tsx','shell/NotificationBell.tsx','shell/Popover.tsx','shell/ProjectSwitcher.tsx','shell/UserMenu.tsx','ThemeSwitcher.tsx','fresh.ts',
  'today/today.css','today/TodayV2.tsx','today/TrialBanner.tsx','today/RecapOffer.tsx','today/MorningDigestToggle.tsx','today/NoticesBlock.tsx','today/TendersBlock.tsx',
  'prospects/record.css','prospects/WhyCallBlock.tsx','prospects/PhoneBlock.tsx','prospects/ContactSheet.tsx','prospects/NoticeConfirm.tsx','prospects/IdentifiedNote.tsx'].map(f=>[f,()=>read(f)])),
 'prospects/ProspectsV2.tsx (the record)':record,
};
// Comments may name what is refused; the code may not use it.
const code=(s:string)=>s.replace(/\/\*[^]*?\*\//g,'').replace(/(^|[\s;{}])\/\/ .*$/gm,'$1');

// Each rule returns what it refuses in a piece of code.
const RULES:Record<string,(c:string)=>string[]>={
 'decorative gradient':c=>c.match(/(?:linear|radial|conic)-gradient\(/g)??[],
 'soft shadow':c=>[...c.matchAll(/(?:box-shadow|boxShadow|text-shadow|textShadow)['"]?\s*:\s*['"]?([^;}'",\n]+)/g)].map(m=>m[1]!.trim()).filter(v=>v!=='none').concat(c.match(/drop-shadow\(/g)??[]),
 'glass':c=>[...c.matchAll(/backdrop-?filter['"]?\s*:\s*['"]?([^;}'",\n]+)/gi)].map(m=>m[1]!.trim()).filter(v=>v!=='none').concat(c.match(/\bblur\(|pos-glass(?![-\w])/g)??[]),
 'corner above 4 px':c=>[...c.matchAll(/border(?:-[a-z]+)*-radius\s*:\s*([^;}\n]+)|borderRadius\s*:\s*['"]?([^,}'"\n]+)/g)].map(m=>(m[1]??m[2])!.trim())
  .filter(v=>!v.split(/[\s/]+/).every(x=>/^(?:0|[0-4](?:\.\d+)?(?:px)?|var\(--pos-radius-(?:sm|md|lg|xl|sheet|shell)\)|inherit)$/.test(x))),
 'spaced capitals':c=>[...c.matchAll(/([^{}\n]*)\{[^{}]*text-transform\s*:\s*uppercase/g)].map(m=>m[1]!.trim()).filter(sel=>!sel.endsWith('::first-letter'))
  .concat([...c.matchAll(/letter-?spacing['"]?\s*:\s*['"]?([^;}'",\n]+)/gi)].map(m=>m[1]!.trim()).filter(v=>!/^(?:0|normal|var\(--pos-tracking-title\))$/.test(v))).concat(c.match(/textTransform/g)??[]),
 'colour written here':c=>c.match(/#[0-9a-f]{8}\b|#[0-9a-f]{6}\b|#[0-9a-f]{3,4}\b(?!-)|\b(?:rgba?|hsla?|oklch|color-mix)\(/gi)??[],
 'typeface written here':c=>[...c.matchAll(/font-?family['"]?\s*:\s*['"`]?([^;}'"`\n]+)/gi)].map(m=>m[1]!.trim()).filter(v=>!/^(?:inherit|var\(--pos-font-(?:ui|display|mono)\)|\$\{FONT_(?:TEXT|TITLE)$|var\(--font-dm-sans,)/.test(v)),
 'emoji':c=>[...c.matchAll(/\p{Extended_Pictographic}/gu)].map(m=>m[0]).filter(x=>!'©®™'.includes(x)),
 'long dash':c=>c.match(/.{0,30}[—–].{0,30}/g)??[],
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
  '<header className="pos-topbar pos-glass">','{(name.trim()[0]??"?").toUpperCase()}','<Icon name="signal" size={16}/>','<Item icon="sun"/>','.a{color:rgb(1,2,3)}'])assert.ok(refused(c).length>0,c);
 assert.deepEqual(refused('/* a gradient — 🎉 #fff */ .a{border-radius:4px;box-shadow:none;letter-spacing:0;color:var(--pos-text-1);font:inherit}\n.b::first-letter{text-transform:uppercase}\n// long — dash'),[]);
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
 for(const [file,source] of Object.entries(COVERED))if(!file.startsWith('shell/'))assert.doesNotMatch(code(source()),/--pos-(?:on-)?hot|action-contact|signal-dot/,file);
 assert.equal(code(read('shell/shell.css')).match(/--pos-hot\b/g)!.length,1,'the « mark » rule');
 assert.equal(code(read('today/TodayV2.tsx')).match(/<mark>/g)!.length,1);assert.match(read('today/TodayV2.tsx'),/\{first\?<mark>\{c\.fresh\.event\}<\/mark>:<b>/);
 assert.doesNotMatch(record(),/<mark/);
 const {WhyCallView}=await import('../src/ui/v2/prospects/WhyCallBlock.tsx');
 const html=renderToStaticMarkup(createElement(WhyCallView,{w:{event:'Création',date:'20 décembre 2026',source_url:'https://www.bodacc.fr/x',why_now:null,activity:null,move:null,verified:null} as never,maps:'https://www.google.com/maps/search/?api=1&query=x'}));
 assert.equal(html.match(/<mark>/g)!.length,1);assert.ok(html.includes('<mark>Créée le 20 décembre 2026</mark>'));assert.equal(html.match(/pos-btn--primary/g)!.length,1);
});
test('one main button — the record keeps its other actions secondary',()=>{
 const r=code(record());
 assert.deepEqual(r.match(/variant=(?:"primary"|\{[^}]*primary[^}]*\})/g),["variant={main?'primary':'secondary'}"],'« Préparer le message » is the main one only when the three lines are not there');
 for(const f of ['prospects/PhoneBlock.tsx','prospects/ContactSheet.tsx','prospects/NoticeConfirm.tsx','today/TrialBanner.tsx','today/RecapOffer.tsx','today/NoticesBlock.tsx','today/TendersBlock.tsx'])assert.doesNotMatch(code(read(f)),/variant="(?:primary|contact)"|pos-btn--primary/,f);
});
test('words — the event and its date, in few words, for every event the client can receive; never a promise the notice does not make',()=>{
 for(const k of ['TRANSFERT','REPRISE','CREATION'] as const){const said=saidEvent(k);assert.ok(said,k);assert.equal(eventOn(EVENT_LABEL[k],'23 décembre 2026'),`${said} le 23 décembre 2026`);assert.equal(eventOn(EVENT_LABEL[k],null),said)}
 assert.equal(eventOn('Un autre événement','1er décembre 2026'),'Un autre événement, 1er décembre 2026');
 assert.equal(movePlaces('A transféré son siège de Lyon 3e à Annecy (74) · il y a 12 jours'),'de Lyon 3e à Annecy (74)');assert.equal(movePlaces(null),null);assert.equal(movePlaces('Lyon'),null);
 assert.equal(reasonOf('Elle vient de reprendre un fonds de commerce : un repreneur revoit souvent les contrats en place.'),'Un repreneur revoit souvent les contrats en place.');
 assert.equal(reasonOf('Correspond à votre cible.'),'Correspond à votre cible.');assert.equal(reasonOf(null),null);
});
