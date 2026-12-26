// Reads a data script before it runs (owner decisions of 22-23 Dec. 2026). SECOND barrier only: the first one is the
// rights of the role data_runner (db/migrations/099_data_runner.sql). Used twice by the runner: by the job « check », which
// holds no secret, and by scripts/data-runner.sh right before the connection.
//
// A data script is ONE block, and nothing else:
//     do $script$ … $script$;
// Nothing can therefore end the transaction the runner opened (a dry run is always rolled back), and nothing is displayed:
// the figures come from data_runner.counts(). Refused inside the block: any change of structure or of rights, any deletion,
// any change of role or of identity, dynamic SQL, the schemas of the accounts, files and secrets, psql commands, messages
// that could carry a name.
//   node scripts/data-script-filter.mjs <file>   exit 0, or 1 with the reasons (never a line of the script).
import {readFileSync} from 'node:fs';
import {pathToFileURL} from 'node:url';

export const SCRIPT_PATH=/^scripts\/(demo|data)\/[a-z0-9-]{1,80}\.sql$/;
const OPEN='do $script$',CLOSE='$script$;';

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
 ['réglages de session',/\bset\s+(local|session|role|transaction|constraints)\b/],
 ['bloc imbriqué',/\bdo\s*(''|\$|language\b)/],
 ['fonction interdite',/\b(dblink\w*|lo_\w+|pg_\w+|\w+_to_xml\w*|xmlquery)\s*\(/],
 ['message qui pourrait contenir un nom',/\braise\s+(?!exception\s+''\s*;)/],
];
// The one message a script may give: a code, like demo_fill_already_exists.
const CODE=/\braise\s+exception\s+'([^']*)'/gi;

/** The reasons to refuse this script; empty = accepted. No reason quotes the script. */
export function reasons(sql){
 const no=[];
 if(Buffer.byteLength(sql)>100_000)return ['script trop long (100 Ko au plus)'];
 // Invisible or direction-changing characters: what is reviewed must be what runs.
 if(/[\u0000-\u0008\u000b-\u001f\u007f-\u009f\u200b-\u200f\u202a-\u202e\u2060-\u2069\ufeff]/.test(sql))no.push('caractère invisible');
 if(sql.includes('\\'))no.push('barre oblique inverse (commande psql ou échappement)');
 // PostgreSQL ends the block at the first closing mark it meets, even inside a comment or a text: exactly two marks.
 if(sql.split('$script$').length!==3)return [...no,'le script doit être un seul bloc : do $script$ … $script$;'];
 const read=codeOf(sql);if(!read)return [...no,'commentaire ou texte non fermé'];
 const code=read.code.trim();
 if(!code.toLowerCase().startsWith(OPEN)||!code.endsWith(CLOSE)||code.length<OPEN.length+CLOSE.length)return [...no,'le script doit être un seul bloc : do $script$ … $script$;'];
 const body=code.slice(OPEN.length,-CLOSE.length).toLowerCase();
 if(body.includes('$'))no.push('signe $ dans le bloc');
 if(body.includes('"'))no.push('nom entre guillemets doubles');
 const words=new Set(body.match(/[a-z_][a-z0-9_]*/g)??[]);
 for(const [why,list] of Object.entries(WORDS))for(const w of list)if(words.has(w))no.push(`${why} : ${w}`);
 for(const [why,re] of PATTERNS)if(re.test(body))no.push(why);
 for(const m of sql.matchAll(CODE))if(!/^[a-z0-9_]{1,60}$/.test(m[1]))no.push('message qui pourrait contenir un nom');
 return [...new Set(no)];
}

if(process.argv[1]&&import.meta.url===pathToFileURL(process.argv[1]).href){
 const file=process.argv[2];if(!file){console.error('usage: node scripts/data-script-filter.mjs <file>');process.exit(2)}
 const no=reasons(readFileSync(file,'utf8'));
 if(no.length){console.error('DATA-RUNNER REFUSED: '+no.join(' ; '));process.exit(1)}
 console.log('Script accepté : un seul bloc, aucune modification de structure, aucune suppression.');
}
