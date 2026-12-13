// Production guard for tests, seeds and smoke scripts (owner rule, 6 Dec. 2026). Synthetic data was found in the
// production database (TEST fixtures, Sept. 2026, from the TEST discovery source used in the live app); from now on no
// test suite, seed or smoke script runs while the environment points to the production Supabase project.
// Pure check: it reads variable VALUES only to compare them with the production project's reference, never prints them.
//   node scripts/refuse-production.mjs     → exit 1 (and the variable NAME) when any variable targets production
//   import {pointsToProduction,refuseProduction} from './refuse-production.mjs'
export const PRODUCTION_REF='vptqxhlxwiljfbkybqej';
// Every variable a suite, a seed or a script could use to reach a database or the Supabase API.
const TARGET=/^(NEXT_PUBLIC_SUPABASE_URL|SUPABASE_URL|SUPABASE_PROJECT_REF|SUPABASE_PROJECT_ID|SUPABASE_DB_URL|SUPABASE_STAGING_DB_URL|DATABASE_URL|POSTGRES_URL[A-Z_]*|PG(HOST|DATABASE|USER))$/;

/** The names of the variables that point to the production project (empty when none does). */
export function productionTargets(env=process.env){
 return Object.keys(env).filter(k=>TARGET.test(k)&&typeof env[k]==='string'&&env[k].toLowerCase().includes(PRODUCTION_REF)).sort();
}
export const pointsToProduction=(env=process.env)=>productionTargets(env).length>0;

// Owner decision (13 Dec. 2026): the Supabase access token that runs production migrations lives ONLY in the GitHub
// Environment "prospectos-production", read by the production step of production-migrations.yml. Its value carries
// no project reference, so it is refused by NAME: any test, seed, script or build (Vercel included) that sees it
// stops. Never in Vercel, never in repository secrets, never in staging.
export const ACCESS_TOKEN_NAMES=['SUPABASE_ACCESS_TOKEN'];
export function forbiddenTokens(env=process.env){
 return ACCESS_TOKEN_NAMES.filter(k=>typeof env[k]==='string'&&env[k]!=='');
}

/** Throws before anything runs when the environment targets production. */
export function refuseProduction(what,env=process.env){
 const tokens=forbiddenTokens(env);
 if(tokens.length)throw new Error(`${what} refusé : ${tokens.join(', ')} est présent. Ce jeton n'existe que dans l'environnement GitHub prospectos-production, pour le runner de migrations de production.`);
 const names=productionTargets(env);
 if(names.length)throw new Error(`${what} refusé : ${names.join(', ')} pointe vers le projet Supabase de production. Les tests, seeds et scripts de vérification ne tournent jamais contre la production.`);
}

if(import.meta.url===`file://${process.argv[1]}`){
 // --token-only: the production BUILD (Vercel) legitimately points to the production project, so it checks only that
 // the migration access token is absent; tests, seeds and scripts run the full check.
 const tokenOnly=process.argv[2]==='--token-only';
 const what=(tokenOnly?process.argv[3]:process.argv[2])||'Lancement';
 try{
  if(tokenOnly){const t=forbiddenTokens();if(t.length)throw new Error(`${what} refusé : ${t.join(', ')} est présent. Ce jeton n'existe que dans l'environnement GitHub prospectos-production, jamais dans Vercel.`)}
  else refuseProduction(what);
 }catch(e){console.error(e.message);process.exit(1)}
}
