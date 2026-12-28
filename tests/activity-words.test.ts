// Owner request (27 Dec. 2026): « Activités en mots simples : « Restaurant » au lieu de « Restauration traditionnelle »… une seule
// table de correspondance pour les activités les plus fréquentes, et garde le nom officiel dans la fiche. Sans correspondance
// sûre, garde le nom officiel. »
import test from 'node:test';
import assert from 'node:assert/strict';
import {readFileSync} from 'node:fs';
import {ACTIVITY_WORDS,activityWord} from '../src/domain/activity-words.ts';
import {NAF_LABELS,nafLabel} from '../src/domain/naf-labels.ts';
import {v2CardOf} from '../src/ui/v2/today/model.ts';
import {cardOf} from '../src/nba/today.ts';
import {EXAMPLE_ROWS} from '../src/ui/v2/today/fixture.ts';

test('the owner’s three words, and the official name without a sure match',()=>{
 assert.equal(activityWord('56.10A'),'Restaurant');assert.equal(activityWord('45.20A'),'Garage');assert.equal(activityWord('55.10Z'),'Hôtel');
 assert.equal(activityWord('47.78C'),nafLabel('47.78C'));assert.ok(nafLabel('47.78C'));
 for(const none of ['99.99Z','',null,undefined])assert.equal(activityWord(none),null);
 assert.equal(activityWord('constructor'),null,'only the codes of the table');
});
test('the table — real codes, short words, never the official label again, no forbidden word',()=>{
 const list=Object.entries(ACTIVITY_WORDS);assert.ok(list.length>=90,String(list.length));
 for(const [code,word] of list){
  assert.ok(Object.hasOwn(NAF_LABELS,code),`${code}: not an activity code`);
  assert.ok(word.length<=40&&word.length<=NAF_LABELS[code as keyof typeof NAF_LABELS]!.length+4,`${code}: ${word}`);assert.match(word,/^[A-ZÉÈ]/,word);
  assert.notEqual(word,nafLabel(code),`${code}: same as the official label, useless`);
  assert.doesNotMatch(word,/déménag|fusion|établissement|—|n\.c\.a|spécialisé|commerce/i,word);
 }
});
test('« Restaurant, Lyon 3e » — on its own line, without a comma left alone; the record keeps the official name',()=>{
 const detail=Object.fromEntries(EXAMPLE_ROWS.map(r=>[r.id,v2CardOf(cardOf(r),r,'fr').detail]));
 assert.deepEqual([detail.e1,detail.e2,detail.e3,detail.e4],['Restaurant, Lyon 3e','Garage, Villeurbanne','Hôtel, de Lyon 3e à Annecy (74)','Boulangerie, Valence']);
 // Nothing known about the activity: the place alone, with a capital; nothing known at all: no line.
 const bare={...EXAMPLE_ROWS[2]!,lead:{...EXAMPLE_ROWS[2]!.lead!,naf:null}};assert.equal(v2CardOf(cardOf(bare),bare,'fr').detail,'De Lyon 3e à Annecy (74)');
 const read=(p:string)=>readFileSync(new URL(`../${p}`,import.meta.url),'utf8');
 assert.doesNotMatch(read('src/ui/v2/today/TodayV2.tsx'),/, \{c\.fresh/);
 assert.match(read('src/whycall/api.ts'),/activity:l\.activity/);assert.doesNotMatch(read('src/whycall/api.ts'),/activity-words/,'the record says the official name');
 // One table: nobody else writes its own.
 assert.match(read('src/ui/v2/today/model.ts'),/activityWord\(r\.lead\?\.naf\)/);
});
