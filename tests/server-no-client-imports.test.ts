import test from 'node:test';
import assert from 'node:assert/strict';
import {readFileSync,existsSync} from 'node:fs';
import {dirname,resolve} from 'node:path';
import {fileURLToPath} from 'node:url';
// Prod incident of 14 Dec. 2026: /d/<token> (the public demo link) was a blank page for every visitor —
// « Attempted to call translate() from the server but translate is on the client ». The route handler reached, through
// src/ui/v2/today/model.ts, the translate() of src/i18n/useLocale.ts, a 'use client' module: in a Next.js server bundle
// each export of such a module is a client reference that throws when called. A plain `node --test` run ignores the
// directive, so a render test alone cannot see it; this guard walks the RUNTIME imports (type-only imports are erased)
// of every server entry that renders HTML or text itself, and fails when one of them reaches a 'use client' module.
const ROOT=resolve(dirname(fileURLToPath(import.meta.url)),'..');
const SERVER_ENTRIES=[
 'app/d/[token]/route.ts',
 'src/demo-share/today.ts',
 'src/demo-share/today-page.ts',
 'src/demo-share/page.ts',
];
function resolveImport(from:string,spec:string):string|null{
 if(!spec.startsWith('.'))return null;
 const base=resolve(dirname(from),spec);
 for(const c of [base,base+'.ts',base+'.tsx',base+'/index.ts',base+'/index.tsx'])if(existsSync(c)&&!c.endsWith('/'))try{readFileSync(c);return c}catch{}
 return null;
}
function runtimeImports(file:string):string[]{
 const src=readFileSync(file,'utf8');const out:string[]=[];
 const re=/^\s*(import|export)\s+(type\s+)?([^;]*?)\s+from\s+['"]([^'"]+)['"]/gm;let m;
 while((m=re.exec(src))){
  if(m[2])continue; // import type / export type
  const names=m[3].replace(/[{}]/g,'').split(',').map(s=>s.trim()).filter(Boolean);
  if(names.length&&names.every(n=>n.startsWith('type ')))continue;
  out.push(m[4]);
 }
 for(const s of src.matchAll(/^\s*import\s+['"]([^'"]+)['"]/gm))out.push(s[1]);
 return out;
}
function clientReach(entry:string):string[]{
 const seen=new Set<string>();const hits:string[]=[];const stack:[string,string[]][]=[[resolve(ROOT,entry),[entry]]];
 while(stack.length){
  const [f,path]=stack.pop()!;if(seen.has(f))continue;seen.add(f);
  const src=readFileSync(f,'utf8');
  if(/^\s*['"]use client['"]/.test(src)){hits.push(path.join(' → '));continue}
  for(const spec of runtimeImports(f)){const r=resolveImport(f,spec);if(r)stack.push([r,[...path,r.slice(ROOT.length+1)]])}
 }
 return hits;
}
for(const entry of SERVER_ENTRIES){
 test(`server entry ${entry} reaches no 'use client' module at runtime`,()=>{
  assert.deepEqual(clientReach(entry),[],'a server render would call a client reference and throw');
 });
}
test('the guard sees the incident: useLocale.ts is a client module and the old import path reaches it',()=>{
 assert.match(readFileSync(resolve(ROOT,'src/i18n/useLocale.ts'),'utf8'),/^'use client'/);
 assert.notDeepEqual(clientReach('src/i18n/index.ts'),[]);
});
test('the server translate reads the same dictionaries as the client one',async()=>{
 const {translateServer}=await import('../src/i18n/translate.ts');
 const {fr}=await import('../src/i18n/fr.ts');const {en}=await import('../src/i18n/en.ts');
 for(const k of Object.keys(fr) as (keyof typeof fr)[]){assert.equal(translateServer('fr',k),fr[k]);assert.equal(translateServer('en',k),(en as Record<string,string>)[k])}
});
