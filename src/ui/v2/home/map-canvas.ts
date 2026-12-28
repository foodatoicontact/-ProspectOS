// The drawing of the homepage map (src/ui/v2/home/NoticesMap.tsx): one canvas, no library. The communes of the region are
// Path2D outlines in a 5 000-unit plane (1 276 in Île-de-France, up to about 5 100 elsewhere); the view is a scale and an offset. It only draws and reports what is pointed at or
// chosen: figures, dates and words belong to the component.
import {MAP_RAMP,HOT,NIGHT} from './palette.ts';
import {sumNotices,townKey,type MapKind} from '../../../home/notices-map.ts';

export type RawTown=[code:string,name:string,x0:number,y0:number,x1:number,y1:number,path:string];
export type Town={code:string;name:string;box:[number,number,number,number];mid:[number,number];shape:Path2D;big:boolean;events:readonly number[];value:number;level:number;from:number;target:number};
export type View={k:number;x:number;y:number};
// home: Île-de-France, drawn in its own frame around Paris; another region is shown whole.
export type MapOptions={home:boolean;onPick:(t:Town)=>void;onMove:(selected:{x:number;y:number}|null,w:number)=>void;font:string};

const BIG=new Set(['Paris','Versailles','Meaux','Melun','Cergy','Créteil','Provins','Fontainebleau','Rambouillet','Mantes-la-Jolie','Étampes','Évry-Courcouronnes']);
const rgb=(h:string)=>[1,3,5].map(i=>parseInt(h.slice(i,i+2),16));
const RAMP=MAP_RAMP.map(rgb);
const colour=(l:number)=>{const i=Math.min(3,Math.floor(l)),f=l-i,a=RAMP[i]!,b=RAMP[i+1]!;return `rgb(${a.map((v,j)=>Math.round(v+(b[j]!-v)*f)).join()})`};

const STRONG=10,FINGER=32;
// A notice of the court next door, without a postal code (departmentOf, notices-map.ts), goes to the commune of that name when the
// region has only one. Two communes in one name are left out, never guessed.
export function noticesOf(raw:readonly RawTown[],counts:Record<string,number[]>):Map<string,number[]>{
 const known=new Map<string,string[]>(),named=new Map<string,string[]>(),out=new Map<string,number[]>();
 for(const [code,name] of raw){const key=townKey(code.slice(0,2),name),n=key.slice(3);known.set(key,[...known.get(key)??[],code]);named.set(n,[...named.get(n)??[],code])}
 for(const [key,e] of Object.entries(counts)){const at=known.get(key)??named.get(key.slice(3))??[];if(known.has(key)||at.length===1)for(const code of at)out.set(code,[...out.get(code)??[],...e])}
 return out;
}
// Always named on the map: a fixed list in Île-de-France, elsewhere the ten communes with the most notices of the month.
export function readTowns(raw:readonly RawTown[],counts:Record<string,number[]>,home=true):Town[]{
 const events=noticesOf(raw,counts);
 const towns:Town[]=raw.map(([code,name,x0,y0,x1,y1,path])=>{const mid:[number,number]=[(x0+x1)/2,(y0+y1)/2];
  return {code,name,box:[x0,y0,x1,y1],mid,shape:new Path2D(path),big:home&&BIG.has(name),
   events:events.get(code)??[],value:0,level:0,from:0,target:0}});
 if(!home)for(const t of [...towns].sort((a,b)=>sumNotices(b.events,0,99)-sumNotices(a.events,0,99)).slice(0,STRONG))t.big=true;
 return towns;
}
// Four colours above « none »: the thresholds follow the distribution, so that a quiet week is still readable.
export function setLevels(towns:Town[],from:number,to:number,kind:MapKind|null):void{
 for(const t of towns)t.value=sumNotices(t.events,from,to,kind);
 const v=towns.map(t=>t.value).filter(Boolean).sort((a,b)=>a-b),q=(p:number)=>v[Math.floor(v.length*p)]??1;
 const cuts=[1,Math.max(2,q(.62)),Math.max(3,q(.92)),Math.max(5,q(.99))];
 for(let i=1;i<4;i++)if(cuts[i]!<=cuts[i-1]!)cuts[i]=cuts[i-1]!+1;
 for(const t of towns)t.target=cuts.filter(c=>t.value>=c).length;
}

