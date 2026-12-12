// Guard (owner decision, 12 Dec. 2026): an assertion swallowed by a comment on the same line no longer runs, and the test
// stays green. It happened once (#156, tests/onboarding-api.test.ts: the organisation check glued to the end of a comment).
import {test} from 'node:test';import assert from 'node:assert/strict';import {readdirSync,readFileSync} from 'node:fs';
const dir=new URL('./',import.meta.url);
const files=readdirSync(dir).filter(f=>/\.(test\.ts|mjs)$/.test(f));
// A line comment (not inside a quoted string or a regex literal) that contains a call to assert.* is dead code.
function swallowed(line:string):boolean{
 // The first « // » that is not part of a URL (« https:// ») nor of an escaped regex (« \/\/ »), outside a quoted string.
 let q:string|null=null;
 for(let i=0;i<line.length-1;i++){const c=line[i];
  if(q){if(c==='\\'){i++;continue}if(c===q)q=null;continue}
  if(c==='"'||c==="'"||c==='`'){q=c;continue}
  if(c==='\\'){i++;continue}
  if(c==='/'&&line[i+1]==='/'&&line[i-1]!==':')return /assert\.[a-zA-Z]+\(/.test(line.slice(i+2));
 }
 return false;
}
test('no assertion is swallowed by a line comment',()=>{
 const hits:string[]=[];
 for(const f of files)readFileSync(new URL(f,dir),'utf8').split('\n').forEach((l,n)=>{if(swallowed(l))hits.push(`${f}:${n+1}`)});
 assert.deepEqual(hits,[]);
});
test('the organisation check of the saved watch profile is live',()=>{
 const src=readFileSync(new URL('onboarding-api.test.ts',dir),'utf8');
 const line=src.split('\n').find(l=>l.includes("assert.equal(row.organization_id,'org')"));
 assert.ok(line,'the check exists');assert.ok(!swallowed(line!),'the check is not inside a comment');
});
test('the detector catches the #156 case and ignores URLs and regexes',()=>{
 assert.equal(swallowed(" assert.equal(row.table_version,'v2');// Owner decision (7 Dec. 2026): table v2assert.equal(row.organization_id,'org');"),true);
 assert.equal(swallowed(" // assert.equal(a,1);"),true);
 assert.equal(swallowed(" assert.match(u, /^https:\\/\\/www\\.bodacc\\.fr\\//); assert.match(e, /^Mod/);"),false);
 assert.equal(swallowed(" const u='https://x.fr/a';assert.equal(u,'https://x.fr/a');"),false);
 assert.equal(swallowed(" // assertion below checks that it does NOT appear"),false);
});
