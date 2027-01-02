// The server runs next to the database (28 Dec. 2026). Both databases are in Dublin (AWS eu-west-1); the functions ran in Washington,
// Vercel's default, and every reading crossed the Atlantic: about 0.32 s each, measured on the production logs of 28 Dec. 2026.
import test from 'node:test';
import assert from 'node:assert/strict';
import {readFileSync,readdirSync} from 'node:fs';
test('one region for every function, the database\'s: Dublin',()=>{
 const config=JSON.parse(readFileSync(new URL('../vercel.json',import.meta.url),'utf8'));
 assert.deepEqual(config.regions,['dub1'],'moving the database means moving this too');assert.equal(config.functions,undefined);
});
test('no route chooses another region for itself',()=>{
 const root=new URL('../app/',import.meta.url);
 for(const f of readdirSync(root,{recursive:true}) as string[])if(/(route|page|layout)\.tsx?$/.test(f))assert.doesNotMatch(readFileSync(new URL(f,root),'utf8'),/export const (preferredRegion|runtime *= *'edge')/,f);
});
