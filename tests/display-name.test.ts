// « Nom affiché » (owner decision, 6 Dec. 2026): set in the settings, said first in the side navigation; empty → the
// sign-in email. Owner request (27 Dec. 2026, one style): no initials any more, the name itself. Stored in the member's own auth profile — no table, no migration.
import test from 'node:test';
import assert from 'node:assert/strict';
import {readFileSync} from 'node:fs';
import {cleanDisplayName,displayNameFromToken,DISPLAY_NAME_MAX} from '../src/ui/v2/shell/display-name.ts';

const read=(p:string)=>readFileSync(new URL(`../${p}`,import.meta.url),'utf8');
const b64u=(o:unknown)=>Buffer.from(JSON.stringify(o)).toString('base64').replace(/\+/g,'-').replace(/\//g,'_').replace(/=+$/,'');
const jwt=(meta:unknown)=>`${b64u({alg:'HS256'})}.${b64u({sub:'u',user_metadata:meta})}.sig`;

test('read from the session token, cleaned and bounded',()=>{
 assert.equal(displayNameFromToken(jwt({display_name:'  Jean   Dupont '})),'Jean Dupont');
 assert.equal(displayNameFromToken(jwt({display_name:'Zoë'})),'Zoë','UTF-8 kept');
 assert.equal(displayNameFromToken(jwt({})),'');
 assert.equal(displayNameFromToken(jwt({display_name:42})),'');
 assert.equal(displayNameFromToken('not-a-token'),'');
 assert.equal(displayNameFromToken(''),'');
 assert.equal(cleanDisplayName('a\u0000b\nc'),'a b c');
 assert.equal(cleanDisplayName('x'.repeat(200)).length,DISPLAY_NAME_MAX);
});

test('wired: the shell says it, the settings let the member change it, saved to their own auth profile',()=>{
 const shell=read('src/ui/v2/shell/AppShell.tsx');
 assert.match(shell,/const whose=\(a:\{email:string;displayName\?:string\|null\}\)=>a\.displayName\?\.trim\(\)\|\|a\.email;/,'the name first; blank or none → the email');
 assert.match(shell,/<span className="pos-account__name">\{account\.mode==='live'\?whose\(account\):MENU_TEXT\[locale\]\.demo\}<\/span>/);
 assert.doesNotMatch(shell.replace(/^\s*\/\/.*$/gm,''),/initials|__avatar/);
 const page=read('app/page.tsx');const v2=page.slice(page.indexOf(' if(v2){'));
 assert.match(v2,/email:userEmail,displayName:v2\.displayNameFromToken\(token\),/);
 // Owner decision (2026-12-07): « Nom affiché » is in the account settings (the account dialog), not on « Votre cible ».
 assert.doesNotMatch(v2,/<v2\.DisplayNameField /);
 assert.match(read('src/ui/v2/shell/AccountDisplayName.tsx'),/document\.querySelector\('\[role="dialog"\]\[aria-labelledby="account-title"\]'\)/);
 assert.match(v2,/\{mode==='live'&&auth&&<v2\.AccountDisplayName open=\{modal==='account'\} initial=\{v2\.displayNameFromToken\(token\)\} locale=\{locale\} save=\{async n=>\{const \{error\}=await auth\.auth\.updateUser\(\{data:\{display_name:n\}\}\);if\(error\)throw error;await auth\.auth\.refreshSession\(\)\}\}\/>/);
 assert.doesNotMatch(page.slice(0,page.indexOf(' if(v2){')),/display_name|DisplayName/,'the legacy part is untouched');
 const field=read('src/ui/v2/shell/DisplayNameField.tsx');
 assert.match(field,/label:'Nom affiché'/);
 assert.match(field,/maxLength=\{DISPLAY_NAME_MAX\}/);
});
