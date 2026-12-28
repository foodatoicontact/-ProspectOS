'use client';
// The homepage map: official notices per commune of the region chosen, over the last 30 published days. Loaded on its own, once
// the visitor is close to it (HomeV2.tsx), so the text of the page never waits for it. The drawing is map-canvas.ts.
import {useEffect,useMemo,useRef,useState} from 'react';
import type {Locale} from '../../../i18n/locale.ts';
import {HOME_REGION,type MapRegion} from '../../../home/map-regions.ts';
import {dayBefore,SHOWCASE_MIN,showcaseTown,sumNotices,type MapKind} from '../../../home/notices-map.ts';
import {cardWhy,wholeDepartment} from './card-why.ts';
import {HOME_COPY} from './copy.ts';
import {NoticeMap,readTowns,setLevels,type RawTown,type Town} from './map-canvas.ts';
import type {HomeTrade} from './trades.ts';
import {count,day,period,plural} from './words.ts';
import {zoneCounts,type Notices} from './use-notices.ts';
import {inZone,zoneName} from './zones.ts';

const label=(t:Town,twins:Set<string>)=>twins.has(t.name)?`${t.name} (${t.code.slice(0,2)})`:t.name;

// The list of regions and departments stays in HomeV2.tsx: this component starts afresh with each region.
export default function NoticesMap({locale,trade,region,zone,notices,demoHref,onZone}:{locale:Locale;trade:HomeTrade;region:MapRegion;zone:string;notices:Notices;demoHref:(zone:string)=>string;onZone:(zone:string)=>void}){
 const c=HOME_COPY[locale].map,data=notices.data,last=(data?.days??30)-1;
 const [towns,setTowns]=useState<Town[]|null>(null);const [failed,setFailed]=useState(false);
 const [kind,setKind]=useState<MapKind|null>(null);const [range,setRange]=useState<[number,number]>([last-6,last]);
 const [chosen,setChosen]=useState<Town|null>(null);const [playing,setPlaying]=useState(false);
 const view=useRef<HTMLDivElement>(null),canvas=useRef<HTMLCanvasElement>(null),mark=useRef<HTMLDivElement>(null);
 const map=useRef<NoticeMap|null>(null),drawn=useRef(false);
 const [from,to]=range;const iso=(i:number)=>dayBefore(data!.to,last-i);

 // 1. The outlines, once the figures are known (an outline without its figures has nothing to say).
 useEffect(()=>{if(!data)return;let on=true;
  fetch(region.outlines).then(r=>r.ok?r.json() as Promise<{towns:RawTown[]}>:Promise.reject(Error(String(r.status))))
   .then(o=>{if(!on)return;const t=readTowns(o.towns,data.towns,region===HOME_REGION);setTowns(t);setChosen(showcaseTown(t,last-6,last))},()=>{if(on)setFailed(true)});
  return ()=>{on=false}},[data,region]);

 // 2. The drawing, and the size of its box.
 useEffect(()=>{if(!towns||!canvas.current||!view.current)return;
  const box=view.current;
  const m=new NoticeMap(canvas.current,{home:region===HOME_REGION,font:getComputedStyle(canvas.current).fontFamily,
   onPick:t=>{setChosen(t);m.select(t,true)},
   onMove:p=>{const el=mark.current;if(el&&p){el.style.left=`${p.x}px`;el.style.top=`${p.y}px`}}});
  m.load(towns);map.current=m;
  const size=()=>m.resize(box.clientWidth,box.clientHeight);
  size();const ro=new ResizeObserver(size);ro.observe(box);
  void document.fonts?.ready.then(()=>m.dirty());
  return ()=>{ro.disconnect();m.destroy();map.current=null;drawn.current=false}},[towns,region,locale]);

 // 3. What is asked: a zone, a kind, some days. The first drawing is there at once, without a movement (owner request, 27 Dec. 2026:
 // the phone stays quick); every later choice moves.
 useEffect(()=>{map.current?.setZone(zone,drawn.current?700:0)},[towns,zone,locale]);
 useEffect(()=>{if(!towns||!map.current)return;setLevels(towns,from,to,kind);map.current.recolour(playing?180:drawn.current?420:0);drawn.current=true},[towns,from,to,kind,playing,locale]);
 // A department chosen in the list: the card shows its busiest commune, unless the one shown is already there.
 useEffect(()=>{if(!towns||!zone)return;setChosen(c=>c?.code.startsWith(zone)?c:towns.filter(t=>t.code.startsWith(zone)).reduce((a,t)=>t.value>a.value?t:a))},[towns,zone]);
 useEffect(()=>{map.current?.select(chosen)},[towns,chosen,locale]);
 useEffect(()=>{if(!playing)return;let i=0;setRange([0,0]);
  const slow=matchMedia('(prefers-reduced-motion:reduce)').matches;
  const id=setInterval(()=>{i++;if(i>last){setPlaying(false);return}setRange([0,i])},slow?500:200);return ()=>clearInterval(id)},[playing,last]);

 const twins=useMemo(()=>{const seen=new Set<string>(),two=new Set<string>();for(const t of towns??[])(seen.has(t.name)?two:seen).add(t.name);return two},[towns]);
 const bars=useMemo(()=>{const n=Array<number>(last+1).fill(0);if(data)for(const key in data.towns)if(!zone||key.startsWith(`${zone}|`)){const e=data.towns[key]!;for(let i=0;i<e.length;i+=3)if(kind===null||e[i+1]===kind)n[e[i]!]!+=e[i+2]!}return n},[data,zone,kind,last]);
 const top=Math.max(1,...bars);
 const total=useMemo(()=>{if(!data)return 0;const n=zoneCounts(data,zone,from,to);return kind===null?n[0]+n[1]+n[2]:n[kind]},[data,zone,from,to,kind]);
 const days=(n:number)=>{setPlaying(false);setRange([last+1-n,last])};
 const find=(v:string)=>{const t=towns?.find(x=>label(x,twins).toLowerCase()===v.trim().toLowerCase());if(t){setChosen(t);map.current?.select(t,true)}};

 const got=chosen&&([0,1,2] as const).map(k=>sumNotices(chosen.events,from,to,k));
 const reason=got&&([0,2,1] as const).filter(k=>got[k]&&(kind===null||kind===k)).map(k=>cardWhy(trade.key,k,locale)).find(Boolean);
 const any=!!got&&got.some(Boolean),lost=failed||notices.state==='failed';
 // Owner request (28 Dec. 2026): a kind without a notice goes grey, under the others, and is never hidden. A commune with fewer than
 // SHOWCASE_MIN notices (the number under which the card never opens on it by itself) also shows its whole department, same days.
 // While the month is replayed, the order and that line follow the whole month: nothing jumps from one day to the next.
 const still=chosen&&(playing?([0,1,2] as const).map(k=>sumNotices(chosen.events,0,last,k)):got);
 const order=still?[...([0,1,2] as const)].sort((a,b)=>Number(!still[a])-Number(!still[b])):[];
 const dep=chosen?.code.slice(0,2)??'',where=chosen?wholeDepartment(zoneName(region,dep),inZone(region,dep,'fr'),locale):null;
 const few=!!still&&still[0]!+still[1]!+still[2]!<SHOWCASE_MIN;
 const around=useMemo(()=>data&&few&&where?zoneCounts(data,dep,from,to):null,[data,few,where,dep,from,to]);
 // Already chosen, but the map was brought closer: shown whole again.
 const showDepartment=()=>{if(zone===dep)map.current?.setZone(dep);else onZone(dep);view.current?.scrollIntoView({block:'nearest',behavior:matchMedia('(prefers-reduced-motion:reduce)').matches?'auto':'smooth'})};
 return <div className="pos-home__stage" data-testid="home-map" data-ready={towns?'':undefined}>
  <div className="pos-home__tools">
   <div className="pos-home__kinds" role="group" aria-label={c.filter}>{c.kinds.map((k,i)=><button key={k} type="button" aria-pressed={kind===(i?i-1:null)} onClick={()=>{setPlaying(false);setKind(i?(i-1) as MapKind:null)}}>{k}</button>)}</div>
   <label className="pos-home__find"><span className="pos-public__sr">{c.town}</span>
    <input type="search" list="pos-home-towns" placeholder={c.town} autoComplete="off" disabled={!towns} onChange={e=>find(e.target.value)}/></label>
   <datalist id="pos-home-towns">{towns?.map(t=><option key={t.code} value={label(t,twins)}/>)}</datalist>
   {/* Owner decision (23 Dec. 2026): the hint is a line of text above the map, never a bubble on it. */}
   <p className="pos-home__hint">{c.tap}</p>
  </div>
  {/* Nothing covers the map but the + and − buttons: the ring around the chosen commune is an outline, without a word. */}
  <div className="pos-home__view" ref={view}>
   <canvas ref={canvas} role="img" aria-label={c.aria(inZone(region,'',locale))}/>
   {!towns&&<p className="pos-home__wait" role="status">{lost?c.failed:c.loading}</p>}
   {towns&&chosen&&<div className="pos-home__mark" ref={mark} aria-hidden="true"><i/><i/></div>}
   {towns&&<div className="pos-home__zoom"><button type="button" aria-label={c.zoomIn} onClick={()=>map.current?.zoom(1.7)}>+</button><button type="button" aria-label={c.zoomOut} onClick={()=>map.current?.zoom(1/1.7)}>−</button></div>}
  </div>
  <section className="pos-home__days">
   {data&&<>
    <div className="pos-home__days-bar"><b>{count(total,locale)} {plural(total,locale==='en'?['notice','notices']:['annonce','annonces'],locale)} {inZone(region,zone,locale)}, {period(iso(from),iso(to),locale)}</b>
     <button type="button" aria-pressed={!playing&&from===last-6&&to===last} onClick={()=>days(7)}>{c.week}</button>
     <button type="button" aria-pressed={!playing&&from===0&&to===last} onClick={()=>days(30)}>{c.month}</button>
     <button type="button" onClick={()=>playing?days(7):setPlaying(true)}>{playing?c.stop:c.replay}</button></div>
    <div className="pos-home__bars" aria-hidden="true">{bars.map((n,i)=><i key={i} className={i>=from&&i<=to?'on':undefined} style={{height:n?`${Math.max(6,n/top*100)}%`:undefined}}/>)}</div>
    <div className="pos-home__ends"><span>{day(iso(0),locale)}</span><span>{c.source}</span><span>{day(iso(last),locale)}</span></div>
   </>}
  </section>
  <article className="pos-home__card pos-home__light" aria-live={playing?'off':'polite'}>
   {chosen&&got&&data&&<>
    <h3>{chosen.name}</h3><p className="pos-home__small">{zoneName(region,chosen.code.slice(0,2))} ({chosen.code.slice(0,2)}), {period(iso(from),iso(to),locale)}</p>
    <dl>{order.map(k=><div key={k} className={still![k]?undefined:'pos-home__zero'}><dt>{plural(got[k]!,c.counts[k],locale)}</dt><dd>{count(got[k]!,locale)}</dd></div>)}</dl>
    <div className="pos-home__card-say"><p className="pos-home__card-why">{reason??(any?c.other:c.none)}</p>
     {around&&(playing||around.some(Boolean))&&<button type="button" className="pos-home__textlink" onClick={showDepartment} data-testid="home-card-department">{where}{locale==='en'?':':'\u00a0:'} {([0,2,1] as const).map(k=>`${count(around[k],locale)}\u00a0${plural(around[k],c.counts[k],locale)}`).join(', ')}</button>}</div>
    {reason||from===0?<a className="pos-btn pos-btn--primary pos-btn--full" href={demoHref(chosen.code.slice(0,2))}>{HOME_COPY[locale].hero.demo}</a>
     :<button type="button" className="pos-btn pos-btn--primary pos-btn--full" onClick={()=>days(30)}>{c.more}</button>}
   </>}
  </article>
 </div>;
}
