// The application's palette (owner decision, 22 Dec. 2026: the homepage's look once signed in). Contrast of every pair the
// screens use, in both themes and in the navigation (always night); scope; no halo, glass or soft shadow left.
import test from 'node:test';
import assert from 'node:assert/strict';
import {readFileSync} from 'node:fs';
import {APP_DARK,APP_LIGHT,HOT,appPaletteCss} from '../src/ui/v2/shell/palette.ts';
import {contrastRatio} from '../src/ui/v2/color.ts';

const read=(p:string)=>readFileSync(new URL(p,import.meta.url),'utf8');
const over=(a:string,b:string,min:number,what:string)=>{const r=contrastRatio(a,b);assert.ok(r>=min,`${what}: ${r.toFixed(2)}`)};

test('text — every role passes AA on every ground, light and dark',()=>{
 for(const [name,c] of [['light',APP_LIGHT],['dark',APP_DARK]] as const)for(const ground of ['bg','card','inset'] as const)
  for(const role of ['ink','soft','verified','verify','excluded'] as const)over(c[role],c[ground],4.5,`${name} ${role} on ${ground}`);
});
test('buttons — the pink carries dark text, resting and hovered; the ink button carries the ground',()=>{
 over(HOT.on,HOT.fill,4.5,'on pink');over(HOT.on,HOT.hover,4.5,'on pink, hovered');
 for(const c of [APP_LIGHT,APP_DARK]){over(c.bg,c.ink,4.5,'on ink');over(c.bg,c.hover,4.5,'on ink, hovered')}
});
test('outlines — the edge of a button or a field, the focus ring and the pink mark reach 3:1',()=>{
 for(const [name,c] of [['light',APP_LIGHT],['dark',APP_DARK]] as const){
  over(c.soft,c.card,3,`${name} field edge`);over(c.soft,c.bg,3,`${name} field edge on the ground`);over(HOT.focus,c.card,3,`${name} focus`);over(HOT.focus,c.bg,3,`${name} focus on the ground`);
  over(HOT.fill,c.card,3,`${name} pink edge`);
 }
});
test('the pink is the action and what has just changed, never a state',()=>{
 for(const c of [APP_LIGHT,APP_DARK])assert.ok(![c.verified,c.verify,c.excluded,c.ink,c.soft].includes(HOT.fill));
 const css=appPaletteCss();
 const names=[...css.matchAll(/--pos-([a-z0-9-]+):([^;]+);/g)].filter(m=>m[2]===HOT.fill).map(m=>m[1]!);
 assert.deepEqual([...new Set(names)].sort(),['action-contact','signal-dot','status-contact-dot']);
});
test('scope — the application only: public pages and the previous screens keep their values; no halo, glass or shadow',()=>{
 const css=appPaletteCss();
 for(const [,sel] of css.replace(/@media[^{]+\{/g,'').matchAll(/([^{}\n]+)\{/g))assert.ok(sel!.includes('.pos-ui.pos-app'),sel);
 for(const n of ['halo','shadow-card','shadow-float','shadow-accent','signal-glow'])assert.match(css,new RegExp(`--pos-${n}:none;`));
 const shell=read('../src/ui/v2/shell/AppShell.tsx');
 assert.match(shell,/<style href="pos-app-palette" precedence="default">\{HOME_FONT_CSS\+appPaletteCss\(\)\}<\/style>/);
 for(const f of ['prospects/prospects.css','today/today.css','shell/shell.css','search/search.css','activity/activity.css'])assert.doesNotMatch(read(`../src/ui/v2/${f}`),/border-radius:26px|text-transform:uppercase/,f);
});
