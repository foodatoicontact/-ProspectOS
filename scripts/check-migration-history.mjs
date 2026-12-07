// Migration history check (owner decision, 7 Dec. 2026): the fingerprint of every migration file must equal the one
// staging recorded for it (supabase_migrations.schema_migrations: md5(array_to_string(statements,''))), so a migration
// applied with a text other than the file's — or a file edited after it was applied — is detected at once.
//
// This script never connects to anything and never sees a credential: the workflow (.github/workflows/migration-history.yml)
// reads the history with psql, read-only, into a TSV file (name<TAB>md5|NULL), and this script compares it with the files.
//
// Rules:
//  - db/schema.sql is the baseline, recorded as 001_schema: strict.
//  - every db/migrations/NNN_name.sql not in the frozen legacy list: the staging record must exist and equal the file.
//    In « pr » mode a file not recorded yet is a notice (a new migration is applied to staging before its merge);
//    in « main » mode it is an error (a merged migration must already be on staging).
//  - the frozen legacy list (scripts/migration-history-legacy.json, migrations before 070 found misaligned on 7 Dec. 2026):
//    the file AND the staging record must both stay exactly as frozen. A realignment updates the list in the same PR.
//  - a staging record without a file (a migration applied before its PR is merged) is a notice, never an error.
import { createHash } from 'node:crypto';
import { readFileSync, readdirSync, existsSync } from 'node:fs';
import { join } from 'node:path';
import { fileURLToPath } from 'node:url';

export const BASELINE='001_schema';
const NAME=/^[0-9]{3}_[a-z0-9_]+$/;
const MD5=/^[0-9a-f]{32}$/;

export function md5(text){ return createHash('md5').update(text).digest('hex'); }

/** Parses psql -tA -F '\t' output: one « name<TAB>md5|NULL » line per record. Anything else is refused. */
export function parseRecorded(tsv){
 const out=new Map();
 for(const raw of tsv.split('\n')){
  const line=raw.replace(/\r$/,'');
  if(!line.trim()) continue;
  const [name,h,...rest]=line.split('\t');
  if(rest.length||!NAME.test(name??'')||!(h==='NULL'||MD5.test(h??''))) throw new Error(`unexpected history line: ${JSON.stringify(line)}`);
  if(out.has(name)) throw new Error(`history records ${name} twice`);
  out.set(name,h);
 }
 return out;
}

/**
 * files: Map name → md5 of the file (db/schema.sql under BASELINE); recorded: Map name → md5|'NULL';
 * legacy: { name: { file, staging } } with staging = md5 | 'MISSING' | 'NULL'; mode: 'pr' | 'main'.
 */
export function compareHistory({files,recorded,legacy,mode}){
 if(mode!=='pr'&&mode!=='main') throw new Error('mode must be pr or main');
 const errors=[],notices=[];
 for(const [name,fileMd5] of [...files].sort(([a],[b])=>a.localeCompare(b))){
  const rec=recorded.has(name)?recorded.get(name):'MISSING';
  const frozen=legacy[name];
  if(frozen){
   if(fileMd5!==frozen.file) errors.push(`${name}: the file changed (md5 ${fileMd5}, frozen ${frozen.file})`);
   if(rec!==frozen.staging) errors.push(`${name}: the staging record changed (${rec}, frozen ${frozen.staging}) — update the legacy list with an owner decision`);
   continue;
  }
  if(rec==='MISSING'){
   if(mode==='main') errors.push(`${name}: not recorded on staging (a merged migration must be applied to staging first)`);
   else notices.push(`${name}: not recorded on staging yet`);
  } else if(rec==='NULL') errors.push(`${name}: recorded on staging without statements`);
  else if(rec!==fileMd5) errors.push(`${name}: staging recorded md5 ${rec}, the file is ${fileMd5}`);
 }
 for(const name of Object.keys(legacy).sort()) if(!files.has(name)) errors.push(`${name}: in the legacy list but no such file`);
 for(const name of [...recorded.keys()].sort()) if(!files.has(name)) notices.push(`${name}: recorded on staging, no file in this commit`);
 return {errors,notices};
}

export function readFiles(root){
 const files=new Map();
 const dir=join(root,'db','migrations');
 const seen=new Set();
 for(const f of readdirSync(dir).filter(f=>f.endsWith('.sql')).sort()){
  const name=f.slice(0,-4);
  if(!NAME.test(name)) throw new Error(`unexpected migration file name: ${f}`);
  if(seen.has(name.slice(0,3))) throw new Error(`two migration files use number ${name.slice(0,3)}`);
  seen.add(name.slice(0,3));
  files.set(name,md5(readFileSync(join(dir,f))));
 }
 const schema=join(root,'db','schema.sql');
 if(existsSync(schema)) files.set(BASELINE,md5(readFileSync(schema)));
 return files;
}

export function readLegacy(path){
 const j=JSON.parse(readFileSync(path,'utf8'));
 for(const [name,e] of Object.entries(j.entries)){
  if(!NAME.test(name)||!MD5.test(e.file)||!(MD5.test(e.staging)||e.staging==='MISSING'||e.staging==='NULL')) throw new Error(`bad legacy entry ${name}`);
 }
 return j.entries;
}

if(process.argv[1]&&fileURLToPath(import.meta.url)===process.argv[1]){
 const [root,tsvPath,modeArg]=process.argv.slice(2);
 const mode=(modeArg??'').replace(/^--mode=/,'');
 if(!root||!tsvPath) { console.error('usage: check-migration-history.mjs <checkout> <history.tsv> --mode=pr|main'); process.exit(2); }
 const legacy=readLegacy(new URL('./migration-history-legacy.json',import.meta.url));
 const {errors,notices}=compareHistory({files:readFiles(root),recorded:parseRecorded(readFileSync(tsvPath,'utf8')),legacy,mode});
 for(const n of notices) console.log(`::notice::${n}`);
 for(const e of errors) console.log(`::error::${e}`);
 console.log(errors.length?`Migration history: ${errors.length} difference(s).`:'Migration history: every file matches its staging record.');
 process.exit(errors.length?1:0);
}
