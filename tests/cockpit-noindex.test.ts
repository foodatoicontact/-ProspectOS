// Owner decision (12 Dec. 2026): /cockpit and every sub-page carry `X-Robots-Tag: noindex`; /cockpit is never listed
// in robots.txt (that would publish its address); no server-side 404 for now (option 3) — the data stay protected by the
// admin functions and the API (tests/admin-refusals-db.mjs, tests/admin-routes-refusal.test.ts).
import test from 'node:test';
import assert from 'node:assert/strict';
import {readFileSync,existsSync} from 'node:fs';
import nextConfig,{COCKPIT_NOINDEX,SECURITY_HEADERS} from '../next.config.ts';

const rules=await nextConfig.headers!();
const matching=(path:string)=>rules.filter(r=>{
  // Same matching as Next.js for the two literal forms used here.
  if(r.source==='/cockpit')return path==='/cockpit';
  if(r.source==='/cockpit/:path*')return path.startsWith('/cockpit/');
  return false;
});

test('noindex on /cockpit and every sub-page', ()=>{
  assert.deepEqual(COCKPIT_NOINDEX,[{key:'X-Robots-Tag',value:'noindex, nofollow'}]);
  for(const p of ['/cockpit','/cockpit/clients','/cockpit/a/b'])
    assert.ok(matching(p).some(r=>r.headers.some(h=>h.key==='X-Robots-Tag'&&/noindex/.test(h.value))),p);
});

test('the security headers still apply to /cockpit, and no other page is made noindex', ()=>{
  assert.ok(rules.some(r=>r.source==='/((?!d/).*)'&&r.headers===SECURITY_HEADERS));
  const robotsRules=rules.filter(r=>r.headers.some(h=>h.key==='X-Robots-Tag'));
  assert.deepEqual(robotsRules.map(r=>r.source).sort(),['/cockpit','/cockpit/:path*']);
});

test('robots.txt never names the cockpit', ()=>{
  for(const f of ['app/robots.ts','app/robots.txt','public/robots.txt'])
    if(existsSync(f))assert.doesNotMatch(readFileSync(f,'utf8'),/cockpit/i,f);
});