// The commune chosen by a click or a tap. A mouse takes exactly the one under it, the one outlined. A finger is wider than many
// communes outside Île-de-France: it takes the busiest one it covers, unless the one under it is named on the map or large enough.
export function townAt(towns:readonly Town[],px:number,py:number,v:View,hit:(t:Town,x:number,y:number)=>boolean,finger:boolean):Town|null{
 const x=(px-v.x)/v.k,y=(py-v.y)/v.k,t=towns.find(t=>x>=t.box[0]&&x<=t.box[2]&&y>=t.box[1]&&y<=t.box[3]&&hit(t,x,y))??null;
 if(!finger||!t||t.big||Math.max(t.box[2]-t.box[0],t.box[3]-t.box[1])*v.k>=FINGER)return t;
 return towns.reduce((best,o)=>o.value>best.value&&Math.hypot(o.mid[0]*v.k+v.x-px,o.mid[1]*v.k+v.y-py)<=FINGER/2?o:best,t);
}

export class NoticeMap{
 private cx:CanvasRenderingContext2D;private hit:CanvasRenderingContext2D;private cv:HTMLCanvasElement;private o:MapOptions;
 private towns:Town[]=[];private order:Town[]=[];private lines=new Path2D();private w=0;private h=0;private d=1;
 private v:View={k:.1,x:0,y:0};private home:View|null=null;private raf=0;private fly=0;private fade=0;private hover:Town|null=null;
 private aim:View|null=null;// where a movement ends, while it lasts
 private zone='';private selected:Town|null=null;private calm:boolean;private stop:(()=>void)[]=[];
 constructor(canvas:HTMLCanvasElement,options:MapOptions){
  this.cv=canvas;this.o=options;this.cx=canvas.getContext('2d')!;this.hit=document.createElement('canvas').getContext('2d')!;
  this.calm=matchMedia('(prefers-reduced-motion:reduce)').matches;this.listen();
 }
 destroy(){for(const f of this.stop)f();cancelAnimationFrame(this.raf);cancelAnimationFrame(this.fly);cancelAnimationFrame(this.fade)}
 load(towns:Town[]){this.towns=towns;this.lines=new Path2D();for(const t of towns)this.lines.addPath(t.shape);
  // Names are written in this order, each where there is room: outside Île-de-France the busiest first (Bordeaux before Mérignac).
  const month=(t:Town)=>this.o.home||!t.big?0:sumNotices(t.events,0,99);
  this.order=[...towns].sort((a,b)=>+b.big-+a.big||month(b)-month(a)||(b.box[2]-b.box[0])-(a.box[2]-a.box[0]))}
 private inZone=(t:Town)=>!this.zone||t.code.startsWith(this.zone);
 resize(w:number,h:number){
  if(!w||!h||(w===this.w&&h===this.h))return;
  // The card under the map gains or loses a line: the box changes height. The map fits its zone again only if it was showing it whole;
  // brought closer, it keeps what was in its middle.
  const first=!this.home,old=first?null:this.rest(),at=this.aim??this.v,still=!old||(at.k===old.k&&at.x===old.x&&at.y===old.y),dx=(w-this.w)/2,dy=(h-this.h)/2;this.w=w;this.h=h;this.d=Math.min(2,devicePixelRatio||1);
  this.cv.width=Math.round(w*this.d);this.cv.height=Math.round(h*this.d);this.home=this.start();
  const moved=(v:View)=>({k:v.k,x:v.x+dx,y:v.y+dy});
  if(still){cancelAnimationFrame(this.fly);this.aim=null;this.v={...this.rest()}}else{this.v=moved(this.v);if(this.aim)this.aim=moved(this.aim)}
  // The very first drawing waits for its colours, asked in the same instant: drawn once, not twice.
  if(first)this.dirty();else this.draw();
 }
 private rest=():View=>this.zone?this.fit():this.home!;
 private start():View{
  if(!this.o.home)return this.fit(this.towns);
  const k=Math.min(this.w/2350,this.h/2350);return {k,x:this.w/2-2300*k,y:this.h/2-1760*k};
 }
 private fit(z:readonly Town[]=this.towns.filter(this.inZone)):View{
  const b=[0,1,2,3].map(i=>z.reduce((n,t)=>i<2?Math.min(n,t.box[i]!):Math.max(n,t.box[i]!),i<2?1e9:-1e9)) as [number,number,number,number];
  const pad=24,w=this.w-pad*2,h=this.h-pad*2,k=Math.min(w/(b[2]-b[0]),h/(b[3]-b[1]),1);
  return {k,x:pad+(w-(b[2]-b[0])*k)/2-b[0]*k,y:pad+(h-(b[3]-b[1])*k)/2-b[1]*k};
 }
 setZone(zone:string,ms=700){this.zone=zone;if(this.home)this.to(this.rest(),ms)}
 select(t:Town|null,centre=false){
  this.selected=t;if(!t||!centre||!this.home)return this.dirty();
  const k=this.v.k<this.home.k*1.9?this.home.k*2:this.v.k;
  this.to({k,x:this.w*.52-t.mid[0]*k,y:this.h*.48-t.mid[1]*k},620);
 }
 zoom(f:number,px=this.w/2,py=this.h/2){const k=this.limit(this.v.k*f),r=k/this.v.k;this.to({k,x:px-(px-this.v.x)*r,y:py-(py-this.v.y)*r},260)}
 private limit=(k:number)=>Math.min(1.2,Math.max((this.home?.k??.1)*.85,k));
 // Every commune goes to its new colour; at once when `ms` is 0.
 recolour(ms=420){
  cancelAnimationFrame(this.fade);if(this.calm||!ms){for(const t of this.towns)t.level=t.target;return this.dirty()}
  const t0=performance.now();for(const t of this.towns)t.from=t.level;
  const step=(n:number)=>{let on=false;for(const t of this.towns){const p=Math.min(1,Math.max(0,(n-t0)/ms));t.level=t.from+(t.target-t.from)*p*(2-p);if(p<1)on=true}this.draw();if(on)this.fade=requestAnimationFrame(step)};
  this.fade=requestAnimationFrame(step);
 }
 private to(v:View,ms:number){
  cancelAnimationFrame(this.fly);this.aim=null;this.touch(v);if(this.calm||!ms||(v.k===this.v.k&&v.x===this.v.x&&v.y===this.v.y)){this.v={...v};return this.dirty()}
  const a=this.v,t0=performance.now(),c0=[(this.w/2-a.x)/a.k,(this.h/2-a.y)/a.k] as const;this.aim={...v};
  const step=(n:number)=>{const g=this.aim??this.v,cx=this.w/2,cy=this.h/2,c1=[(cx-g.x)/g.k,(cy-g.y)/g.k] as const,p=Math.min(1,(n-t0)/ms),e=1-(1-p)**3,k=a.k*(g.k/a.k)**e;
   if(p<1){this.v={k,x:cx-(c0[0]+(c1[0]-c0[0])*e)*k,y:cy-(c0[1]+(c1[1]-c0[1])*e)*k};this.fly=requestAnimationFrame(step)}else{this.v=g;this.aim=null}this.dirty()};
  this.fly=requestAnimationFrame(step);
 }
 // One finger scrolls the page; once the map is zoomed in, it moves the map.
 private touch(v:View){this.cv.style.touchAction=this.home&&v.k>this.home.k*1.2?'none':'pan-y'}
 dirty(){if(!this.raf)this.raf=requestAnimationFrame(()=>{this.raf=0;this.draw()})}
 private draw(){
  const {cx,v,w,h,d}=this;if(!w)return;const s=v.k*d;
  cx.setTransform(1,0,0,1,0,0);cx.fillStyle=NIGHT.bg;cx.fillRect(0,0,this.cv.width,this.cv.height);cx.setTransform(s,0,0,s,v.x*d,v.y*d);
  const x0=-v.x/v.k,y0=-v.y/v.k,x1=(w-v.x)/v.k,y1=(h-v.y)/v.k,seen=(t:Town)=>t.box[2]>x0&&t.box[0]<x1&&t.box[3]>y0&&t.box[1]<y1;
  const hot=new Path2D();let any=false;
  for(const t of this.towns){if(!seen(t))continue;const z=this.inZone(t);cx.globalAlpha=z?1:.28;cx.fillStyle=colour(t.level);cx.fill(t.shape);if(z&&t.level>2.6){hot.addPath(t.shape);any=true}}
  cx.globalAlpha=1;cx.strokeStyle=NIGHT.bg;cx.lineWidth=1/v.k;cx.lineJoin='round';cx.stroke(this.lines);
  if(any){cx.save();cx.globalCompositeOperation='lighter';cx.globalAlpha=.17;cx.shadowColor=HOT.fill;cx.shadowBlur=26*d;cx.fillStyle=HOT.fill;cx.fill(hot);cx.restore()}
  for(const t of [this.hover,this.selected])if(t){cx.strokeStyle=NIGHT.ink;cx.lineWidth=(t===this.hover?2:3.4)/v.k;cx.stroke(t.shape)}
  this.labels(seen);
  const m=this.selected?.mid;this.o.onMove(m?{x:m[0]*v.k+v.x,y:m[1]*v.k+v.y}:null,w);
 }
 private labels(seen:(t:Town)=>boolean){
  const {cx,v,w,h,d}=this;cx.setTransform(d,0,0,d,0,0);cx.textAlign='center';cx.textBaseline='middle';const put:[number,number,number][]=[];
  for(const t of this.order){
   const sel=t===this.selected,strong=t.big||sel;if(!strong&&v.k<.22)continue;if(!seen(t))continue;
   cx.font=`${strong?650:550} ${strong?16:14}px ${this.o.font}`;const m=cx.measureText(t.name).width,room=(t.box[2]-t.box[0])*v.k;
   if(!strong&&m>room*.92)continue;
   const x=t.mid[0]*v.k+v.x,y=t.mid[1]*v.k+v.y;if(x-m/2<6||x+m/2>w-6||y>h-10||y<12||(x+m/2>w-76&&y<106))continue;// never half under + and −
   if(put.some(p=>Math.abs(p[0]-x)<(p[2]+m)/2+6&&Math.abs(p[1]-y)<19))continue;put.push([x,y,m]);
   const on=m<room*.9&&t.level>3.4&&this.inZone(t);cx.fillStyle=on?HOT.on:NIGHT.ink;
   if(!on){cx.strokeStyle=NIGHT.bg;cx.lineWidth=3.5;cx.strokeText(t.name,x,y)}cx.fillText(t.name,x,y);
  }
 }
 private under=(px:number,py:number,finger=false)=>townAt(this.towns,px,py,this.v,(t,x,y)=>this.hit.isPointInPath(t.shape,x,y),finger);
 private listen(){
  const cv=this.cv,pts=new Map<number,[number,number]>();let moved=0,last:{m:[number,number];g:number}|null=null;
  const on=<K extends keyof HTMLElementEventMap>(k:K,f:(e:HTMLElementEventMap[K])=>void,o?:AddEventListenerOptions)=>{cv.addEventListener(k,f as EventListener,o);this.stop.push(()=>cv.removeEventListener(k,f as EventListener,o))};
  const at=(e:MouseEvent):[number,number]=>{const r=cv.getBoundingClientRect();return [e.clientX-r.left,e.clientY-r.top]};
  on('pointerdown',e=>{cancelAnimationFrame(this.fly);this.aim=null;pts.set(e.pointerId,at(e));moved=0;last=null;try{cv.setPointerCapture(e.pointerId)}catch{/* a pointer already released */}});
  on('pointermove',e=>{
   const p=at(e),q=pts.get(e.pointerId);
   if(!q){const t=this.under(...p);if(t!==this.hover){this.hover=t;cv.style.cursor=t?'pointer':'grab';this.dirty()}return}
   if(pts.size===1){moved+=Math.abs(p[0]-q[0])+Math.abs(p[1]-q[1]);if(moved>5){this.v={k:this.v.k,x:this.v.x+p[0]-q[0],y:this.v.y+p[1]-q[1]};cv.style.cursor='grabbing';this.dirty()}pts.set(e.pointerId,p);return}
   pts.set(e.pointerId,p);moved=99;const [a,b]=[...pts.values()] as [[number,number],[number,number]],m:[number,number]=[(a[0]+b[0])/2,(a[1]+b[1])/2],g=Math.hypot(a[0]-b[0],a[1]-b[1]);
   if(last){const k=this.limit(this.v.k*g/last.g),r=k/this.v.k;this.v={k,x:m[0]-(last.m[0]-this.v.x)*r,y:m[1]-(last.m[1]-this.v.y)*r};this.dirty()}last={m,g};
  });
  const up=(e:PointerEvent)=>{const tap=pts.size===1&&moved<=5&&e.type==='pointerup';pts.delete(e.pointerId);last=null;cv.style.cursor='grab';this.touch(this.v);if(tap){const t=this.under(...at(e),!this.o.home&&e.pointerType!=='mouse');if(t)this.o.onPick(t)}};
  on('pointerup',up);on('pointercancel',up);on('pointerleave',()=>{this.hover=null;this.dirty()});
  // The wheel scrolls the page; with Ctrl or Cmd (and the trackpad pinch) it zooms the map.
  on('wheel',e=>{if(!e.ctrlKey&&!e.metaKey)return;e.preventDefault();cancelAnimationFrame(this.fly);this.aim=null;const p=at(e),k=this.limit(this.v.k*Math.exp(-e.deltaY*.01)),r=k/this.v.k;this.v={k,x:p[0]-(p[0]-this.v.x)*r,y:p[1]-(p[1]-this.v.y)*r};this.dirty()},{passive:false});
  on('dblclick',e=>this.zoom(1.7,...at(e)));
 }
}
