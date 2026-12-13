// Owner rule (6 Dec. 2026): no test suite, seed or smoke script runs while the environment points to the production
// Supabase project; the TEST discovery source (origin of the synthetic companies found in production, Sept. 2026) is
// never available against it, whatever its flag says.
import test from 'node:test';
import {strict as assert} from 'node:assert';
import {readFileSync} from 'node:fs';
import {execFileSync} from 'node:child_process';
import {pointsToProduction,productionTargets,refuseProduction,forbiddenTokens,PRODUCTION_REF} from '../scripts/refuse-production.mjs';
import {fixtureProviderAvailable,createDiscoveryProvider} from '../src/discovery/providers/index.ts';

const PROD_URL=`https://${PRODUCTION_REF}.supabase.co`,STAGING_URL='https://ggilyurgopsjrpnvxovl.supabase.co';
const read=(f:string)=>readFileSync(new URL(`../${f}`,import.meta.url),'utf8');
const clean=()=>Object.fromEntries(Object.entries(process.env).filter(([k])=>!productionTargets({[k]:process.env[k]}).length));

test('the guard recognises every way of pointing to production, and only production',()=>{
 for(const [k,v] of [['NEXT_PUBLIC_SUPABASE_URL',PROD_URL],['SUPABASE_URL',PROD_URL.toUpperCase()],['DATABASE_URL',`postgresql://postgres:x@db.${PRODUCTION_REF}.supabase.co:5432/postgres`],
  ['SUPABASE_STAGING_DB_URL',`postgresql://postgres.${PRODUCTION_REF}:x@aws-0-eu-west-3.pooler.supabase.com:6543/postgres`],['PGHOST',`db.${PRODUCTION_REF}.supabase.co`],['SUPABASE_PROJECT_REF',PRODUCTION_REF]])
  assert.equal(pointsToProduction({[k]:v}),true,k);
 assert.equal(pointsToProduction({}),false);
 assert.equal(pointsToProduction({NEXT_PUBLIC_SUPABASE_URL:STAGING_URL,DATABASE_URL:'postgresql://localhost/test'}),false);
 assert.throws(()=>refuseProduction('Suite',{NEXT_PUBLIC_SUPABASE_URL:PROD_URL}),/Suite refusé : NEXT_PUBLIC_SUPABASE_URL pointe vers le projet Supabase de production/);
 // The message names the variable, never its value.
 try{refuseProduction('Suite',{DATABASE_URL:`postgresql://postgres:secret@db.${PRODUCTION_REF}.supabase.co/postgres`})}catch(e){assert.doesNotMatch((e as Error).message,/secret|postgresql:/)}
});

test('the command refuses (exit 1) against production and lets anything else run',()=>{
 const run=(env:Record<string,string|undefined>)=>{try{execFileSync(process.execPath,['scripts/refuse-production.mjs','Test'],{env,stdio:'pipe'});return 0}catch(e){return (e as {status:number}).status}};
 assert.equal(run({...clean(),NEXT_PUBLIC_SUPABASE_URL:PROD_URL}),1);
 assert.equal(run({...clean(),NEXT_PUBLIC_SUPABASE_URL:STAGING_URL}),0);
});

test('every test suite, npm test included, starts with the guard; CI runs it first',()=>{
 const scripts=(JSON.parse(read('package.json')) as {scripts:Record<string,string>}).scripts;
 const suites=Object.entries(scripts).filter(([k])=>k==='test'||k.startsWith('test:'));
 assert.ok(suites.length>70);
 for(const [k,v] of suites)assert.ok(v.startsWith('node scripts/refuse-production.mjs && '),k);
 const ci=read('.github/workflows/ci.yml');
 assert.ok(ci.indexOf('node scripts/refuse-production.mjs')>0&&ci.indexOf('node scripts/refuse-production.mjs')<ci.indexOf('npm ci'));
});

