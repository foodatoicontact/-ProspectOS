// Builds the two committed files of the homepage map (src/home/notices-map.ts). Not run at build time.
//   1. The outlines — public/geo/communes-idf.json. Source: IGN Admin Express through the open france-geojson dataset
//      (Licence Ouverte), names from geo.api.gouv.fr, regions/ile-de-france/communes-ile-de-france.geojson, simplified first:
//        npx mapshaper communes-ile-de-france.geojson -simplify 14% keep-shapes -clean -o precision=0.0001 idf.geojson
//        node --experimental-strip-types scripts/build-home-map.ts outlines idf.geojson
//   2. The recorded figures — src/home/notices-recorded.json, shown with their own dates when the database has no real
//      collection (previews) or does not answer. Read in the official BODACC export with the collector's own rules
//      (src/collect/bodacc.ts: sole traders left out, purchases only), kept as counts per commune, day and kind:
//        node --experimental-strip-types scripts/build-home-map.ts recorded 2026-12-20
import {readFileSync,writeFileSync} from 'node:fs';
import {exportUrl,parseBodacc,FAMILIES} from '../src/collect/bodacc.ts';
import {MAP_DAYS,MAP_DEPARTMENTS,buildNotices,dayBefore,totalNotices,type NoticeRow} from '../src/home/notices-map.ts';

const [,,what,arg]=process.argv;
if(what==='outlines'&&arg){
 type Ring=[number,number][];type Feature={properties:{code:string;nom:string};geometry:{type:string;coordinates:Ring[]|Ring[][]}};
 // Names as the official code of communes writes them today (« Les Ulis », not « Ulis »); an outline since merged keeps its own.
 const names=new Map<string,string>();
 for(const d of MAP_DEPARTMENTS){const res=await fetch(`https://geo.api.gouv.fr/departements/${d}/communes?fields=code,nom`,{signal:AbortSignal.timeout(20000)});if(!res.ok)throw Error(`names ${d} ${res.status}`);
  for(const c of await res.json() as {code:string;nom:string}[])names.set(c.code,c.nom)}
 const k=Math.cos(48.7*Math.PI/180),scale=5000/(2.12*k);// 5 000 units wide
 const at=([lon,lat]:[number,number])=>[Math.round((lon-1.44)*k*scale),Math.round((49.245-lat)*scale)] as const;
 const towns=(JSON.parse(readFileSync(arg,'utf8')) as {features:Feature[]}).features.map(f=>{
  const polygons=(f.geometry.type==='Polygon'?[f.geometry.coordinates]:f.geometry.coordinates) as Ring[][];
  let path='';const xs:number[]=[],ys:number[]=[];
  for(const ring of polygons.flat()){
   const pts=ring.map(at);let [x,y]=pts[0]!;path+=`M${x} ${y}l`;xs.push(x);ys.push(y);const seg:string[]=[];
   for(const [a,b] of pts.slice(1,-1)){if(a===x&&b===y)continue;seg.push(`${a-x} ${b-y}`);x=a;y=b;xs.push(x);ys.push(y)}
   path+=seg.join(' ').replaceAll(' -','-')+'z';
  }
  return [f.properties.code,names.get(f.properties.code)??f.properties.nom,Math.min(...xs),Math.min(...ys),Math.max(...xs),Math.max(...ys),path] as const;
 }).sort((a,b)=>a[0]<b[0]?-1:1);
 writeFileSync('public/geo/communes-idf.json',`{"source":"IGN Admin Express, france-geojson (Licence Ouverte)","towns":[\n${towns.map(t=>JSON.stringify(t)).join(',\n')}\n]}\n`);
 console.log(towns.length,'communes');
}else if(what==='recorded'&&arg&&/^\d{4}-\d{2}-\d{2}$/.test(arg)){
 const jobs=Array.from({length:MAP_DAYS},(_,i)=>dayBefore(arg,i)).flatMap(day=>FAMILIES.map(family=>({day,family})));
 const rows:NoticeRow[]=[];
 const worker=async()=>{for(let j=jobs.shift();j;j=jobs.shift()){
  const r=await fetch(exportUrl(j.day,j.family),{signal:AbortSignal.timeout(60000)});if(!r.ok)throw Error(`${j.day} ${j.family} ${r.status}`);
  for(const e of parseBodacc(await r.json() as Record<string,unknown>[],j.family).events)rows.push({department:e.department,commune:e.commune,kind:e.kind,published_on:e.published_on});
 }};
 await Promise.all([worker(),worker(),worker()]);
 const p=buildNotices(rows,'recorded');if(!p)throw Error('NO_NOTICE');
 writeFileSync('src/home/notices-recorded.json',JSON.stringify(p)+'\n');
 console.log(p.to,totalNotices(p),'notices',Object.keys(p.towns).length,'communes');
}else{console.error('usage: build-home-map.ts outlines <idf.geojson> | recorded <YYYY-MM-DD>');process.exit(1)}
