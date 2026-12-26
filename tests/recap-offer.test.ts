// The morning recap after « C'est bon » (owner decision, 7 Dec. 2026): the redirection to Aujourd'hui hid the recap toggle
// of « Votre cible ». Aujourd'hui shows ONCE, right after the confirmation, « Votre cible est enregistrée. Recevez chaque
// matin les nouvelles entreprises à contacter autour de vous. » with « Activer le récap du matin » and « Plus tard ».
// « Plus tard » only hides the card; the setting stays in the account settings.
import test from 'node:test';
import assert from 'node:assert/strict';
import {readFileSync} from 'node:fs';
import {markTargetConfirmed,takeTargetConfirmed,offerable,RECAP_OFFER_TEXT} from '../src/ui/v2/today/recap-offer.ts';

const read=(p:string)=>readFileSync(new URL(p,import.meta.url),'utf8');

test('once: the confirmation marks the project, Aujourd\'hui takes the mark a single time',()=>{
 assert.equal(takeTargetConfirmed('p1'),false,'no confirmation, no offer');
 markTargetConfirmed('p1');
 assert.equal(takeTargetConfirmed('p2'),false,'another project');
 assert.equal(takeTargetConfirmed('p1'),true);
 assert.equal(takeTargetConfirmed('p1'),false,'never again on a later visit');
});

test('the words, exactly as decided',()=>{
 const t=RECAP_OFFER_TEXT.fr;
 assert.equal(`${t.title} ${t.body}`,'Votre cible est enregistrée. Recevez chaque matin les nouvelles entreprises à contacter autour de vous.');
 assert.equal(t.activate,'Activer le récap du matin');assert.equal(t.later,'Plus tard');
});

test('offered only when it can be kept: the server can send it and the member has not turned it on',()=>{
 assert.equal(offerable({available:true,enabled:false}),true);
 assert.equal(offerable({available:true,enabled:true}),false);
 assert.equal(offerable({available:false,enabled:false}),false);
 assert.equal(offerable(null),false);
});

test('wiring: « C\'est bon » marks before going to Aujourd\'hui; Aujourd\'hui shows the card once; « Plus tard » writes nothing',()=>{
 // Third review (26 Dec. 2026): marked in any case; the screen only moves on if the person is still on it.
 assert.match(read('../src/ui/v2/onboarding/WatchSetup.tsx'),/markTargetConfirmed\(projectId\);if\(!live\(\)\)return;setSaved\(true\);setEditing\(false\);onConfirmed\?\.\(\)\}\);/);
 const today=read('../src/ui/v2/today/TodayV2.tsx');
 assert.match(today,/const \[offer,setOffer\]=useState\(\(\)=>takeTargetConfirmed\(projectId\)\);/);
 assert.match(today,/\{offer&&<RecapOffer api=\{api\} locale=\{locale\} onClose=\{\(\)=>setOffer\(false\)\}\/>\}/);
 assert.match(today,/\{\(note\|\|\(!offer&&notice\)\)&&/,'« Votre cible est enregistrée » is not said twice');
 const card=read('../src/ui/v2/today/RecapOffer.tsx');
 assert.equal((card.match(/api\('account\/morning-digest','POST'/g)??[]).length,1);
 assert.match(card,/api\('account\/morning-digest','POST',\{enabled:true\}\)/,'only « Activer » writes, through the consent route');
 assert.match(card,/<button type="button" className="pos-recap-offer__later" onClick=\{onClose\}>\{t\.later\}<\/button>/,'« Plus tard » only closes');
});

test('the setting stays in the account settings, through the same toggle',()=>{
 const v2=read('../app/page.tsx').slice(read('../app/page.tsx').indexOf(' if(v2){'));
 assert.match(v2,/\{mode==='live'&&auth&&<v2\.AccountMorningDigest open=\{modal==='account'\} api=\{api\} locale=\{locale\}\/>\}/);
 const portal=read('../src/ui/v2/shell/AccountMorningDigest.tsx');
 assert.match(portal,/document\.querySelector\('\[role="dialog"\]\[aria-labelledby="account-title"\]'\)/);
 assert.match(portal,/return createPortal\(<MorningDigestToggle api=\{api\} locale=\{locale\}\/>,host\);/);
});
