// Owner decision (13 Dec. 2026): the client-facing Today status is « à confirmer », never « à vérifier » — the cards already
// say « Vérifiée dans les registres officiels », and one word must not mean two things. The cockpit's internal labels
// are not touched.
import test from 'node:test';
import assert from 'node:assert/strict';
import {readFileSync} from 'node:fs';
import {todaySummary} from '../src/i18n/format.ts';
import {HOME_COPY} from '../src/ui/v2/home/copy.ts';
const read=(p:string)=>readFileSync(new URL(`../${p}`,import.meta.url),'utf8');

test('Today: the heading, the count and the summary say « à confirmer »', ()=>{
 const ui=read('src/ui/v2/today/TodayV2.tsx');
 // Owner request (27 Dec. 2026, one style for ProspectOS): no chip nor badge any more, one heading above these companies.
 assert.match(ui,/toConfirm:n=>n===1\?'1 entreprise à confirmer':`\$\{n\} entreprises à confirmer`/);
 assert.match(ui,/<h3>\{t\.toConfirm\(toConfirm\.length\)\}<\/h3>/);
 assert.doesNotMatch(ui.replace(/^\s*\/\/.*$/gm,''),/verify:'à vérifier'|entreprises? à vérifier/);
 assert.deepEqual(todaySummary('fr',{contact:0,verify:2,watched:0}),['Aucune entreprise à contacter aujourd’hui.','2 entreprises sont à confirmer.']);
});

test('the public home page describes Today with the same word', ()=>{
 // Owner decision (21 Dec. 2026): the homepage no longer lists Today's statuses; if it names one again, it is this word.
 const fr=JSON.stringify((HOME_COPY as any).fr);
 assert.doesNotMatch(fr,/une à vérifier|à contacter, à vérifier|verify":"à vérifier/);
});

test('the cockpit keeps its own labels', ()=>{
 assert.doesNotMatch(read('src/cockpit/api.ts'),/à confirmer/);
});
