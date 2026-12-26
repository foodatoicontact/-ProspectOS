// Reads a data script before it runs (owner decisions of 22-23 Dec. 2026). SECOND barrier only: the first one is the
// rights of the role data_runner (db/migrations/099_data_runner.sql). Used twice by the runner: by the job « check », which
// holds no secret, and by scripts/data-runner.sh right before the connection.
//
// A data script is ONE block, and nothing else:
//     do $script$ … $script$;
// written exactly so, after a few lines of comments at most. Nothing can therefore end the transaction the runner opened (a
// dry run is always rolled back) — the database refuses it too, see scripts/data-runner.sh —, and nothing is displayed: the
// figures come from data_runner.counts(). Refused inside the block: any change of structure or of rights, any deletion,
// any change of role or of identity, dynamic SQL, the schemas of the accounts, files and secrets, psql commands, messages
// that could carry a name.
//   node scripts/data-script-filter.mjs <file>   exit 0, or 1 with the reasons (never a line of the script).
import {readFileSync} from 'node:fs';
import {pathToFileURL} from 'node:url';

export const SCRIPT_PATH=/^scripts\/(demo|data)\/[a-z0-9-]{1,80}\.sql$/;
const ONE_BLOCK='le script doit être un seul bloc : do $script$ … $script$;';
// Before the block: whole lines of comments or empty lines, nothing else. The block itself is found in the RAW text, with the
// letters of its marks as they are, and may hold no other $ even in a comment: PostgreSQL then sees the same block as we do
// (second review, 26 Dec. 2026: « do $SCRIPT$ … -- $SCRIPT$; commit; » was read as a comment here and as code there).
const HEAD=/^(?:[ \t]*(?:--[^\n]*)?\n)*/,BLOCK=/^do \$script\$([^$]*)\$script\$;\s*$/;

/** The text without its comments, and with every string emptied: only the code is judged. Unclosed → null. */
export function codeOf(sql){
 let out='',i=0;const strings=[];
 while(i<sql.length){
  const two=sql.slice(i,i+2),c=sql[i];
  if(two==='--'){const j=sql.indexOf('\n',i);i=j<0?sql.length:j;continue}
  if(two==='/*'){let depth=1,j=i+2;while(j<sql.length&&depth){if(sql.startsWith('/*',j)){depth++;j+=2}else if(sql.startsWith('*/',j)){depth--;j+=2}else j++}if(depth)return null;out+=' ';i=j;continue}
  if(c==="'"){let j=i+1,s='';for(;;){if(j>=sql.length)return null;if(sql[j]==="'"){if(sql[j+1]==="'"){s+="'";j+=2;continue}break}s+=sql[j++]}strings.push(s);out+="''";i=j+1;continue}
  out+=c;i++;
 }
 return {code:out,strings};
}

const WORDS={
 'structure ou droits':['create','alter','drop','truncate','grant','revoke','comment','import','reindex','cluster','vacuum','refresh','security'],
 'suppression':['delete','merge'],
 'transaction':['commit','rollback','savepoint','abort','prepare','deallocate','discard','release'],
 'SQL construit à la volée':['execute','call'],
 'lecture ou écriture de fichiers':['copy','load'],
 'messages entre sessions':['listen','notify','unlisten','lock'],
 'réglages de session':['reset','set_config','current_setting','session_user','authorization'],
 'message libre':['assert'],
 'journal du passage (réservé au runner)':['log_run','start_run'],
};
const PATTERNS=[
 ['schéma interdit',/\b(auth|storage|vault|cron|net|extensions|graphql|graphql_public|realtime|supabase_migrations|supabase_functions|pgsodium|prospectos_private|pg_catalog|information_schema|pg_temp|pg_toast)\s*\./],
 // SET as a statement, whatever it sets; « update … set » and « do update set » are not statements of their own.
 ['réglages de session',/(?:^|;|>>|\b(?:begin|then|else|loop))\s*set\b/],
 // A name turned into an object (a company would be quoted in the error), a counter that survives a rollback.
 ['conversion ou compteur interdit',/\b(reg[a-z]+|nextval|currval|setval|lastval)\b/],
 ['bloc imbriqué',/\bdo\s*(''|language\b)/],
 ['fonction interdite',/\b(dblink\w*|lo_\w+|pg_\w+|[a-z_]*_to_xml\w*|xmlquery|ts_stat|ts_rewrite)\s*\(/],
 ['message qui pourrait contenir un nom',/\braise\s+(?!exception\s+''\s*;)/],
];
// The one message a script may give: a code, like demo_fill_already_exists.
const CODE=/\braise\s+exception\s+'([^']*)'/gi;

/** The reasons to refuse this script; empty = accepted. No reason quotes the script. */
export function reasons(sql){
 const no=[];
 if(Buffer.byteLength(sql)>100_000)return ['script trop long (100 Ko au plus)'];
 // Invisible or direction-changing characters: what is reviewed must be what runs.
 if(/[\u0000-\u0008\u000b-\u001f\u007f-\u009f\u200b-\u200f\u202a-\u202e\u2060-\u2069\ufeff]|[\p{Cf}\p{Zl}\p{Zp}]/u.test(sql))no.push('caractère invisible');
 if(sql.includes('\\'))no.push('barre oblique inverse (commande psql ou échappement)');
 const block=BLOCK.exec(sql.replace(HEAD,''));if(!block)return [...no,ONE_BLOCK];
 const read=codeOf(block[1]);if(!read)return [...no,'commentaire ou texte non fermé'];
 const body=read.code.toLowerCase();
 if(body.includes('"'))no.push('nom entre guillemets doubles');
 const words=new Set(body.match(/[a-z_][a-z0-9_]*/g)??[]);
 for(const [why,list] of Object.entries(WORDS))for(const w of list)if(words.has(w))no.push(`${why} : ${w}`);
 for(const [why,re] of PATTERNS)if(re.test(body))no.push(why);
 for(const m of block[1].matchAll(CODE))if(!/^[a-z0-9_]{1,60}$/.test(m[1]))no.push('message qui pourrait contenir un nom');
 return [...new Set(no)];
}

if(process.argv[1]&&import.meta.url===pathToFileURL(process.argv[1]).href){
 const file=process.argv[2];if(!file){console.error('usage: node scripts/data-script-filter.mjs <file>');process.exit(2)}
 const no=reasons(readFileSync(file,'utf8'));
 if(no.length){console.error('DATA-RUNNER REFUSED: '+no.join(' ; '));process.exit(1)}
 console.log('Script accepté : un seul bloc, aucune modification de structure, aucune suppression.');
}
