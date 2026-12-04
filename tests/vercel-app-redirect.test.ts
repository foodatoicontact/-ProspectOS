// Production on a *.vercel.app address goes to the same page on prospectos.fr (owner decision, 4 Dec. 2026: the address
// prospectos-v0.vercel.app circulated publicly). Preview deployments are never redirected; /api/ never is (crons, Stripe
// webhook). And every canonical URL points at prospectos.fr.
import {test} from 'node:test';
import {strict as assert} from 'node:assert';
import {readFileSync,readdirSync,statSync} from 'node:fs';
import {join} from 'node:path';
import nextConfig,{productionHostRedirects,PUBLIC_ORIGIN} from '../next.config.ts';
import {SITE_URL,siteMetadata} from '../src/domain/seo.ts';

const root=new URL('..',import.meta.url).pathname;
const read=(p:string)=>readFileSync(join(root,p),'utf8');

test('redirect — production builds only: preview, development and an unknown environment are never redirected',async()=>{
 assert.deepEqual(productionHostRedirects({VERCEL_ENV:'preview'}),[]);
 assert.deepEqual(productionHostRedirects({VERCEL_ENV:'development'}),[]);
 assert.deepEqual(productionHostRedirects({}),[]);
 assert.deepEqual(await nextConfig.redirects!(),[],'the test run (no VERCEL_ENV) is not production');
});

test('redirect — 308 to the same path on https://prospectos.fr, *.vercel.app hosts only',()=>{
 const rules=productionHostRedirects({VERCEL_ENV:'production'});
 assert.equal(rules.length,1);
 const [r]=rules;
 assert.equal(PUBLIC_ORIGIN,'https://prospectos.fr');
 assert.equal(r!.permanent,true,'308 (Next keeps the method and passes the query string through)');
 assert.equal(r!.destination,'https://prospectos.fr/:path');
 assert.equal(r!.has.length,1);assert.equal(r!.has[0]!.type,'host');
 // Next matches a host value as a whole (anchored, case-insensitive host).
 const host=new RegExp(`^${r!.has[0]!.value}$`,'i');
 for(const h of ['prospectos-v0.vercel.app','prospectos-v0-hka0p3zrk-prospector8.vercel.app','prospectos-v0-git-main-prospector8.vercel.app'])assert.ok(host.test(h),h);
 for(const h of ['prospectos.fr','www.prospectos.fr','prospectos-v0.vercel.app.evil.com','vercel.app','evil-vercel.app.example.com','localhost:3000'])assert.ok(!host.test(h),h);
});

test('redirect — every page path, but never /api/ (crons, Stripe webhook) nor the /_next/ assets',()=>{
 const [r]=productionHostRedirects({VERCEL_ENV:'production'});
 const m=/^\/:path\((.*)\)$/.exec(r!.source);assert.ok(m,'one named parameter, reused by the destination');
 const path=new RegExp(`^${m[1]}$`);
 for(const p of ['','tarifs','creations-entreprises/occitanie','app','veille-entreprises','sitemap.xml','robots.txt','apiculture','d/abc'])assert.ok(path.test(p),p||'/');
 for(const p of ['api','api/cron/signals','api/v1/billing/webhook','api/public/ux-config','_next/static/chunks/a.js'])assert.ok(!path.test(p),p);
});

const files=(dir:string):string[]=>readdirSync(join(root,dir)).flatMap(f=>{const p=`${dir}/${f}`;return statSync(join(root,p)).isDirectory()?files(p):/\.(ts|tsx)$/.test(f)?[p]:[]});

test('canonical — the default site address is prospectos.fr, and every canonical is built from it or is a relative path',()=>{
 assert.equal(SITE_URL,'https://prospectos.fr','tests run without NEXT_PUBLIC_SITE_URL: the default');
 assert.equal(siteMetadata.canonical,SITE_URL);
 assert.match(read('app/layout.tsx'),/metadataBase:new URL\(SITE_URL\)/,'relative canonicals resolve against prospectos.fr');
 const sources=[...files('app'),...files('src')].filter(f=>/canonical\s*:/.test(read(f)));
 assert.ok(sources.length>=8,`${sources.length} files set a canonical`);
 for(const f of sources){
  for(const [,v] of read(f).matchAll(/canonical\s*:\s*(`[^`]*`|'[^']*'|[A-Za-z_.]+)/g)){
   const value=v!.trim();
   assert.ok(/^(SITE_URL|siteMetadata\.canonical|url|`\$\{SITE_URL\}[^`]*`|'\/[^']*')$/.test(value),`${f}: canonical ${value}`);
   assert.doesNotMatch(value,/vercel\.app|https?:\/\/(?!prospectos\.fr)/,`${f}: canonical ${value}`);
  }
 }
 // Where the canonical is a local `url`, it is built from SITE_URL (creations pages, SEO pages).
 for(const f of ['src/components/CompanyCreations.tsx','src/domain/seo.ts'])assert.match(read(f),/const url=`\$\{SITE_URL\}\//,f);
});
