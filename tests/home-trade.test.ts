// Owner decision (23 Dec. 2026): the trade chosen on the home page follows into the trial, already filled in and editable.
// Only a trade of our list is accepted in the address; everything else is ignored. The default trade is not a choice.
import test from 'node:test';
import {strict as assert} from 'node:assert';
import {readFileSync} from 'node:fs';
import {homeTradeFrom,withHomeTrade,homeTradeQuery} from '../src/onboarding/home-trade.ts';
import {HOME_TRADES} from '../src/ui/v2/home/trades.ts';
import {TABLE} from '../src/onboarding/target-table.ts';
const read=(p:string)=>readFileSync(new URL(p,import.meta.url),'utf8');
const KEYS=TABLE.map(t=>t.key);
const BAD=['','?metier=','?metier=inconnu','?metier=NETTOYAGE','?metier=nettoyage%20','?metier=https://evil.example','?metier=%3Cscript%3Ealert(1)%3C/script%3E',
 '?metier=nettoyage&metier=expert-comptable','?trade=nettoyage','?metier[]=nettoyage','?metier=__proto__','?metier=constructor','?metier='+'a'.repeat(5000)];

test('the address — every trade of the list is accepted, in the home page and in the target screen alike',()=>{
 for(const t of HOME_TRADES){assert.equal(homeTradeFrom(`?metier=${t.key}`,KEYS),t.key);assert.equal(homeTradeFrom(`?lang=fr&metier=${t.key}`,KEYS),t.key)}
});
test('the address — anything that is not a trade of our list is ignored',()=>{
 for(const b of BAD)assert.equal(homeTradeFrom(b,KEYS),null,b.slice(0,60));
});
test('the address — writing the trade changes nothing else, removing it leaves no trace',()=>{
 assert.equal(withHomeTrade('https://prospectos.fr/?lang=fr#inscription','nettoyage'),'https://prospectos.fr/?lang=fr&metier=nettoyage#inscription');
 assert.equal(withHomeTrade('https://prospectos.fr/?metier=nettoyage#inscription','expert-comptable'),'https://prospectos.fr/?metier=expert-comptable#inscription');
 assert.equal(withHomeTrade('https://prospectos.fr/?metier=a&metier=b',null),'https://prospectos.fr/');
 assert.equal(withHomeTrade('https://prospectos.fr/','<script>'),'https://prospectos.fr/');
 assert.equal(homeTradeQuery('?metier=nettoyage&x=1'),'?metier=nettoyage');assert.equal(homeTradeQuery('?x=1'),'');
});
test('the home page — a click on the list is carried, the trade shown by default is not',()=>{
 const home=read('../src/ui/v2/home/HomeV2.tsx');
 assert.match(home,/onChange=\{e=>chooseTrade\(Number\(e\.target\.value\)\)\}/);
 // The address is written by the choice only; on arrival it is read, or cleaned of what is not in the list.
 assert.equal(home.match(/withHomeTrade\(/g)!.length,2);
 assert.match(home,/const chooseTrade=\(i:number\)=>\{setTrade\(i\);window\.history\.replaceState\(window\.history\.state,'',withHomeTrade\(window\.location\.href,HOME_TRADES\[i\]!\.key\)\)\}/);
 assert.match(home,/homeTradeFrom\(window\.location\.search,HOME_TRADES\.map\(t=>t\.key\)\)/);
});
test('the target screen — checked against the server\'s list, editable, a saved target always wins, nothing kept in the browser',()=>{
 const src=read('../src/ui/v2/onboarding/WatchSetup.tsx');
 assert.match(src,/homeTradeFrom\(window\.location\.search,list\.map\(x=>x\.trade_key\)\)/);
 assert.match(src,/if\(!chosen\)\{inAddress\(null\);setHomeTrade\('none'\);return\}/);
 assert.ok(src.includes('Votre métier<select value={pick.trade_key}'));assert.ok(src.includes('Partir plutôt de mon site'));
 assert.ok(src.indexOf('if(!profile){if(homeTrade!==')<src.indexOf('setSavedSiren(profile.client_siren)'),'the saved profile is read first');
 for(const f of ['../src/onboarding/home-trade.ts','../src/ui/v2/onboarding/WatchSetup.tsx','../src/ui/v2/home/HomeV2.tsx'])assert.doesNotMatch(read(f),/localStorage|sessionStorage|document\.cookie/,f);
});
test('the first screen of a new account — the chosen trade first, nothing created before the click, the usual screen otherwise',()=>{
 const src=read('../src/ui/v2/onboarding/HomeTradeStart.tsx'),page=read('../app/page.tsx');
 assert.match(src,/if\(state==='none'\)return <>\{children\}<\/>;/);
 assert.match(src,/const chosen=homeTradeFrom\(window\.location\.search,list\.map\(t=>t\.trade_key\)\);\n   if\(!chosen\)inAddress\(null\);if\(!place\(\)\)\{zoneInAddress\(null\);if\(!chosen\)\{setState\('none'\);return\}\}/);
 assert.equal(src.match(/api\(/g)!.length,1,'one read, no write');assert.match(src,/api\('onboarding\/trades'\)/);
 // Owner request (28 Dec. 2026): the button, and the return of someone whose project exists already (tests/home-zone.test.ts).
 assert.equal(src.match(/onStart\(/g)!.length,2,'only the button starts, or the return');assert.match(src,/disabled=\{busy\|\|!key\} onClick=\{\(\)=>onStart\(choice\(\)\)\}>Continuer</);
 assert.doesNotMatch(src,/localStorage|sessionStorage|document\.cookie/);
 // The same project is reused, never a second one; then « Votre cible ».
 assert.match(page,/onStart=\{c=>\{homeStarted\.current=true;keepHomeChoice\(c\);work\(async\(\)=>\{const id=resumeProject\?\.id\?\?await quickApi\.createProject\('Mon projet',''\);await quickApi\.manual\(id,null\)\}\)\}\}/);
});
