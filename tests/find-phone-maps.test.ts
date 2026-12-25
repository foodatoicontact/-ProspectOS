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

// Owner decision (22 Dec. 2026): on the record the link left « Pourquoi l'appeler » for « Joindre le décideur », right under
// it, beside the number and the person to ask for.
test('the link is on the record block and on the Today card, opened by the person', ()=>{
 const b=read('../src/ui/v2/prospects/ContactSheet.tsx');
 assert.doesNotMatch(read('../src/ui/v2/prospects/WhyCallBlock.tsx'),/mapsSearchUrl/,'one link, not two');
 assert.match(b,/data-testid="record-find-phone"/);
 assert.match(b,/mapsSearchUrl\(company,city\)/);
 assert.match(read('../app/page.tsx'),/<v2\.ContactSheet key=\{`contact:\$\{current\.id\}`\}[^>]*company=\{current\.name\} city=\{current\.city\}\/>/);
 const t=read('../src/ui/v2/today/TodayV2.tsx');
 assert.match(t,/data-testid="today-find-phone"/);
 assert.match(t,/target="_blank" rel="noreferrer"/);
 // a company not identified yet gets no link
 assert.match(read('../src/ui/v2/today/model.ts'),/maps:identify\?null:mapsSearchUrl\(c\.name,r\.prospects\?\.city\?\?null\)/);
 assert.equal(FIND_PHONE_TEXT.fr.label,'Trouver le numéro');
});

// 21 Dec. 2026: inside a record, `.pos-prec a.pos-btn` forces dark text — a filled green button became dark on green
// (unreadable). 22 Dec. 2026: the link is a quiet button (dark text on white is right); a filled link takes the colour made
// for it, its contrast is computed in tests/ui-v2-app-palette.test.ts.
test('the record button is readable: quiet for the map, the right text colour on a filled one', ()=>{
 assert.match(read('../src/ui/v2/prospects/ContactSheet.tsx'),/className="pos-btn pos-btn--quiet pos-btn--md" href=\{maps\}/);
 assert.match(read('../src/ui/v2/prospects/prospects.css'),/\.pos-ui \.pos-prec a\.pos-btn--contact\{color:var\(--pos-on-action-contact\)\}/);
});
