// The application's palette (owner request, 27 Dec. 2026: the homepage's style once signed in). Contrast of every pair the
// screens use, in both themes and in the navigation (always night); scope. What is refused: tests/one-style.test.ts.
import test from 'node:test';
import assert from 'node:assert/strict';
import {readFileSync} from 'node:fs';
import {APP_DARK,APP_LIGHT,appPaletteCss} from '../src/ui/v2/shell/palette.ts';
import {HOT} from '../src/ui/v2/home/palette.ts';
import {contrastRatio} from '../src/ui/v2/color.ts';

const read=(p:string)=>readFileSync(new URL(p,import.meta.url),'utf8');
const over=(a:string,b:string,min:number,what:string)=>{const r=contrastRatio(a,b);assert.ok(r>=min,`${what}: ${r.toFixed(2)}`)};
const THEMES=[['light',APP_LIGHT],['dark',APP_DARK]] as const;

test('text — every role passes AA on every ground, light and dark',()=>{
 for(const [name,c] of THEMES)for(const ground of ['bg','card','inset'] as const)
  for(const role of ['ink','soft','verified','verify','excluded'] as const)over(c[role],c[ground],4.5,`${name} ${role} on ${ground}`);
});
test('buttons — the ink button carries the ground, resting and hovered; the pink mark carries dark text',()=>{
 over(HOT.on,HOT.fill,4.5,'on pink');
 for(const [name,c] of THEMES){over(c.bg,c.ink,4.5,`${name} on ink`);over(c.bg,c.hover,4.5,`${name} on ink, hovered`)}
});
test('outlines — the edge of a button or a field, the focus ring and the pink mark reach 3:1',()=>{
 for(const [name,c] of THEMES)for(const ground of ['card','bg'] as const){over(c.soft,c[ground],3,`${name} field edge on ${ground}`);over(HOT.focus,c[ground],3,`${name} focus on ${ground}`)}
 over(HOT.fill,APP_LIGHT.card,3,'light pink edge on the card');over(HOT.fill,APP_DARK.card,3,'dark pink edge on the card');
});
test('the pink is what has just changed, never an action nor a state',()=>{
 for(const [,c] of THEMES)assert.ok(![c.verified,c.verify,c.excluded,c.ink,c.soft].includes(HOT.fill));
 const css=appPaletteCss();
 assert.deepEqual([...new Set([...css.matchAll(/--pos-([a-z0-9-]+):([^;]+);/g)].filter(m=>[HOT.fill,HOT.hover].includes(m[2] as never)).map(m=>m[1]!))],['hot']);
 assert.equal(css.split(HOT.fill).length-1,1);
});
test('scope — the application only: public pages keep their values; one style element, the homepage’s typefaces',()=>{
 const css=appPaletteCss();
 for(const [,sel] of css.replace(/@media[^{]+\{/g,'').matchAll(/([^{}\n]+)\{/g))assert.ok(sel!.includes('.pos-ui.pos-app'),sel);
 assert.match(read('../src/ui/v2/shell/AppShell.tsx'),/<style href="pos-app-palette" precedence="default">\{HOME_FONT_CSS\+appPaletteCss\(\)\}<\/style>/);
 assert.match(read('../src/ui/v2/home/fonts.ts'),/\.pos-ui\.pos-app/);
});
