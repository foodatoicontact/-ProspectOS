// Owner request (28 Dec. 2026): the zone chosen on the homepage is taken over by the trial, and someone who leaves before the end finds
// « Votre cible » again, not the former three-step screen. Kept with the account, never in the browser.
import test from 'node:test';
import {strict as assert} from 'node:assert';
import {readFileSync} from 'node:fs';
import {NO_CHOICE,homeChoiceData,homeChoiceFrom,homePlaceFrom,homeZoneOf,homeZoneQuery,homeZoneValue,rememberedChoice,signupChoiceData,withHomeZone} from '../src/onboarding/home-zone.ts';
import {confirmationRedirect} from '../src/domain/auth-ux.ts';
import {MAP_REGIONS} from '../src/home/map-regions.ts';
import {carryZone,hasZone,zoneWords} from '../src/onboarding/cible-step.ts';
const read=(p:string)=>readFileSync(new URL(p,import.meta.url),'utf8');
const place=(s:string)=>homePlaceFrom(s,MAP_REGIONS);

test('every department and every region of the homepage list is taken over, with its words',()=>{
 for(const r of MAP_REGIONS){
  const whole=place(`?zone=${r.slug}`)!;assert.equal(whole.region,r);assert.deepEqual(homeZoneOf(whole)!.departments,r.departments.map(d=>d[0]));assert.ok(r.departments.length<=20,'what a target accepts');
  for(const d of r.departments){const p=place(`?metier=nettoyage&zone=${d[0]}`)!;assert.equal(p.zone,d[0]);assert.deepEqual(homeZoneOf(p)!.departments,[d[0]]);assert.equal(homeZoneValue(p),d[0]);assert.equal(homeZoneQuery(`?zone=${d[0]}`),`?zone=${d[0]}`)}
  assert.equal(homeZoneQuery(`?zone=${homeZoneValue(whole)}`),`?zone=${r.slug}`);
 }
 const z=homeZoneOf(place('?zone=31'))!;assert.equal(z.name,'Haute-Garonne');assert.equal(zoneWords(z),'en Haute-Garonne');assert.ok(hasZone(z));
 assert.deepEqual(carryZone({key:'x'} as {zone?:typeof z|null},z,null).zone,z,'the trade then chosen starts with it');
});
test('anything else in the address is ignored',()=>{
 for(const s of ['','?zone=','?zone=99','?zone=2a','?zone=31&zone=32','?zone=<script>','?zone=../x','?zone=constructor','?zone=__proto__','?departement=31','?zone='+'a'.repeat(500)]){assert.equal(place(s),null,s.slice(0,40));assert.equal(homeZoneOf(place(s)),null)}
 assert.equal(homeZoneQuery('?zone=<script>'),'');assert.equal(withHomeZone('https://prospectos.example/?zone=31','"x"'),'https://prospectos.example/');
});
test('the confirmation e-mail brings both choices back, and nothing else of the address',()=>{
 const o='https://prospectos.example';
 assert.equal(confirmationRedirect(o,'?metier=protection-sociale&zone=31&x=1'),o+'/?metier=protection-sociale&zone=31');
 assert.equal(confirmationRedirect(o,'?zone=occitanie'),o+'/?zone=occitanie');assert.equal(confirmationRedirect(o,'?metier=nettoyage'),o+'/?metier=nettoyage');assert.equal(confirmationRedirect(o,'?x=1'),o+'/');
 assert.equal(withHomeZone('https://prospectos.example/?metier=nettoyage&zone=31#inscription','75'),'https://prospectos.example/?metier=nettoyage&zone=75#inscription');
});
test('kept with the account: the two choices only, checked again when read back, forgotten on request',()=>{
 assert.deepEqual(signupChoiceData('?metier=protection-sociale&zone=31&x=1'),{home_trade:'protection-sociale',home_zone:'31'});assert.deepEqual(signupChoiceData('?x=1'),{},'no choice, nothing written');
 for(const s of ['?metier=protection-sociale&zone=31','?metier=nettoyage','?zone=occitanie','']){const c=homeChoiceFrom(s);assert.deepEqual(rememberedChoice(homeChoiceData(c)),c)}
 for(const bad of [null,undefined,{},{home_trade:3,home_zone:['31']},{home_trade:'<b>',home_zone:'31&metier=x'},{home_trade:null,home_zone:null}])assert.deepEqual(rememberedChoice(bad),NO_CHOICE);
 for(const f of ['../src/onboarding/home-zone.ts','../src/ui/v2/onboarding/HomeTradeStart.tsx','../src/ui/v2/onboarding/WatchSetup.tsx'])assert.doesNotMatch(read(f),/localStorage|sessionStorage|document\.cookie/,f);
});
test('the homepage: a zone chosen in the list or on the map is written, the one shown at first is not',()=>{
 const home=read('../src/ui/v2/home/HomeV2.tsx');
 assert.match(home,/if\(p\)choosePlace\(p\)/);assert.match(home,/onZone=\{z=>choosePlace\(\{region,zone:z\}\)\}/);assert.match(home,/const chosen=homePlaceFrom\(window\.location\.search,MAP_REGIONS\);\n  if\(chosen\)setPlace\(chosen\);/);
 assert.equal(home.match(/setPlace\(/g)!.length,2,'by a choice, or read from the address');
});
test('coming back before the end: the same screen, and « Votre cible » at once when the project exists; only once, « Prospects » stays reachable',()=>{
 const start=read('../src/ui/v2/onboarding/HomeTradeStart.tsx'),setup=read('../src/ui/v2/onboarding/WatchSetup.tsx'),page=read('../app/page.tsx');
 assert.match(start,/named\(HOME_TRADE_PARAM\)\|\|remembered\.trade\?'reading':'none'/);assert.match(start,/if\(!named\(HOME_TRADE_PARAM\)\)\{inAddress\(remembered\.trade\);/,'the address wins over what is remembered');
 assert.match(start,/if\(resume\)\{onStart\(choice\(\)\);return\}/);assert.match(page,/resume=\{!!resumeProject&&!homeStarted\.current\}/);
 assert.match(start,/inAddress\(null\);onForget\(\);setState\('none'\)/,'« Mon métier n’est pas dans la liste » is remembered too');assert.match(page,/onForget=\{\(\)=>keepHomeChoice\(NO_CHOICE\)\}/);
 assert.match(page,/homeChoice\.current=rememberedChoice\(session\.user\.user_metadata\);/);assert.match(page,/if\(c\.trade===was\.trade&&c\.zone===was\.zone\)return;/,'written only when it changes');
 assert.match(setup,/homeZoneOf\(homePlaceFrom\(window\.location\.search,MAP_REGIONS\)\)/);assert.equal(setup.match(/zoneSaved\(\);if\(homeTrade!=='none'\)/g)!.length,2,'a saved target cleans the address');
});
