// Pull request migration check (owner decision, 20 Dec. 2026): GitHub refuses pull_request_target on a public repository,
// so the staging comparison never ran on a pull request. This check replaces it on pull requests: it only reads FILES
// (the base branch and the pull request), with no environment, no secret and no database. The comparison with the
// staging history (check-migration-history.mjs) still runs on main, every night and on demand.
//
// A pull request fails when:
//  1. a migration already on the base branch (or db/schema.sql, the 001 baseline) is modified or deleted
//     — an applied migration is never edited; a fix is a new migration;
//  2. two migration files share a number;
//  3. a new migration's number is not above the highest number on the base branch;
//  4. a new migration file does not end with a newline (the runners apply the file's exact text, fingerprint included).
import { createHash } from 'node:crypto';
import { readFileSync, readdirSync, existsSync } from 'node:fs';
import { join } from 'node:path';
import { fileURLToPath } from 'node:url';

const NAME=/^[0-9]{3}_[a-z0-9_]+$/;
export const SCHEMA='db/schema.sql';

/** Reads db/migrations/*.sql and db/schema.sql of a checkout: Map path → file content (string). */
export function readTree(root){
 const out=new Map();
 const dir=join(root,'db','migrations');
 if(existsSync(dir)) for(const f of readdirSync(dir).filter(f=>f.endsWith('.sql')).sort()) out.set(`db/migrations/${f}`,readFileSync(join(dir,f),'utf8'));
 const schema=join(root,SCHEMA);
 if(existsSync(schema)) out.set(SCHEMA,readFileSync(schema,'utf8'));
 return out;
}

const md5=t=>createHash('md5').update(t).digest('hex');
const number=path=>{ const m=path.match(/^db\/migrations\/([0-9]{3})_/); return m?Number(m[1]):null; };

/** base, head: Map path → content. Returns the list of errors (empty when the pull request is acceptable). */
export function checkPullRequest({base,head}){
 const errors=[];
 for(const [path,text] of base){
  if(!head.has(path)) errors.push(`${path}: deleted — a migration already on main is never removed`);
  else if(md5(head.get(path))!==md5(text)) errors.push(`${path}: modified — a migration already on main is never edited; write a new migration`);
 }
 const seen=new Map();
 for(const path of head.keys()){
  if(path===SCHEMA) continue;
  const file=path.slice('db/migrations/'.length,-4);
  if(!NAME.test(file)){ errors.push(`${path}: unexpected migration file name`); continue; }
  const n=number(path);
  if(seen.has(n)) errors.push(`${path}: number ${file.slice(0,3)} already used by ${seen.get(n)}`);
  else seen.set(n,path);
 }
 const baseMax=Math.max(0,...[...base.keys()].map(number).filter(n=>n!==null));
 for(const [path,text] of head){
  if(base.has(path)||path===SCHEMA) continue;
  const n=number(path);
  if(n!==null&&n<=baseMax) errors.push(`${path}: number ${String(n).padStart(3,'0')} is not above the last migration on main (${String(baseMax).padStart(3,'0')})`);
  if(!text.endsWith('\n')) errors.push(`${path}: no newline at the end of the file`);
 }
 return errors;
}

if(process.argv[1]&&fileURLToPath(import.meta.url)===process.argv[1]){
 const [baseRoot,headRoot]=process.argv.slice(2);
 if(!baseRoot||!headRoot){ console.error('usage: check-migration-files.mjs <base checkout> <pull request checkout>'); process.exit(2); }
 const errors=checkPullRequest({base:readTree(baseRoot),head:readTree(headRoot)});
 for(const e of errors) console.log(`::error::${e}`);
 console.log(errors.length?`Migration files: ${errors.length} problem(s).`:'Migration files: no applied migration touched, numbering and endings correct.');
 process.exit(errors.length?1:0);
}
