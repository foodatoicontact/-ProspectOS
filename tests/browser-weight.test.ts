// What the browser must never download (measured on 21 Dec. 2026: a crypto polyfill of 136 kB and the text of every public
// page were loaded by the homepage). Follows the static imports of the client entries, `import type` left out.
import test from 'node:test';
import assert from 'node:assert/strict';
import {existsSync,readFileSync,statSync} from 'node:fs';
import {dirname,relative,resolve} from 'node:path';
import {fileURLToPath} from 'node:url';
import {SEO_NAV} from '../src/domain/seo-nav.ts';
import {seoPages,WATCH_REGION_PRICE_EUR as FROM_SEO} from '../src/domain/seo.ts';
import {WATCH_REGION_PRICE_EUR} from '../src/domain/watch-price.ts';
import {DECISION_MAKER_LABEL} from '../src/discovery/strategies/decision-maker-label.ts';
import {DECISION_MAKER_LABEL as FROM_INTENTS} from '../src/discovery/strategies/icp-intents.ts';

const root=fileURLToPath(new URL('..',import.meta.url));
const find=(from:string,s:string)=>{if(!s.startsWith('.'))return null;const b=resolve(dirname(from),s);return ['','.ts','.tsx','/index.ts'].map(e=>b+e).find(f=>existsSync(f)&&statSync(f).isFile())??null};
function graph(entry:string){
 const seen=new Map<string,string|null>([[resolve(root,entry),null]]),builtins:string[]=[],packages=new Map<string,string>();
 const chain=(f:string)=>{const c:string[]=[];for(let x:string|null=f;x;x=seen.get(x)??null)c.push(relative(root,x));return c.reverse().join(' > ')};
 for(const f of seen.keys()){if(!/\.tsx?$/.test(f))continue;
  for(const m of readFileSync(f,'utf8').matchAll(/^\s*(?:import|export)\s+(?!type\b)(?:[^'"]*?from\s*)?['"]([^'"]+)['"]/gm)){
   if(/^(node:.*|crypto|fs|path|buffer|stream|zlib|https?|net|dns)$/.test(m[1]!))builtins.push(`${m[1]} | ${chain(f)}`);
   if(!m[1]!.startsWith('.')&&!packages.has(m[1]!))packages.set(m[1]!,chain(f));
   const r=find(f,m[1]!);if(r&&!seen.has(r))seen.set(r,f)}
 }
 return {files:[...seen.keys()].map(f=>relative(root,f)),builtins,packages};
}
test('no server module of Node reaches the browser, from the page nor from the homepage',()=>{
 for(const entry of ['app/page.tsx','src/ui/v2/home/HomeV2.tsx','src/ui/v2/home/NoticesMap.tsx','src/ui/v2/shell/AppShell.tsx']){
  const g=graph(entry);assert.ok(g.files.length>5,entry);assert.deepEqual(g.builtins,[],entry);
 }
});
test('the homepage does not carry the text of the other public pages',()=>{
 const {files}=graph('src/ui/v2/home/HomeV2.tsx');
 for(const f of ['src/domain/seo-content.ts','src/domain/seo.ts','src/onboarding/target-table.ts','src/home/notices-recorded.json'])assert.ok(!files.includes(f),f);
});
test('the small files say exactly what the full ones say',()=>{
 assert.deepEqual(SEO_NAV,seoPages.map(p=>({slug:p.slug,navLabel:p.navLabel})));
 assert.equal(WATCH_REGION_PRICE_EUR,FROM_SEO);assert.equal(WATCH_REGION_PRICE_EUR,179);
 assert.equal(DECISION_MAKER_LABEL,FROM_INTENTS,'one expression, shared');
});
// Owner request (27 Dec. 2026): the homepage at 95 at least on a phone. Measured that day: the validation library, the reader of domain
// names, the search providers and every screen of the signed-in application were downloaded and run for a mere visitor.
test('a visitor downloads neither the validation library, nor the search engine, nor the screens of the application',()=>{
 for(const entry of ['app/page.tsx','src/ui/v2/home/HomeV2.tsx','src/ui/v2/home/NoticesMap.tsx','src/ui/v2/shell/AppShell.tsx']){
  const {files,packages}=graph(entry);
  for(const p of ['zod','tldts'])assert.equal(packages.get(p),undefined,`${entry}: ${p}`);
  assert.deepEqual(files.filter(f=>/^src\/discovery\/(providers\/(?!fixture\.ts$)|types\.ts$|query-plan\.ts$|source-classification\.ts$)/.test(f)),[],entry);
  assert.deepEqual(files.filter(f=>/(TodayV2|ProspectsV2|SearchNative|SearchV2|ActivityV2|WatchSetup|TargetScreen|IcpImport|Dedicated|screens)\.tsx$/.test(f)),[],entry);
 }
});
test('every screen of the application is still offered by the shell; a lost connection leaves the frame and a way out',()=>{
 const read=(p:string)=>readFileSync(new URL('../'+p,import.meta.url),'utf8');
 const shell=read('src/ui/v2/shell/AppShell.tsx');
 const names=[...read('src/ui/v2/shell/screens.tsx').matchAll(/^export \{([^}]*)\} from/gm)].flatMap(m=>m[1]!.split(','));
 assert.ok(names.length>=30,String(names.length));
 for(const n of names)assert.ok(shell.includes(`export const ${n}=dynamic(()=>screens().then(m=>m.${n},none));`),n);
 const used=new Set([...read('app/page.tsx').matchAll(/\bv2\.([A-Za-z0-9]+)/g)].map(m=>m[1]!));
 assert.match(shell,/<LostScreens locale=\{locale\}\/>/);assert.match(shell,/onClick=\{\(\)=>window\.location\.reload\(\)\}/);
 for(const n of used)assert.match(shell,new RegExp(`export (function ${n}\\(|const ${n}=|\\{[^}]*\\b${n}\\b[^}]*\\} from)`),`app/page.tsx uses v2.${n}`);
});
