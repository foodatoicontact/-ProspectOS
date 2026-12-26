// The live map of the public homepage (owner decision, 21 Dec. 2026; one region at a time since 26 Dec., see map-regions.ts):
// how many official notices each commune of the region had, day by day, over the last 30 days. Counts only — never a company, a SIREN, a person or an address.
// Pure functions, shared by the server route (app/api/public/carte), the browser (matching an outline to its counts) and
// the script that builds the committed files (scripts/build-home-map.ts).
export const MAP_DEPARTMENTS=['75','77','78','91','92','93','94','95'] as const;
export type MapDepartment=typeof MAP_DEPARTMENTS[number];
// The three events the homepage speaks of, in this order: a number of the payload is an index of this list.
export const MAP_KINDS=['VENTE_FONDS','CREATION','TRANSFERT_SIEGE'] as const;
export type MapKind=0|1|2;
export const MAP_DAYS=30;
// Under this many notices in 30 days the database is not a real collection (a preview, an incident): the recorded figures
// are shown instead, with their own dates. A normal month is about 7 000 in Île-de-France; elsewhere, the same share (one
// seventh) of the month recorded for the region.
export const MIN_LIVE_NOTICES=1000;
export const minLive=(recorded:NoticesPayload)=>Math.min(MIN_LIVE_NOTICES,Math.round(totalNotices(recorded)/7));

export type NoticeRow={department:string|null;commune:string|null;kind:string;published_on:string;postal_code?:string|null};
// A notice carries the department of its commercial court, not always that of the commune: Montbéliard (Doubs) is published in
// Belfort, Dinan (Côtes-d'Armor) in Saint-Malo, Sélestat (Bas-Rhin) in Colmar. The postal code of the address says the department;
// without one, or outside the region (Corsica's « 20 » included), the court's is kept.
export function departmentOf(r:NoticeRow,departments:readonly string[]):string|null{
 const p=/^\d{5}$/.test(r.postal_code??'')?r.postal_code!.slice(0,2):null;return p&&departments.includes(p)?p:r.department;
}
// towns: « 77|meaux » → [day, kind, count, day, kind, count…], day 0 being the oldest of the window; `to` is its last day.
export type NoticesPayload={to:string;days:number;source:'live'|'recorded';towns:Record<string,number[]>};

const fold=(s:string)=>s.normalize('NFD').replace(/[\u0300-\u036f]/g,'').toLowerCase().replace(/œ/g,'oe').replace(/[^a-z]+/g,' ').trim();
// Same commune under two spellings (the notice's and the outline's).
const RENAMED:Record<string,string>={'evry courcouronnes':'evry','saint ouen sur seine':'saint ouen'};
export function townKey(department:string,commune:string):string{
 if(department==='75')return '75|paris';
 // « Lyon 3e Arrondissement » is Lyon; Lomme and Hellemmes are parts of Lille. The whole name, never its first word: a notice of
 // transfer may give two communes in one name, the old one then the new one.
 if(department==='69'||department==='13'){const city=/^(lyon|marseille)(?: e| er| eme| ere| nd)?(?: arrondissement)?$/.exec(fold(commune));if(city)return `${department}|${city[1]}`}
 if(department==='59'&&/^(lille|lomme|hellemmes)(?: lille)?$/.test(fold(commune)))return '59|lille';
 const n=fold(commune).replace(/\s*\bcedex\b.*$/,'').replace(/^st /,'saint ').replace(/^ste /,'sainte ').replace(/^(le|la|les|l) /,'');
 return `${department}|${RENAMED[n]??n}`;
}

const DAY=86400000;
export const dayBefore=(iso:string,n:number)=>new Date(Date.parse(`${iso}T00:00:00Z`)-n*DAY).toISOString().slice(0,10);

// The last 30 published days, ending on the most recent notice read (not on today: nothing is published at weekends).
export function buildNotices(rows:readonly NoticeRow[],source:NoticesPayload['source'],departments:readonly string[]=MAP_DEPARTMENTS):NoticesPayload|null{
 const kept=rows.filter(r=>r.department&&r.commune&&departments.includes(r.department)&&(MAP_KINDS as readonly string[]).includes(r.kind)&&/^\d{4}-\d{2}-\d{2}$/.test(r.published_on));
 if(!kept.length)return null;
 const to=kept.reduce((m,r)=>r.published_on>m?r.published_on:m,'');
 const start=Date.parse(`${dayBefore(to,MAP_DAYS-1)}T00:00:00Z`);
 const n=new Map<string,Map<number,number>>();
 for(const r of kept){
  const day=(Date.parse(`${r.published_on}T00:00:00Z`)-start)/DAY;if(day<0)continue;
  const key=townKey(departmentOf(r,departments)!,r.commune!);const code=day*3+(MAP_KINDS as readonly string[]).indexOf(r.kind);
  const t=n.get(key)??new Map<number,number>();t.set(code,(t.get(code)??0)+1);n.set(key,t);
 }
 const towns:Record<string,number[]>={};
 for(const key of [...n.keys()].sort())towns[key]=[...n.get(key)!].sort((a,b)=>a[0]-b[0]).flatMap(([code,c])=>[Math.floor(code/3),code%3,c]);
 return {to,days:MAP_DAYS,source,towns};
}

export function sumNotices(e:readonly number[],from:number,to:number,kind:MapKind|null=null):number{
 let n=0;for(let i=0;i<e.length;i+=3)if(e[i]!>=from&&e[i]!<=to&&(kind===null||e[i+1]===kind))n+=e[i+2]!;return n;
}
// Owner decision (22 Dec. 2026): the home map is a shop window. The commune it opens on is drawn at random among those
// with at least SHOWCASE_MIN notices over the period shown, so the example is representative. No figure is changed or
// rounded: only the commune is chosen. A commune the visitor picks shows its own figures, however small. If none reaches
// the threshold, the busiest commune of the period.
export const SHOWCASE_MIN=10;
export function showcaseTown<T extends {events:readonly number[]}>(towns:readonly T[],from:number,to:number,rnd:()=>number=Math.random):T|null{
 const ok=towns.filter(t=>sumNotices(t.events,from,to)>=SHOWCASE_MIN);
 if(ok.length)return ok[Math.min(ok.length-1,Math.floor(rnd()*ok.length))]!;
 let best:T|null=null,n=-1;for(const t of towns){const v=sumNotices(t.events,from,to);if(v>n){best=t;n=v}}return best;
}
export const totalNotices=(p:NoticesPayload)=>Object.values(p.towns).reduce((n,e)=>n+sumNotices(e,0,p.days-1),0);

const PAGE=1000,MAX_PAGES=30;
// Reads the table page by page. A few days more than the window: it ends on the last published day, not always today.
export async function collectNotices(read:(since:string,from:number,to:number)=>Promise<NoticeRow[]>,today:string,departments:readonly string[]=MAP_DEPARTMENTS):Promise<NoticesPayload|null>{
 const rows:NoticeRow[]=[];const since=dayBefore(today,MAP_DAYS+4);
 for(let i=0;i<MAX_PAGES;i++){const page=await read(since,i*PAGE,(i+1)*PAGE-1);rows.push(...page);if(page.length<PAGE)break}
 return buildNotices(rows,'live',departments);
}
export const isLive=(p:NoticesPayload|null,min=MIN_LIVE_NOTICES):p is NoticesPayload=>p!==null&&totalNotices(p)>=min;
