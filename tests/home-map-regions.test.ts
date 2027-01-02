// The region chosen on the homepage map (owner decision, 26 Dec. 2026): the regions open to sale can be chosen and have their
// map; every other one says « Bientôt » and leads to the request form. One list of open regions for the whole product.
import test from 'node:test';
import assert from 'node:assert/strict';
import {gzipSync} from 'node:zlib';
import {readFileSync} from 'node:fs';
import {SALE_OPEN_REGIONS} from '../src/domain/sale-regions.ts';
import * as pages from '../src/domain/company-creations.ts';
import {HOME_REGION,MAP_REGIONS,mapRegion,mapRegionOnQuote,openMapRegion,regionOpen} from '../src/home/map-regions.ts';
import {MAP_DAYS,MAP_DEPARTMENTS,buildNotices,departmentOf,isLive,minLive,sumNotices,totalNotices,townKey,type NoticesPayload} from '../src/home/notices-map.ts';
import {inZone,wholeOf,zoneChoice,zoneGroups,zoneName,zoneValue} from '../src/ui/v2/home/zones.ts';
import {noticesOf,readTowns,setLevels,townAt,type RawTown,type Town} from '../src/ui/v2/home/map-canvas.ts';
import {regionFigures} from '../src/home/region-figures.ts';
import {zoneCounts} from '../src/ui/v2/home/use-notices.ts';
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
  // The total said for a department is that of its communes on the map (26 Dec. 2026: Belfort said 94, its communes held 35).
  const on=noticesOf(o.towns as RawTown[],p.towns);for(const d of codes){
   const said=zoneCounts(p,d,0,MAP_DAYS-1).reduce((a,b)=>a+b,0),shown=[...on].filter(([c])=>c.startsWith(d)).reduce((n,[,e])=>n+sumNotices(e,0,MAP_DAYS-1),0);
   assert.ok(Math.abs(said-shown)<=Math.max(8,said*.08),`${r.slug} ${d}: ${said} said, ${shown} on the map`)}
  const drawn=[...on.values()].reduce((n,e)=>n+sumNotices(e,0,MAP_DAYS-1),0),lost=totalNotices(p)-drawn;
  for(const [k,e] of Object.entries(p.towns)){assert.match(k,/^(\d{2}|2[AB])\|[a-z ]+$/);assert.ok(codes.has(k.slice(0,2)));assert.ok(e.every(Number.isInteger)&&e.length%3===0)}
  assert.ok(lost>=0&&lost/totalNotices(p)<.04,`${r.slug}: ${lost} of ${totalNotices(p)} without an outline`);
 }
});
test('one list for the whole choice: the open regions in a fixed order, the one shown with its departments, then « Sur devis »',()=>{
 const g=zoneGroups(HOME_REGION,'fr',words('fr'));assert.deepEqual(g.map(x=>x.label),['Autres régions','Île-de-France','Autres régions','Sur devis']);assert.equal(new Set(g.map(x=>x.key)).size,4);
 const home=g[1]!.options;assert.equal(home[0]!.label,'Toute l’Île-de-France');assert.equal(home.length,9);assert.deepEqual(home[1],{value:'75',label:'Paris (75)'});
 assert.deepEqual([...g[0]!.options,...g[2]!.options].map(o=>o.label).sort(),SALE_OPEN_REGIONS.filter(n=>n!=='Île-de-France').sort());
 // Owner decision (2 Jan. 2027): only Corse stays closed, sold on quote; « Bientôt » comes back with a region to come.
 assert.equal(SALE_OPEN_REGIONS.length,12);assert.deepEqual(g[3]!.options.map(o=>o.label),['Corse']);
 const nor=mapRegion('normandie')!;assert.equal(zoneGroups(nor,'fr',words('fr')).find(x=>x.key==='shown')!.options[0]!.label,'Toute la Normandie');
 // Every region once, always in the same order, whatever is shown; the value shown is always one of the list.
 const order=zoneGroups(HOME_REGION,'fr',words('fr')).flatMap(x=>x.options.map(o=>o.value)).filter(v=>v.startsWith('region:'));assert.equal(order.length,13);
 for(const x of MAP_REGIONS)for(const l of ['fr','en'] as const){const all=zoneGroups(x,l,words(l)).flatMap(y=>y.options.map(o=>o.value));assert.equal(new Set(all).size,all.length);assert.deepEqual(all.filter(v=>v.startsWith('region:')),order);assert.ok(all.includes(zoneValue(x,'')))}
 // The arrow keys on the closed list: down from the first region, every region and every department of an open one is reached.
 let at=mapRegion(order[0]!.slice(7))!,zone='';const seen=new Set<string>();
 for(let k=0;k<200;k++){const all=zoneGroups(at,'fr',words('fr')).flatMap(x=>x.options.map(o=>o.value)),v=zoneValue(at,zone);seen.add(v);const next=all[all.indexOf(v)+1];if(!next)break;const c=zoneChoice(next,at)!;at=c.region;zone=c.zone}
 assert.deepEqual([...seen].sort(),[...order,...MAP_REGIONS.filter(regionOpen).flatMap(x=>x.departments.map(d=>d[0]))].sort());
 assert.deepEqual(zoneChoice('region:normandie',HOME_REGION),{region:nor,zone:''});assert.deepEqual(zoneChoice('14',nor),{region:nor,zone:'14'});
 for(const v of ['14','region:nulle-part','','x'])assert.equal(zoneChoice(v,HOME_REGION),null,v);
 assert.equal(zoneName(nor,'14'),'Calvados');assert.equal(zoneName(nor,''),'Normandie');assert.equal(inZone(nor,'14','fr'),'dans le Calvados');assert.equal(inZone(nor,'','fr'),'en Normandie');assert.equal(inZone(nor,'','en'),'in Normandie');
 assert.equal(wholeOf(nor,'en'),'All of Normandie');
 // The list lives outside the part that starts afresh with each region: it keeps the keyboard.
 const page=read('src/ui/v2/home/HomeV2.tsx');assert.match(page,/ref=\{mapRef\}>\{onMap\}\{soon\?/);assert.doesNotMatch(read('src/ui/v2/home/NoticesMap.tsx'),/<select/);assert.match(page,/if\(p\)choosePlace\(p\)/);
});
test('« Bientôt »: said in the validated words, a request instead of a map, never a figure nor a price',()=>{
 const c=HOME_COPY.fr.soon,hdf=mapRegion('hauts-de-france')!;assert.equal(regionOpen(hdf),true);assert.equal(regionOpen(mapRegion('corse')!),false);
 assert.equal(`${c.title(inZone(hdf,'','fr'))}. ${c.body}`,'Bientôt dans les Hauts-de-France. Laissez votre demande, vous serez prévenu à l’ouverture.');assert.equal(c.ask,'Être prévenu');
 const home=read('src/ui/v2/home/HomeV2.tsx'),card=home.slice(home.indexOf('data-testid="home-soon"'),home.indexOf(':near&&<NoticesMap'));
 assert.match(card,/href=\{demoHref\(''\)\}>\{closed\.ask\}/);
 // Owner decision (2 Jan. 2027): Corse in the words of its pages, and the quote in place of the trial as its main button.
 const q=HOME_COPY.fr.quote,corse=mapRegion('corse')!;assert.equal(mapRegionOnQuote(corse),true);assert.equal(MAP_REGIONS.filter(mapRegionOnQuote).length,1);
 assert.equal(`${q.title(inZone(corse,'','fr'))}. ${q.body}`,pages.regionQuoteText('Corse'));assert.equal(q.ask,'Demander un devis');
 assert.match(home,/onQuote=mapRegionOnQuote\(region\),closed=onQuote\?copy\.quote:copy\.soon;/);assert.match(home,/\{onQuote\?<a [^>]*href=\{demoHref\(''\)\} data-testid="home-quote">\{copy\.quote\.ask\}<\/a>\s*:<a [^>]*href="#inscription" data-testid="home-cta">/);
 assert.doesNotMatch(card,/count|zoneCounts|euros|eur/);
 assert.match(home,/\{!soon&&demo\}/,'no demo of a zone that is not open');assert.match(home,/\{soon&&<>\{closed\.title\(inZone\(region,'',locale\)\)\}\.<\/>\}/);
 assert.match(home,/\{cta\.sub&&!onQuote&&<p className="pos-home__cta-sub">/,'the line about the trial goes with the trial');
 // No figure asked for a region that is not open, neither by the page nor by the server.
 const hook=read('src/ui/v2/home/use-notices.ts');assert.match(hook,/if\(!open\|\|had\)\{if\(had\)/);assert.match(hook,/return !open\?SOON:n\.slug===region\.slug\?n\.notices:LOADING;/,'nor the figures of the region just left');
 assert.equal(openMapRegion('hauts-de-france')?.name,'Hauts-de-France');assert.equal(openMapRegion('normandie')?.name,'Normandie');for(const x of ['','corse','la-reunion','NORMANDIE','normandie/','../x','ile-de-france,normandie'])assert.equal(openMapRegion(x),null,x);
});
test('the figures of a region: its own departments read, its own recorded month when the read fails or is too small',async()=>{
 const month=recorded['normandie']!,asked:string[][]=[];const live=(n:number):NoticesPayload=>({to:'2026-12-24',days:30,source:'live',towns:{'14|caen':[29,1,n]}});
 const get=(slug:string,answer:()=>Promise<NoticesPayload|null>)=>regionFigures(slug,d=>{asked.push([...d]);return answer()},recorded);
 assert.equal((await get('normandie',async()=>live(5000)))!.source,'live');assert.deepEqual(asked.pop(),['14','27','50','61','76']);
 assert.equal(await get('normandie',async()=>live(3)),month);assert.equal(await get('normandie',async()=>null),month);assert.equal(await get('normandie',async()=>{throw Error('down')}),month);
 assert.equal(await get('nouvelle-aquitaine',async()=>null),recorded['nouvelle-aquitaine']);
 asked.length=0;for(const x of ['corse','la-reunion','NORMANDIE','__proto__','../x'])assert.equal(await get(x,async()=>live(5000)),null,x);assert.deepEqual(asked,[],'nothing is read for a region that is not open');
});
test('a notice counts in the department of its address, not in that of its court',()=>{
 const row=(department:string,commune:string,postal_code?:string|null)=>({department,commune,kind:'CREATION',published_on:'2026-12-24',postal_code}),bfc=['21','25','90'];
 assert.deepEqual(Object.keys(buildNotices([row('90','Montbéliard','25200'),row('90','Belfort','90000'),row('90','Belfort',null),row('90','Belfort')],'live',bfc)!.towns),['25|montbeliard','90|belfort']);
 assert.equal(departmentOf(row('2A','Ajaccio','20000'),['2A','2B']),'2A');assert.equal(departmentOf(row('90','Lure','70200'),bfc),'90','never sent out of the region');assert.equal(departmentOf(row('90','x','2520'),bfc),'90');
 for(const [k] of Object.entries(recorded['bourgogne-franche-comte']!.towns))assert.notEqual(k,'90|montbeliard');
});
test('a click takes the commune under the mouse; a finger the busiest it covers, never in place of a name written on the map',()=>{
 const town=(name:string,x:number,value:number,big=false)=>({name,box:[x,0,x+10,10],mid:[x+5,5],value,big}) as unknown as Town;
 const all=[town('Mérignac',0,40),town('Bordeaux',10,300),town('Pessac',20,30,true),town('Loin',100,900)],v={k:1,x:0,y:0},at=(x:number,finger:boolean,k=1)=>townAt(all,x*k,5*k,{...v,k},()=>true,finger)?.name;
 assert.equal(at(5,false),'Mérignac');assert.equal(at(5,true),'Bordeaux');assert.equal(at(25,true),'Pessac','its name is on the map');assert.equal(at(5,true,4),'Mérignac','drawn large enough for a finger');
 assert.equal(at(60,true),undefined,'beside every commune');assert.equal(townAt(all,5,5,v,()=>false,true),null,'in the box, outside the outline');
 assert.match(read('src/ui/v2/home/map-canvas.ts'),/this\.under\(\.\.\.at\(e\),!this\.o\.home&&e\.pointerType!=='mouse'\)/);
});
test('the communes of a region carry their figures and their colour; only Île-de-France has fixed names',()=>{
 (globalThis as {Path2D?:unknown}).Path2D=class{};
 const o=JSON.parse(read('public/geo/communes-normandie.json')) as {towns:RawTown[]},t=readTowns(o.towns,recorded.normandie!.towns,false);delete (globalThis as {Path2D?:unknown}).Path2D;
 setLevels(t,0,29,null);const caen=t.find(x=>x.name==='Caen')!;assert.ok(caen.value>=30&&caen.target===4&&caen.big);assert.equal(t.filter(x=>x.big).length,10);assert.ok(t.filter(x=>x.value).length>400);assert.ok(t.some(x=>!x.value&&x.target===0));
 assert.match(read('src/ui/v2/home/NoticesMap.tsx'),/readTowns\(o\.towns,data\.towns,region===HOME_REGION\)/);assert.match(read('src/ui/v2/home/NoticesMap.tsx'),/new NoticeMap\(canvas\.current,\{home:region===HOME_REGION/);
});
test('the route of a region: a closed list, the same columns, the same caches',()=>{
 const route=read('app/api/public/carte/[region]/route.ts'),server=read('src/server/home-notices.ts');
 assert.match(route,/regionNotices\(\(await params\)\.region,today\)/);assert.match(route,/status:404/);assert.match(route,/s-maxage=3600, stale-while-revalidate=86400/);assert.doesNotMatch(route,/POST|searchParams|\.from\(|fetch\(/);
 assert.match(server,/slug===HOME_REGION\.slug\?homeNotices\(today\):regionFigures\(slug,departments=>cached\(today,departments\),regions/);assert.match(server,/\.in\('department',\[\.\.\.departments\]\)/);
 assert.equal((server.match(/\.select\(/g)??[]).length,1);
});
test('live figures: a region of the same size as usual, else its recorded month; Île-de-France keeps its own threshold',()=>{
 assert.equal(minLive(recorded['ile-de-france']!),1000);assert.equal(minLive(recorded.normandie!),Math.round(totalNotices(recorded.normandie!)/7));
 const row=(department:string,commune:string)=>({department,commune,kind:'CREATION',published_on:'2026-12-24'});
 assert.deepEqual(Object.keys(buildNotices([row('14','CAEN'),row('75','Paris'),row('2A','Ajaccio')],'live',['14'])!.towns),['14|caen']);
 assert.equal(townKey('69','Lyon 3e Arrondissement'),'69|lyon');assert.equal(townKey('69','LYON'),'69|lyon');assert.equal(townKey('13','Marseille 1er Arrondissement'),'13|marseille');assert.equal(townKey('59','LOMME'),'59|lille');assert.equal(townKey('69','LYON 3EME ARRONDISSEMENT'),'69|lyon');assert.equal(townKey('69','Lyon 2nd'),'69|lyon');
 // Two communes in one name: on neither of them. A commune published by the court of the next department: on the right one.
 assert.equal(townKey('69','LYON VILLEURBANNE'),'69|lyon villeurbanne');
 const raw:any[]=[['25388','Montbéliard',0,0,9,9,''],['90010','Belfort',0,0,9,9,''],['25001','Saint-Vit',0,0,9,9,''],['39001','Saint-Vit',0,0,9,9,'']];
 const on=noticesOf(raw,{'90|montbeliard':[0,1,2],'25|montbeliard':[1,1,3],'90|belfort montbeliard':[0,1,5],'90|saint vit':[0,1,7]});
 assert.deepEqual([...on],[['25388',[0,1,2,1,1,3]]]);assert.notEqual(townKey('69','Lyonnais'),'69|lyon');assert.equal(townKey('14','LE MOLAY-LITTRY'),townKey('14','Le Molay-Littry'));
});
