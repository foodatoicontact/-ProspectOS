// The region chosen on the homepage map (owner decision, 26 Dec. 2026): the regions open to sale can be chosen and have their
// map; every other one says « Bientôt » and leads to the request form. One list of open regions for the whole product.
import test from 'node:test';
import assert from 'node:assert/strict';
import {gzipSync} from 'node:zlib';
import {readFileSync} from 'node:fs';
import {SALE_OPEN_REGIONS} from '../src/domain/sale-regions.ts';
import * as pages from '../src/domain/company-creations.ts';
import {HOME_REGION,MAP_REGIONS,mapRegion,openMapRegion,regionOpen} from '../src/home/map-regions.ts';
import {MAP_DAYS,MAP_DEPARTMENTS,buildNotices,isLive,minLive,sumNotices,totalNotices,townKey,type NoticesPayload} from '../src/home/notices-map.ts';
import {inZone,wholeOf,zoneChoice,zoneGroups,zoneName,zoneValue} from '../src/ui/v2/home/zones.ts';
import {noticesOf} from '../src/ui/v2/home/map-canvas.ts';
import {HOME_COPY} from '../src/ui/v2/home/copy.ts';

const read=(p:string)=>readFileSync(new URL(`../${p}`,import.meta.url),'utf8');
const recorded:Record<string,NoticesPayload>={...JSON.parse(read('src/home/notices-recorded-regions.json')),'ile-de-france':JSON.parse(read('src/home/notices-recorded.json'))};
const words=(l:'fr'|'en')=>HOME_COPY[l].hero;

