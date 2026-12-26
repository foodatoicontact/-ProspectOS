// Builds the committed files of the homepage map (src/home/notices-map.ts, src/home/map-regions.ts). Not run at build time.
//   1. The outlines — public/geo/communes-idf.json and public/geo/communes-<region>.json. Source: IGN Admin Express through the
//      open france-geojson dataset (Licence Ouverte), names from geo.api.gouv.fr, regions/<region>/communes-<region>.geojson,
//      simplified first (Île-de-France 14 %, the other regions 5 %):
//        npx mapshaper communes-<region>.geojson -simplify <n>% keep-shapes -clean -o precision=0.0001 <region>.geojson
//        node --experimental-strip-types scripts/build-home-map.ts outlines <region> <region>.geojson
//   2. The recorded figures — src/home/notices-recorded.json (Île-de-France) and src/home/notices-recorded-regions.json (the
//      other regions), shown with their own dates when the database has no real collection (previews) or does not answer.
//      Read in the official BODACC export with the collector's own rules (src/collect/bodacc.ts: sole traders left out,
//      purchases only), kept as counts per commune, day and kind:
//        node --experimental-strip-types scripts/build-home-map.ts recorded 2026-12-20
//      The file of Île-de-France is only written again with « recorded <date> idf ».
import {readFileSync,writeFileSync} from 'node:fs';
import {exportUrl,parseBodacc,FAMILIES} from '../src/collect/bodacc.ts';
import {MAP_DAYS,MAP_DEPARTMENTS,buildNotices,dayBefore,totalNotices,type NoticeRow,type NoticesPayload} from '../src/home/notices-map.ts';
import {MAP_REGIONS,HOME_REGION} from '../src/home/map-regions.ts';

const [,,what,arg,extra]=process.argv;
const region=MAP_REGIONS.find(r=>r.slug===arg);
if(what==='outlines'&&region&&extra){
 type Ring=[number,number][];type Feature={properties:{code:string;nom:string};geometry:{type:string;coordinates:Ring[]|Ring[][]}};
 // Names as the official code of communes writes them today (« Les Ulis », not « Ulis »); an outline since merged keeps its own.
 const names=new Map<string,string>();
 const read=async(d:string,n=5):Promise<{code:string;nom:string}[]>=>{try{const res=await fetch(`https://geo.api.gouv.fr/departements/${d}/communes?fields=code,nom`,{signal:AbortSignal.timeout(20000)});if(!res.ok)throw Error(`names ${d} ${res.status}`);return await res.json() as {code:string;nom:string}[]}
  catch(e){if(n<=1)throw e;await new Promise(r=>setTimeout(r,2000));return read(d,n-1)}};
 for(const [d] of region.departments)for(const c of await read(d))names.set(c.code,c.nom);
 const features=(JSON.parse(readFileSync(extra,'utf8')) as {features:Feature[]}).features;
 // 5 000 units on the longest side; Île-de-France keeps the frame it was first drawn in.
 const all=features.flatMap(f=>(f.geometry.type==='Polygon'?[f.geometry.coordinates]:f.geometry.coordinates).flat(2)) as unknown as [number,number][];
 const [w,s,e,n]=region.slug===HOME_REGION.slug?[1.44,0,3.56,49.245]:all.reduce((b,[x,y])=>[Math.min(b[0],x),Math.min(b[1],y),Math.max(b[2],x),Math.max(b[3],y)],[180,90,-180,-90] as [number,number,number,number]);
 const k=Math.cos((region.slug===HOME_REGION.slug?48.7:(s+n)/2)*Math.PI/180),scale=5000/(region.slug===HOME_REGION.slug?2.12*k:Math.max((e-w)*k,n-s));
 const at=([lon,lat]:[number,number])=>[Math.round((lon-w)*k*scale),Math.round((n-lat)*scale)] as const;
 const towns=features.map(f=>{
  const polygons=(f.geometry.type==='Polygon'?[f.geometry.coordinates]:f.geometry.coordinates) as Ring[][];
  let path='';const xs:number[]=[],ys:number[]=[];
  for(const ring of polygons.flat()){
   const pts=ring.map(at);let [x,y]=pts[0]!;path+=`M${x} ${y}l`;xs.push(x);ys.push(y);const seg:string[]=[];
   for(const [a,b] of pts.slice(1,-1)){if(a===x&&b===y)continue;seg.push(`${a-x} ${b-y}`);x=a;y=b;xs.push(x);ys.push(y)}
   path+=seg.join(' ').replaceAll(' -','-')+'z';
  }
  return [f.properties.code,names.get(f.properties.code)??f.properties.nom,Math.min(...xs),Math.min(...ys),Math.max(...xs),Math.max(...ys),path] as const;
 }).sort((a,b)=>a[0]<b[0]?-1:1);
 writeFileSync(`public${region.outlines}`,`{"source":"IGN Admin Express, france-geojson (Licence Ouverte)","towns":[\n${towns.map(t=>JSON.stringify(t)).join(',\n')}\n]}\n`);
 console.log(towns.length,'communes');
}else if(what==='recorded'&&arg&&/^\d{4}-\d{2}-\d{2}$/.test(arg)){
 const jobs=Array.from({length:MAP_DAYS},(_,i)=>dayBefore(arg,i)).flatMap(day=>FAMILIES.map(family=>({day,family})));
 const rows:NoticeRow[]=[];
 const worker=async()=>{for(let j=jobs.shift();j;j=jobs.shift()){
  const r=await fetch(exportUrl(j.day,j.family),{signal:AbortSignal.timeout(60000)});if(!r.ok)throw Error(`${j.day} ${j.family} ${r.status}`);
  for(const e of parseBodacc(await r.json() as Record<string,unknown>[],j.family).events)rows.push({department:e.department,commune:e.commune,kind:e.kind,published_on:e.published_on,postal_code:e.postal_code});
 }};
 await Promise.all([worker(),worker(),worker()]);
 const of=(departments:readonly string[])=>{const p=buildNotices(rows,'recorded',departments);if(!p)throw Error('NO_NOTICE');return p};
 if(extra==='idf'){const p=of(MAP_DEPARTMENTS);writeFileSync('src/home/notices-recorded.json',JSON.stringify(p)+'\n');console.log('ile-de-france',p.to,totalNotices(p),'notices')}
 const regions:Record<string,NoticesPayload>={};
 for(const r of MAP_REGIONS)if(r.slug!==HOME_REGION.slug){const p=of(r.departments.map(d=>d[0]));regions[r.slug]=p;console.log(r.slug,p.to,totalNotices(p),'notices',Object.keys(p.towns).length,'communes')}
 writeFileSync('src/home/notices-recorded-regions.json',`{\n${Object.entries(regions).map(([k,v])=>`${JSON.stringify(k)}:${JSON.stringify(v)}`).join(',\n')}\n}\n`);
}else{console.error('usage: build-home-map.ts outlines <region> <region.geojson> | recorded <YYYY-MM-DD> [idf]');process.exit(1)}