test('the smoke script refuses production before anything runs; the staging runner keeps its own refusal',()=>{
 const smoke=read('scripts/icp-import-smoke.ts');
 const at=smoke.indexOf("refuseProduction('Smoke test ICP')");
 assert.ok(at>0&&at<smoke.indexOf('process.argv'),'checked before the arguments are even read');
 const out=(()=>{try{execFileSync(process.execPath,['--experimental-strip-types','scripts/icp-import-smoke.ts'],{env:{...clean(),NEXT_PUBLIC_SUPABASE_URL:PROD_URL},stdio:'pipe'});return ''}
  catch(e){return String((e as {stderr:Buffer}).stderr)}})();
 assert.match(out,/Smoke test ICP refusé/);
 assert.match(read('scripts/staging-migrate.sh'),new RegExp(`PRODUCTION_REF="${PRODUCTION_REF}"`));
});

test('the TEST discovery source is never available against production, even with its flag on',()=>{
 assert.equal(fixtureProviderAvailable({DISCOVERY_FIXTURE_ENABLED:'true',NEXT_PUBLIC_SUPABASE_URL:PROD_URL}),false);
 assert.equal(fixtureProviderAvailable({NEXT_PUBLIC_SUPABASE_URL:PROD_URL}),false);
 assert.equal(fixtureProviderAvailable({DISCOVERY_FIXTURE_ENABLED:'true',SUPABASE_URL:PROD_URL}),false);
 assert.equal(fixtureProviderAvailable({DISCOVERY_FIXTURE_ENABLED:'true',NEXT_PUBLIC_SUPABASE_URL:STAGING_URL}),true);
 assert.throws(()=>createDiscoveryProvider('fixture',{NODE_ENV:'development',NEXT_PUBLIC_SUPABASE_URL:PROD_URL}));
 assert.match(read('src/discovery/providers/index.ts'),new RegExp(`PRODUCTION_REF='${PRODUCTION_REF}'`),'same reference as the guard');
});

// Owner decision (13 Dec. 2026): the production migration access token exists only in the GitHub Environment
// prospectos-production; anywhere else (tests, seeds, scripts, the Vercel build) its presence alone stops everything.
test('SUPABASE_ACCESS_TOKEN is refused by name: tests, scripts and the build',async()=>{
 assert.deepEqual(forbiddenTokens({SUPABASE_ACCESS_TOKEN:'sbp_fcx'}),['SUPABASE_ACCESS_TOKEN']);assert.deepEqual(forbiddenTokens({}),[]);
 assert.throws(()=>refuseProduction('Suite',{SUPABASE_ACCESS_TOKEN:'sbp_fcsecretvalue'}),/SUPABASE_ACCESS_TOKEN est présent/);
 try{refuseProduction('Suite',{SUPABASE_ACCESS_TOKEN:'sbp_fcsecretvalue'})}catch(e){assert.doesNotMatch((e as Error).message,/secretvalue/)}
 const {spawnSync}=await import('node:child_process');const script=new URL('../scripts/refuse-production.mjs',import.meta.url).pathname;
 const base={PATH:process.env.PATH!};
 assert.equal(spawnSync('node',[script,'--token-only','Build'],{env:{...base,NEXT_PUBLIC_SUPABASE_URL:`https://${PRODUCTION_REF}.supabase.co`}}).status,0,'the production build may point to production');
 const r=spawnSync('node',[script,'--token-only','Build'],{env:{...base,SUPABASE_ACCESS_TOKEN:'sbp_fcsecretvalue'},encoding:'utf8'});
 assert.equal(r.status,1);assert.match(r.stderr,/Build refusé/);assert.doesNotMatch(r.stderr,/secretvalue/);
 const pkg=JSON.parse(await (await import('node:fs/promises')).readFile(new URL('../package.json',import.meta.url),'utf8'));
 assert.equal(pkg.scripts.build,'node scripts/refuse-production.mjs --token-only Build && next build');
});
