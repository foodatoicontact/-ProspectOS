'use client';
// France map of the barometer (/creations-entreprises): one colour per metropolitan department, by quantile class of the
// month's figure — purchases of a business (reprises) or company creations, both from the BODACC totals already on the
// page. Hover or focus shows the department's two figures; every department is a real link to its own barometer page.
// The outlines (IGN Admin Express COG, Licence Ouverte, simplified by france-geojson) are a static file of the site,
// fetched once; until they arrive, and if they never do, the rest of the page (tables, links) carries the same numbers.
import Link from 'next/link';
import {useEffect,useMemo,useState} from 'react';
import {classOf,quantileBreaks} from './creations-map';
import {MAP_RAMP} from '../ui/v2/home/palette';

export type MapDepartment={code:string;name:string;slug:string;sales:number|null;creations:number};
type Geo={c:string;p:number[][][][]}[];
type Metric='sales'|'creations';
const GEO_URL='/geo/departements-metropole.json';
// The homepage map's scale, on night (owner request, 27 Dec. 2026: one style; it replaces the green scale of 3 Dec.),
// in four classes: its two darkest tones cannot be told apart on whole departments.
const STEPS=[MAP_RAMP[0],MAP_RAMP[2],MAP_RAMP[3],MAP_RAMP[4]];
const nf=new Intl.NumberFormat('fr-FR');
const LABEL:Record<Metric,{button:string;unit:string}>={sales:{button:'Reprises de fonds',unit:'reprises'},creations:{button:'Créations d’entreprises',unit:'créations'}};

// On night, like the homepage's map. Nothing lies over the map: the figures of the department pointed at are said above it.
const CSS=`
.pos-map{display:grid;gap:var(--pos-space-3);min-width:0;padding:var(--pos-space-4);background:var(--pos-bg);color:var(--pos-text-1)}
.pos-map__switch{display:flex;flex-wrap:wrap;gap:0 var(--pos-space-5)}
.pos-map__switch button{min-height:44px;padding:0;border:0;border-radius:0;background:none;color:var(--pos-text-2);font:inherit;font-weight:600;cursor:pointer}
.pos-map__switch button[aria-pressed="true"]{color:var(--pos-text-1);text-decoration:underline;text-decoration-thickness:2px;text-underline-offset:6px}
.pos-map__now{margin:0;min-height:3em;max-width:none;font-variant-numeric:tabular-nums}
.pos-map__frame svg{width:100%;max-width:clamp(280px,calc(100vh - 190px),720px);margin:0 auto;height:auto;display:block}
/* The height leaves room for the line above on a small screen: the figures and the department pointed at are seen together. */
.pos-map__frame path{stroke:var(--pos-border);stroke-width:1.2}
/* The outline of the department pointed at, or reached with the keyboard: drawn last, whole. */
.pos-map__frame .pos-map__at{fill:none;stroke:var(--pos-text-1);stroke-width:5;pointer-events:none}
.pos-ui.pos-public .pos-map__frame a:focus-visible{outline:none}
.pos-map__legend{display:flex;flex-wrap:wrap;gap:6px var(--pos-space-4);font-size:var(--pos-text-sm);color:var(--pos-text-2);font-variant-numeric:tabular-nums}
.pos-map__legend i{display:inline-block;width:14px;height:14px;margin-right:6px;border:1px solid var(--pos-border);vertical-align:-2px}
.pos-map__loading{aspect-ratio:1/1;max-width:100%;display:grid;place-items:center;color:var(--pos-text-2)}
@media (min-width:768px){.pos-map{padding:var(--pos-space-6)}.pos-map__now{min-height:0}}
`;

const figures=(d:MapDepartment)=>`${d.sales!==null?`${nf.format(d.sales)} reprises de fonds, `:''}${nf.format(d.creations)} créations`;