test('regions — the thirteen of metropolitan France, word for word those of the public pages; the open ones from one list',()=>{
 assert.equal(pages.SALE_OPEN_REGIONS,SALE_OPEN_REGIONS,'the same list, not a copy');
 assert.deepEqual(MAP_REGIONS.map(r=>[r.slug,r.name,r.in,r.departments.map(d=>[...d])]),pages.CREATIONS_REGIONS.map(r=>[r.slug,r.name,r.in,r.departments.map(d=>[d.code,d.name,d.in])]));
 assert.equal(MAP_REGIONS.length,13);assert.deepEqual(MAP_REGIONS.filter(regionOpen).map(r=>r.name).sort(),[...SALE_OPEN_REGIONS].sort());
 assert.deepEqual(HOME_REGION.departments.map(d=>d[0]),[...MAP_DEPARTMENTS]);
 for(const r of MAP_REGIONS)assert.match(r.all,new RegExp(`^(Toute la |Toute l’|Tout le |Tous les )${r.name}$`));
 for(const f of ['src/home/map-regions.ts','src/ui/v2/home/HomeV2.tsx','src/ui/v2/home/NoticesMap.tsx','src/ui/v2/home/zones.ts'])assert.doesNotMatch(read(f),/SALE_OPEN_REGIONS\s*[:=]/,`${f}: no copy of the list`);
});
test('every region is ready to open: its outlines, its recorded month, and nearly every notice finds its commune',()=>{
 for(const r of MAP_REGIONS){
  const raw=read(`public${r.outlines}`),o=JSON.parse(raw) as {source:string;towns:[string,string,number,number,number,number,string][]};const codes=new Set(r.departments.map(d=>d[0]));
  assert.match(o.source,/IGN/);assert.equal(new Set(o.towns.map(t=>t[0])).size,o.towns.length,r.slug);
  assert.deepEqual([...new Set(o.towns.map(t=>t[0].slice(0,2)))].sort(),[...codes].sort(),`${r.slug}: all its departments, none of a neighbour`);
  for(const t of o.towns)assert.ok(t[2]>=0&&t[3]>=0&&t[4]<=5001&&t[5]<=5001&&t[2]<=t[4]&&t[3]<=t[5],`${r.slug} ${t[1]}`);
  assert.ok(gzipSync(raw).length<205_000,`${r.slug}: fetched only when chosen, under 205 kB compressed`);
  const p=recorded[r.slug]!;assert.equal(p.source,'recorded');assert.equal(p.days,MAP_DAYS);assert.deepEqual(Object.keys(p).sort(),['days','source','to','towns']);assert.ok(isLive(p,minLive(p)));
  const drawn=[...noticesOf(o.towns,p.towns).values()].reduce((n,e)=>n+sumNotices(e,0,MAP_DAYS-1),0),lost=totalNotices(p)-drawn;
  for(const [k,e] of Object.entries(p.towns)){assert.match(k,/^(\d{2}|2[AB])\|[a-z ]+$/);assert.ok(codes.has(k.slice(0,2)));assert.ok(e.every(Number.isInteger)&&e.length%3===0)}
  assert.ok(lost>=0&&lost/totalNotices(p)<.04,`${r.slug}: ${lost} of ${totalNotices(p)} without an outline`);
 }
});
test('one list for the whole choice: the region shown, the other open regions, then « Bientôt »',()=>{
 const g=zoneGroups(HOME_REGION,'fr',words('fr'));assert.deepEqual(g.map(x=>x.label),['Île-de-France','Autres régions','Bientôt']);
 assert.equal(g[0]!.options[0]!.label,'Toute l’Île-de-France');assert.equal(g[0]!.options.length,9);assert.deepEqual(g[0]!.options[1],{value:'75',label:'Paris (75)'});
 assert.deepEqual(g[1]!.options.map(o=>o.label).sort(),SALE_OPEN_REGIONS.filter(n=>n!=='Île-de-France').sort());assert.equal(g[2]!.options.length,13-SALE_OPEN_REGIONS.length);
 const nor=mapRegion('normandie')!;assert.equal(zoneGroups(nor,'fr',words('fr'))[0]!.options[0]!.label,'Toute la Normandie');assert.ok(zoneGroups(nor,'fr',words('fr'))[1]!.options.some(o=>o.label==='Île-de-France'),'the way back');
 // Every region once, whatever is shown; the value shown is always one of the list.
 for(const r of MAP_REGIONS)for(const l of ['fr','en'] as const){const all=zoneGroups(r,l,words(l)).flatMap(x=>x.options.map(o=>o.value));assert.equal(new Set(all).size,all.length);assert.equal(all.filter(v=>v.startsWith('region:')).length,13);assert.ok(all.includes(zoneValue(r,'')))}
 assert.deepEqual(zoneChoice('region:normandie',HOME_REGION),{region:nor,zone:''});assert.deepEqual(zoneChoice('14',nor),{region:nor,zone:'14'});
 for(const v of ['14','region:nulle-part','','x'])assert.equal(zoneChoice(v,HOME_REGION),null,v);
 assert.equal(zoneName(nor,'14'),'Calvados');assert.equal(zoneName(nor,''),'Normandie');assert.equal(inZone(nor,'14','fr'),'dans le Calvados');assert.equal(inZone(nor,'','fr'),'en Normandie');assert.equal(inZone(nor,'','en'),'in Normandie');
 assert.equal(wholeOf(nor,'en'),'All of Normandie');
});
test('« Bientôt »: said in the validated words, a request instead of a map, never a figure nor a price',()=>{
 const c=HOME_COPY.fr.soon,hdf=mapRegion('hauts-de-france')!;assert.equal(regionOpen(hdf),false);
 assert.equal(`${c.title(inZone(hdf,'','fr'))}. ${c.body}`,'Bientôt dans les Hauts-de-France. Laissez votre demande, vous serez prévenu à l’ouverture.');assert.equal(c.ask,'Être prévenu');
 const home=read('src/ui/v2/home/HomeV2.tsx'),card=home.slice(home.indexOf('data-testid="home-soon"'),home.indexOf(':near&&<NoticesMap'));
 assert.match(card,/href=\{demoHref\(''\)\}>\{copy\.soon\.ask\}/);assert.doesNotMatch(card,/count|zoneCounts|euros|eur/);
 // No figure asked for a region that is not open, neither by the page nor by the server.
 const hook=read('src/ui/v2/home/use-notices.ts');assert.match(hook,/if\(!open\|\|had\)\{if\(had\)/);assert.match(hook,/return !open\?SOON:n\.slug===region\.slug\?n\.notices:LOADING;/,'nor the figures of the region just left');
 assert.equal(openMapRegion('hauts-de-france'),null);assert.equal(openMapRegion('normandie')?.name,'Normandie');for(const x of ['','NORMANDIE','normandie/','../x','ile-de-france,normandie'])assert.equal(openMapRegion(x),null,x);
});
test('the route of a region: a closed list, the same four columns, the same caches',()=>{
 const route=read('app/api/public/carte/[region]/route.ts'),server=read('src/server/home-notices.ts');
 assert.match(route,/regionNotices\(\(await params\)\.region,today\)/);assert.match(route,/status:404/);assert.match(route,/s-maxage=3600, stale-while-revalidate=86400/);assert.doesNotMatch(route,/POST|searchParams|\.from\(|fetch\(/);
 assert.match(server,/const region=openMapRegion\(slug\);if\(!region\)return null;/,'checked before anything is read');assert.match(server,/region\.departments\.map\(d=>d\[0\]\)/);assert.match(server,/catch\{return own\}/);
 assert.equal((server.match(/\.select\(/g)??[]).length,1);
});
test('live figures: a region of the same size as usual, else its recorded month; Île-de-France keeps its own threshold',()=>{
 assert.equal(minLive(recorded['ile-de-france']!),1000);assert.equal(minLive(recorded.normandie!),Math.round(totalNotices(recorded.normandie!)/7));
 const row=(department:string,commune:string)=>({department,commune,kind:'CREATION',published_on:'2026-12-24'});
 assert.deepEqual(Object.keys(buildNotices([row('14','CAEN'),row('75','Paris'),row('2A','Ajaccio')],'live',['14'])!.towns),['14|caen']);
 assert.equal(townKey('69','Lyon 3e Arrondissement'),'69|lyon');assert.equal(townKey('69','LYON'),'69|lyon');assert.equal(townKey('13','Marseille 1er Arrondissement'),'13|marseille');assert.equal(townKey('59','LOMME'),'59|lille');
 // Two communes in one name: on neither of them. A commune published by the court of the next department: on the right one.
 assert.equal(townKey('69','LYON VILLEURBANNE'),'69|lyon villeurbanne');
 const raw:any[]=[['25388','Montbéliard',0,0,9,9,''],['90010','Belfort',0,0,9,9,''],['25001','Saint-Vit',0,0,9,9,''],['39001','Saint-Vit',0,0,9,9,'']];
 const on=noticesOf(raw,{'90|montbeliard':[0,1,2],'25|montbeliard':[1,1,3],'90|belfort montbeliard':[0,1,5],'90|saint vit':[0,1,7]});
 assert.deepEqual([...on],[['25388',[0,1,2,1,1,3]]]);assert.notEqual(townKey('69','Lyonnais'),'69|lyon');assert.equal(townKey('14','LE MOLAY-LITTRY'),townKey('14','Le Molay-Littry'));
});
