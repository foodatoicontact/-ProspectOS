// Owner decision (27 Dec. 2026): a page read on the web is limited in size and quantity before it is analysed.
import test from 'node:test';
import assert from 'node:assert/strict';
import {readFileSync,readdirSync} from 'node:fs';
import {boundedPage,loadPage,PAGE_LIMITS} from '../src/discovery/bounded-page.ts';
import {ObservationService} from '../src/discovery/observations.ts';
import {webPresenceObservations} from '../src/discovery/strategies/web-presence.ts';
import {extractPageItems} from '../src/signals/extract.ts';

const PAGE='<!DOCTYPE html>\n<html lang="fr"><head><meta charset="utf-8"><title>Martin & fils : plomberie</title><style>h1>a{color:red}</style><script type="application/ld+json">{"@type":"JobPosting","title":"Plombier <b>H/F</b>"}</script></head>'+
 '<body><header><h1 title="a > b">Plomberie <em>Martin</em></h1><p>Depuis 1998<br/>à Toulouse</p></header><!-- <h1>non</h1> --><nav><ul><li><a href="/services">Services</a></li><li><a href="/contact">Contact</a></li></ul></nav>'+
 '<table><tbody><tr><td>Lundi</td><td>8 h</td></tr></tbody></table><svg viewBox="0 0 1 1"><path d="M0 0"></path></svg><textarea><b>non lu</b></textarea><footer>© 2026 Martin</footer></body></html>';
test('an ordinary page comes out exactly as it came in',()=>{assert.equal(boundedPage(PAGE),PAGE)});
test('a carelessly written page says the same thing',()=>{
 const said=(h:string)=>loadPage(h)('body').text().replace(/\s+/g,' ').trim();
 for(const [html,text] of [['<ul><li>a<li>b<li>c</ul>d','abcd'],['<p>a<p>b<div>c</div>','abc'],['<dl><dt>a<dd>b<dt>c</dl>','abc'],['<table><tr><td>a<td>b<tr><td>c</table>','abc'],['prix < 10 € et > 5 €','prix < 10 € et > 5 €'],
  ['<b>a<i>b</b>c','abc'],['a</div></span>b','ab'],['<select><option>a<option>b</select>','ab'],['<p>a</p>b<!-- jamais fini','ab'],
  ['<!--><p>a</p><!--->b<!-- x --!>c','abc'],['<script><!-- "<script>" --></script><p>a','a'],['<script><!-- "<script></script>" //--></script><p>a','a'],['<script><!--></script><p>a','a'],['<div><constructor>a</constructor><toString>b</toString></div>c','abc'],['<table><tr><td>a<div>b</td></tr></table>c','abc']] as const)assert.equal(said(html),text,html);
 // A long list whose items are never closed is read to its end.
 const long=loadPage('<ul>'+Array.from({length:3000},(_,i)=>`<li><p>n${i} <a href="/p${i}">lien</a>`).join('')+'</ul><h2>Fin</h2>');
 assert.equal(long('a[href]').length,3000);assert.equal(long('h2').text(),'Fin');
 assert.equal(loadPage('<p>a\ude00b\ud83d</p><p>\ud83d\ude00</p>')('body').text(),'a\ufffdb\ufffd\ud83d\ude00');
 assert.equal(loadPage('a</br>b')('br').length,1);assert.equal(loadPage('<svg><title/><path/></svg><h1>Oui</h1>')('h1').text(),'Oui');
});
test('the limits: characters, tags, depth, and the length of one tag',()=>{
 assert.deepEqual({...PAGE_LIMITS},{chars:500_000,depth:100,tags:25_000,tag:20_000});
 const small={chars:1000,depth:3,tags:5,tag:30};
 assert.equal(boundedPage('a'.repeat(5000),small).length,1000);
 assert.equal(boundedPage('<i>1<b>2<u>3<s>4<em>5',{...small,tags:99}),'<i>1<b>2<u>3</u><s>4</s><em>5</em></b></i>','too deep: the innermost is closed, the words stay');
 assert.equal(loadPage('<span>'.repeat(20)+'<a href="/a">a</a><a href="/b">b</a>',{...small,tags:99})('a[href]').length,2,'and the links');
 assert.equal(boundedPage('<br>1<br>2<br>3<br>4<br>5<br>6<br>7',small),'<br>1<br>2<br>3<br>4<br>5');
 assert.equal(boundedPage(`<a title="${'x'.repeat(50)}">mot</a>`,small),'<a>mot</a>');
});
test('every reader works within the same limits',()=>{
 const html=`<title>Martin</title>${'<div>'.repeat(300)}<h1>Plomberie Martin</h1>`;
 let deep=0;const q:[{children?:unknown[]},number][]=[[loadPage(html).root()[0] as never,0]];while(q.length){const [n,d]=q.pop()!;deep=Math.max(deep,d);for(const c of n.children??[])q.push([c as never,d+1])}
 assert.ok(deep<=2*PAGE_LIMITS.depth,`${deep}`);
 assert.ok(new ObservationService().extract(html,'https://a.fr/',[{key:'k',label:'K',weight:1} as never]).length>0);
 assert.deepEqual(extractPageItems(html,{careersPage:true,now:new Date('2026-12-27')}),[]);assert.ok(Array.isArray(webPresenceObservations([{url:'https://a.fr/',html}] as never,'official_website')));
});
test('no page reaches the parser another way',()=>{
 const files=(readdirSync(new URL('../src',import.meta.url),{recursive:true}) as string[]).filter(f=>/\.tsx?$/.test(f));assert.ok(files.length>100);
 for(const f of files){const s=readFileSync(new URL(`../src/${f}`,import.meta.url),'utf8');if(f.replaceAll('\\','/')!=='discovery/bounded-page.ts')assert.doesNotMatch(s.replace(/import type \{[^}]*\} from 'cheerio';?/g,''),/['"](?:cheerio|parse5|htmlparser2|jsdom)(?:\/[^'"]*)?['"]/,f)}
});