// Equirectangular projection corrected at 46.5°N, fitted to the outlines' bounds.
function project(geo:Geo){
 const K=Math.cos(46.5*Math.PI/180);let minX=Infinity,minY=Infinity,maxX=-Infinity,maxY=-Infinity;
 for(const f of geo)for(const poly of f.p)for(const ring of poly)for(const [x,y] of ring){const X=x*K,Y=-y;if(X<minX)minX=X;if(X>maxX)maxX=X;if(Y<minY)minY=Y;if(Y>maxY)maxY=Y}
 const W=1000,pad=8,sc=(W-2*pad)/(maxX-minX),H=Math.round((maxY-minY)*sc+2*pad);
 const pt=([x,y]:number[])=>`${((x!*K-minX)*sc+pad).toFixed(1)},${((-y!-minY)*sc+pad).toFixed(1)}`;
 return {W,H,paths:geo.map(f=>({code:f.c,d:f.p.map(poly=>poly.map(r=>'M'+r.map(pt).join('L')+'Z').join('')).join('')}))};
}
export function CreationsMap({departments,month}:{departments:MapDepartment[];month:string}){
 const hasSales=departments.some(d=>d.sales!==null);
 const [metric,setMetric]=useState<Metric>(hasSales?'sales':'creations');
 const [geo,setGeo]=useState<Geo|null>(null);const [failed,setFailed]=useState(false);
 const [at,setAt]=useState<string|null>(null);
 useEffect(()=>{let live=true;fetch(GEO_URL).then(r=>{if(!r.ok)throw Error();return r.json()}).then(g=>{if(live)setGeo(g as Geo)}).catch(()=>{if(live)setFailed(true)});return()=>{live=false}},[]);
 const byCode=useMemo(()=>new Map(departments.map(d=>[d.code,d])),[departments]);
 const shape=useMemo(()=>geo?project(geo):null,[geo]);
 const value=(d:MapDepartment)=>metric==='sales'?d.sales??0:d.creations;
 const metro=shape?shape.paths.map(p=>byCode.get(p.code)).filter((d):d is MapDepartment=>!!d):[];
 const breaks=quantileBreaks(metro.map(value),STEPS.length);
 const lows=[0,...breaks],highs=[...breaks.map(b=>b-1),null];
 if(failed)return null;
 const current=at?byCode.get(at):null;
 return <div className="pos-map pos-public__night">
  <style href="pos-map" precedence="default">{CSS}</style>
  {hasSales&&<div className="pos-map__switch" role="group" aria-label="Chiffre affiché sur la carte">
   {(['sales','creations'] as const).map(m=><button key={m} type="button" aria-pressed={metric===m} onClick={()=>setMetric(m)}>{LABEL[m].button}</button>)}
  </div>}
  <p className="pos-map__now">{current?<><b>{current.name} ({current.code})</b> : {figures(current)}</>
   :<>{LABEL[metric].button} par département, {month}</>}</p>
  <div className="pos-map__frame">
   {shape?<svg viewBox={`0 0 ${shape.W} ${shape.H}`} role="img" aria-label={`Carte de France des ${LABEL[metric].unit} par département, ${month}`}>
    {shape.paths.map(p=>{const d=byCode.get(p.code);if(!d)return null;
     return <Link key={p.code} href={`/creations-entreprises/${d.slug}`} aria-label={`${d.name} (${d.code}) : ${figures(d)}`}
      onMouseEnter={()=>setAt(p.code)} onMouseLeave={()=>setAt(null)} onFocus={()=>setAt(p.code)} onBlur={()=>setAt(null)}>
      <path d={p.d} fill={STEPS[classOf(value(d),breaks)]}/></Link>})}
    {at&&<path className="pos-map__at" d={shape.paths.find(p=>p.code===at)?.d}/>}
   </svg>:<div className="pos-map__loading">Chargement de la carte…</div>}
  </div>
  {shape&&<div className="pos-map__legend">
   {/* A class two equal breaks leave empty (many departments with the same figure) is not listed. */}
   {STEPS.map((c,i)=>highs[i]!==null&&highs[i]!<lows[i]!?null:<span key={c}><i style={{background:c}}/>{highs[i]===null?`${nf.format(lows[i]!)} et +`:lows[i]===highs[i]?nf.format(lows[i]!):`${nf.format(lows[i]!)} à ${nf.format(highs[i]!)}`}</span>)}
  </div>}
 </div>;
}
