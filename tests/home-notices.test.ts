// The live map of the homepage (owner decision, 21 Dec. 2026): counts of official notices per commune and day, read in our own
// table. Pins what the public route may show (counts only), the window, the recorded figures and the match with the outlines.
import test from 'node:test';
import assert from 'node:assert/strict';
import {readFileSync} from 'node:fs';
import {MAP_DAYS,MIN_LIVE_NOTICES,buildNotices,collectNotices,dayBefore,isLive,sumNotices,totalNotices,townKey,type NoticeRow,type NoticesPayload} from '../src/home/notices-map.ts';

const read=(p:string)=>readFileSync(new URL(`../${p}`,import.meta.url),'utf8');
const row=(commune:string,published_on:string,kind='CREATION',department='77'):NoticeRow=>({department,commune,kind,published_on});
const recorded=JSON.parse(read('src/home/notices-recorded.json')) as NoticesPayload;
const outlines=JSON.parse(read('public/geo/communes-idf.json')) as {source:string;towns:[string,string,number,number,number,number,string][]};

test('communes — the notice and the outline meet under one name',()=>{
 assert.equal(townKey('77','MEAUX CEDEX'),townKey('77','Meaux'));assert.equal(townKey('93','Saint-Ouen-sur-Seine'),townKey('93','ST OUEN'));
 assert.equal(townKey('91','Évry-Courcouronnes'),townKey('91','EVRY'));assert.equal(townKey('75','Paris 11e Arrondissement'),'75|paris');
 assert.equal(townKey('78','Le Vésinet'),townKey('78','LE VESINET'));assert.notEqual(townKey('77','Meaux'),townKey('78','Meaux'));
});
test('window — 30 days ending on the last notice read; other regions, kinds and unknown communes left out',()=>{
 const p=buildNotices([row('Meaux','2026-12-20'),row('Meaux','2026-12-20'),row('Meaux','2026-12-20','VENTE_FONDS'),row('Melun','2026-11-21'),row('Melun','2026-11-20'),
  row('Lyon','2026-12-20','CREATION','69'),row('Meaux','2026-12-20','RADIATION'),{...row('x','2026-12-20'),commune:null}],'live')!;
 assert.equal(p.to,'2026-12-20');assert.equal(p.days,MAP_DAYS);assert.equal(dayBefore(p.to,MAP_DAYS-1),'2026-11-21');
 assert.deepEqual(p.towns,{'77|meaux':[29,0,1,29,1,2],'77|melun':[0,1,1]});
 assert.equal(totalNotices(p),4);assert.equal(sumNotices(p.towns['77|meaux']!,29,29,1),2);assert.equal(sumNotices(p.towns['77|meaux']!,0,28),0);
 assert.equal(buildNotices([],'live'),null);
});
test('reading — page after page, stops at the first short page, never without end',async()=>{
 const calls:[string,number,number][]=[];
 const p=await collectNotices(async(since,from,to)=>{calls.push([since,from,to]);return Array.from({length:from===0?1000:200},()=>row('Meaux','2026-12-20'))},'2026-12-21');
 assert.deepEqual(calls,[['2026-11-17',0,999],['2026-11-17',1000,1999]]);assert.equal(totalNotices(p!),1200);assert.ok(isLive(p));
 let n=0;await collectNotices(async()=>{n++;return Array.from({length:1000},()=>row('Meaux','2026-12-20'))},'2026-12-21');assert.equal(n,30,'bounded');
 assert.ok(!isLive(null));assert.ok(!isLive(buildNotices([row('Meaux','2026-12-20')],'live')),`under ${MIN_LIVE_NOTICES} notices the base has no real collection`);
});
test('recorded figures — dated, whole month, and nearly every notice finds its commune on the map',()=>{
 assert.equal(recorded.source,'recorded');assert.match(recorded.to,/^\d{4}-\d{2}-\d{2}$/);assert.equal(recorded.days,MAP_DAYS);assert.ok(isLive(recorded));
 const keys=new Set(outlines.towns.map(t=>townKey(t[0].slice(0,2),t[1])));let lost=0;
 for(const [k,e] of Object.entries(recorded.towns)){assert.equal(e.length%3,0);if(!keys.has(k))lost+=sumNotices(e,0,MAP_DAYS-1)}
 assert.ok(lost/totalNotices(recorded)<.02,`${lost} notices without an outline`);
 assert.match(outlines.source,/IGN/);assert.equal(outlines.towns.length,1276);assert.equal(new Set(outlines.towns.map(t=>t[0])).size,1276);
});
test('what goes out — counts per commune only: no company, SIREN, address or person, from our table alone',()=>{
 assert.deepEqual(Object.keys(recorded).sort(),['days','source','to','towns']);
 for(const [k,e] of Object.entries(recorded.towns)){assert.match(k,/^\d{2}\|[a-z ]+$/);assert.ok(e.every(Number.isInteger))}
 const server=read('src/server/home-notices.ts'),route=read('app/api/public/carte/route.ts');
 // Owner decision (26 Dec. 2026, the map by region): the postal code is read too, only to tell the department; it never goes out.
 assert.match(server,/\.from\('public_events'\)\.select\('department,commune,kind,published_on,postal_code'\)/,'five columns');
 assert.match(server,/\.eq\('status','ACTIVE'\)/,'cancelled and corrected notices are not counted, as everywhere in the product');
 assert.doesNotMatch(server+route,/fetch\(|siren|address|\.insert|\.update|\.upsert|\.rpc\(/i,'no outside call, no write');
 assert.match(server,/revalidate:3600/);assert.match(server,/catch\{return RECORDED\}/,'the page always has figures');
 assert.match(route,/export async function GET\(\)/);assert.doesNotMatch(route,/POST|request|searchParams/,'nothing to pass, nothing to abuse');
 assert.match(route,/s-maxage=3600, stale-while-revalidate=86400/);assert.match(route,/'s-maxage=300'/,'recorded figures leave the edge quickly');
});

// Owner decision (22 Dec. 2026): the map opens on a representative commune, never a near-empty one.
test('home map: the opening commune has at least 10 notices over the period shown; figures untouched; fallback the busiest',async()=>{
 const {showcaseTown,SHOWCASE_MIN,sumNotices}=await import('../src/home/notices-map.ts');
 assert.equal(SHOWCASE_MIN,10);
 const T=(code:string,events:number[])=>({code,events});
 const towns=[T('a',[29,2,1,28,0,1]),T('b',[29,2,6,25,1,5]),T('c',[29,2,12]),T('d',[10,2,40,29,0,3])];
 for(const r of [0,0.3,0.6,0.999]){const t=showcaseTown(towns,23,29,()=>r)!;assert.ok(sumNotices(t.events,23,29)>=10,`${t.code} has 10+ on the period`)}
 assert.deepEqual(new Set([0,0.5,0.99].map(r=>showcaseTown(towns,23,29,()=>r)!.code)),new Set(['b','c']),'drawn among all those over the threshold');
 assert.equal(showcaseTown([T('a',[29,2,1]),T('d',[10,2,40,29,0,3])],23,29,()=>0)!.code,'d','none over 10: the busiest of the period, not of the window');
 assert.equal(showcaseTown([],0,29),null);
 assert.deepEqual(towns.map(t=>t.events.join()),['29,2,1,28,0,1','29,2,6,25,1,5','29,2,12','10,2,40,29,0,3'],'no figure changed');
});
test('home map: the card no longer opens on a fixed commune; a commune picked by the visitor keeps its own figures',()=>{
 const s=readFileSync('src/ui/v2/home/NoticesMap.tsx','utf8');
 assert.doesNotMatch(s,/FIRST=|91228/);assert.match(s,/setChosen\(showcaseTown\(t,last-6,last\)\)/);
 assert.match(s,/onPick:t=>\{setChosen\(t\);m\.select\(t,true\)\}/,'a click shows that commune, whatever its figures');
});
