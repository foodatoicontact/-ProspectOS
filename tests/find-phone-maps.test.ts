// « Trouver le numéro » (owner decision, 21 Dec. 2026): a Google Maps search link the person opens. Nothing is fetched,
// read or stored by ProspectOS; the query holds the company and its commune only, never a person.
import {test} from 'node:test';
import assert from 'node:assert/strict';
import {readFileSync} from 'node:fs';
import {mapsSearchUrl,FIND_PHONE_TEXT} from '../src/contact/maps.ts';

const read=(p:string)=>readFileSync(new URL(p,import.meta.url),'utf8');

test('builds an encoded Google Maps search on company + commune', ()=>{
 const u=mapsSearchUrl('  Q & P  VOLTAIRE ','Meaux');
 assert.equal(u,'https://www.google.com/maps/search/?api=1&query=Q%20%26%20P%20VOLTAIRE%20Meaux');
 assert.equal(new URL(u!).searchParams.get('query'),'Q & P VOLTAIRE Meaux');
});

test('no commune: company alone; no company: no link', ()=>{
 assert.equal(new URL(mapsSearchUrl('ACME',null)!).searchParams.get('query'),'ACME');
 assert.equal(mapsSearchUrl('',null),null);
 assert.equal(mapsSearchUrl('—','Paris'),null);
 assert.equal(mapsSearchUrl(null,'Paris'),null);
});

test('the module never fetches nor stores anything', ()=>{
 const src=read('../src/contact/maps.ts');
 assert.doesNotMatch(src,/fetch\(|supabase|\.from\(|rpc\(|localStorage|import /);
});

test('the link is on the record block, one tap from the Today card, opened by the person', ()=>{
 const b=read('../src/ui/v2/prospects/WhyCallBlock.tsx');
 assert.match(b,/data-testid="record-find-phone"/);
 assert.match(b,/mapsSearchUrl\(company,city\)/);
 // Owner request (26 Dec. 2026): no link for a company to identify — its name is not handed to the block (no name, no link).
 assert.match(read('../app/page.tsx'),/WhyCallBlock key=\{`whycall:\$\{current\.id\}`\} prospectId=\{current\.id\} api=\{api\} locale=\{locale\} company=\{v2\.isUnidentified\(current\)\?null:current\.name\} city=\{current\.city\}/);
 const t=read('../src/ui/v2/today/TodayV2.tsx');
 // Owner request (27 Dec. 2026, one style for ProspectOS): one main button on the card, « Voir comment la joindre », which opens
 // the record, where « Trouver le numéro » is the main action.
 assert.match(t,/reach:'Voir comment la joindre'/);assert.doesNotMatch(t,/today-find-phone|FIND_PHONE_TEXT/);
 assert.match(b,/href=\{maps\} target="_blank" rel="noreferrer"/);
 // a company not identified yet gets no link
 assert.match(read('../src/ui/v2/today/model.ts'),/maps:identify\?null:mapsSearchUrl\(c\.name,r\.prospects\?\.city\?\?null\)/);
 assert.equal(FIND_PHONE_TEXT.fr.label,'Trouver le numéro');
});

// 21 Dec. 2026: inside a record, `.pos-prec a.pos-btn` forces dark text — a filled green button became dark on green
// (unreadable). The record uses the same light secondary button as the Today card.
// Owner decision (22 Dec. 2026): it is now the record's one main action, so a filled button — with its own text colour
// written after the dark one, which would otherwise make it unreadable again.
test('the record button is the main action, and readable', ()=>{
 assert.match(read('../src/ui/v2/prospects/WhyCallBlock.tsx'),/className="pos-btn pos-btn--primary pos-btn--lg pos-btn--full" href=\{maps\}/);
 // Owner request (27 Dec. 2026, one style for ProspectOS): the links of the record no longer reach its buttons at all (« :not(.pos-btn) »),
 // so a button keeps the colour of its own rule.
 const css=read('../src/ui/v2/prospects/record.css');
 assert.match(css,/\.pos-ui \.pos-prec a:not\(\.pos-btn\)\{color:/);assert.doesNotMatch(css,/\.pos-prec a(?!:not\(\.pos-btn\))[^{]*\{/);
 assert.match(read('../src/ui/v2/foundations.css'),/\.pos-ui \.pos-btn--primary\{background:var\(--pos-accent\);color:var\(--pos-on-accent\)/);
});
