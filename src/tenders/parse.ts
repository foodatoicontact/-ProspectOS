// Reads one BOAMP record into the closed list of fields ProspectOS keeps (owner decision, 7 Dec. 2026). The raw
// `donnees` JSON of a notice holds the buyer's contacts (a person's name, phone, e-mail): it is read in memory to find
// the purchase codes, the lots and the place of performance, then dropped. Nothing outside the fields below leaves
// this function — tests/boamp-watch.test.ts proves that no contact of the samples survives.
//
// Three families of notices, three layouts:
//  - FNS (French national form): initial.natureMarche {intitule, codeCPV, lieuExecution}, initial.lots.lot[];
//  - JOUE in eForms: ContractNotice › cac:ProcurementProject (and each cac:ProcurementProjectLot) › cbc:Name,
//    cac:MainCommodityClassification, cac:RealizedLocation › cac:Address (PostalZone, CountrySubentityCode = NUTS);
//  - MAPA (small notices): initial.description {objet, lieuExecution | lieuExecutionLivraison | lieuLivraison},
//    initial.lots.lot[] — no purchase code.
// The organisation blocks (organisme, efac:Organizations) are never read: the buyer's address is not the place of work.
import {BOAMP_TABLE_VERSION,matchNotice,type ParsedLot,type ParsedNotice,type Matched} from './table.ts';
import {placeOf,execPlace,execPlacesInText,uniqueExecPlaces,type ExecPlace,type Place} from './place.ts';

const IDWEB=/^\d{2}-\d{1,8}$/;
const NOTICE_URL=/^https:\/\/www\.boamp\.fr\/pages\/avis\/\?q=idweb:\d{2}-\d{1,8}$/;
const DAY=/^\d{4}-\d{2}-\d{2}$/;
const FAMILIES=new Set(['FNS','JOUE','MAPA']);
const TYPES=new Set(['TRAVAUX','SERVICES','FOURNITURES']);

type Obj=Record<string,unknown>;
const obj=(v:unknown):Obj=>v&&typeof v==='object'&&!Array.isArray(v)?v as Obj:{};
const arr=(v:unknown):unknown[]=>Array.isArray(v)?v:v==null?[]:[v];
const clip=(s:string,n:number)=>s.length>n?`${s.slice(0,n-1)}…`:s;
// The API writes some names with HTML entities (« d&#039;Argenteuil »): decoded, never rendered as HTML.
const ENT:Record<string,string>={amp:'&',quot:'"',apos:"'",lt:'<',gt:'>',nbsp:' '};
export const decode=(s:string)=>s.replace(/&(#\d{1,6}|#x[0-9a-f]{1,5}|[a-z]{2,6});/gi,(m,e:string)=>{
 if(e[0]==='#'){const c=e[1]==='x'||e[1]==='X'?parseInt(e.slice(2),16):parseInt(e.slice(1),10);return c>31&&c<0x110000?String.fromCodePoint(c):m}
 return ENT[e.toLowerCase()]??m});
const line=(s:unknown,n=300)=>typeof s==='string'?clip(decode(s).replace(/\s+/g,' ').trim(),n):'';
// An eForms text: a plain string, {#text}, or a list of languages (French first).
function txt(v:unknown):string{
 if(Array.isArray(v)){const fr=v.find(x=>obj(x)['@languageID']==='FRA');return txt(fr??v[0])}
 if(typeof v==='string')return v;
 const t=obj(v)['#text'];return typeof t==='string'?t:'';
}
const cpvOf=(v:unknown)=>{const c=txt(v).trim();return /^\d{8}(-\d)?$/.test(c)?c.slice(0,8):null};

type Read=ParsedNotice&{places:string[];exec:ExecPlace[]};

function readFns(j:Obj):Read{
 const ini=obj(j.initial),nm=obj(ini.natureMarche);
 const lots:ParsedLot[]=[];const places:string[]=[];
 if(typeof nm.lieuExecution==='string')places.push(nm.lieuExecution);
 const exec:ExecPlace[]=[];
 for(const l of arr(obj(ini.lots).lot).map(obj)){
  lots.push({num:line(l.numLot,10)||null,title:line(l.intitule)||line(l.description),cpv:cpvOf(obj(obj(l.codeCPV).objetPrincipal).classPrincipale)});
  if(typeof l.lieuExecutionLivraison==='string')places.push(l.lieuExecutionLivraison);
 }
 for(const t of places)exec.push(...execPlacesInText(t));
 return {title:line(nm.intitule),cpv:cpvOf(obj(obj(nm.codeCPV).objetPrincipal).classPrincipale),lots,types:[],places,exec};
}

function addressTexts(a:Obj):string[]{
 const out:string[]=[];
 const cp=txt(a['cbc:PostalZone']);if(cp)out.push(cp);
 const nuts=txt(a['cbc:CountrySubentityCode']);if(nuts)out.push(nuts);
 return out;
}
function realized(project:Obj):string[]{
 return arr(project['cac:RealizedLocation']).map(obj).flatMap(r=>addressTexts(obj(r['cac:Address'])));
}
function realizedExec(project:Obj):ExecPlace[]{
 return arr(project['cac:RealizedLocation']).map(obj).map(r=>{const a=obj(r['cac:Address']);return execPlace(txt(a['cbc:PostalZone']),txt(a['cbc:CityName']))})
  .filter((p):p is ExecPlace=>!!p);
}
function commodity(project:Obj){return cpvOf(obj(arr(project['cac:MainCommodityClassification'])[0])['cbc:ItemClassificationCode'])}

function readEforms(j:Obj):Read{
 const n=obj(Object.values(j).find(v=>v&&typeof v==='object'&&('cac:ProcurementProject' in obj(v)||'cac:ProcurementProjectLot' in obj(v))));
 const main=obj(n['cac:ProcurementProject']);
 const places=realized(main);const exec=realizedExec(main);const lots:ParsedLot[]=[];
 for(const l of arr(n['cac:ProcurementProjectLot']).map(obj)){
  const id=txt(l['cbc:ID']);const p=obj(l['cac:ProcurementProject']);
  places.push(...realized(p));exec.push(...realizedExec(p));
  if(!id.startsWith('LOT'))continue;
  lots.push({num:id.replace(/^LOT-0*/,'')||id,title:line(txt(p['cbc:Name'])),cpv:commodity(p)});
 }
 return {title:line(txt(main['cbc:Name'])),cpv:commodity(main),lots,types:[],places,exec};
}

function mapaPlace(v:unknown):string[]{
 const p=obj(v);const out:string[]=[];
 if(typeof p.cp==='string')out.push(p.cp);
 const voie=obj(p.voie);if(typeof voie.nomvoie==='string')out.push(voie.nomvoie);
 if(typeof p.ville==='string')out.push(p.ville);
 return out;
}
function readMapa(j:Obj):Read{
 const ini=obj(j.initial),d=obj(ini.description);
 const places=[...mapaPlace(d.lieuExecution),...mapaPlace(d.lieuExecutionLivraison),...mapaPlace(d.lieuLivraison)];
 const exec=[d.lieuExecution,d.lieuExecutionLivraison,d.lieuLivraison].map(obj).map(x=>execPlace(x.cp,x.ville)).filter((p):p is ExecPlace=>!!p);
 const lots=arr(obj(ini.lots).lot).map(obj).map(l=>{const t=line(l.description);
  return {num:line(l.numLot,10)||null,title:t,cpv:null}});
 return {title:line(d.objet),cpv:null,lots,types:[],places,exec};
}

export function readDonnees(raw:unknown):Read|null{
 if(typeof raw!=='string'||raw.length>2_000_000)return null;
 let j:Obj;try{j=obj(JSON.parse(raw))}catch{return null}
 if(j.FNSimple)return readFns(obj(j.FNSimple));
 if(j.EFORMS)return readEforms(obj(j.EFORMS));
 if(j.MAPA)return readMapa(obj(j.MAPA));
 return null;
}

/** The closed list of fields kept for one notice. No person: the buyer is an organisation's name only. */
export type BoampNotice={idweb:string;publishedOn:string;deadline:string;title:string;buyerOrg:string;family:string;
 contractTypes:string[];departments:string[];placeSource:Place['source'];execPlaces:ExecPlace[];pubDepartments:string[];trades:string[];corps:string[];
 lots:Matched['lots'];sourceUrl:string;tableVersion:string};

// Publication departments as the API writes them (« 6 », « 20A ») → « 06 », « 2A ». Where the notice was published, not the place.
const DEPT=/^(?:0[1-9]|[1-8]\d|9[0-5]|2[AB]|97[1-6])$/;
export const pubDepartment=(d:string)=>{const x=d.trim().toUpperCase().replace(/^20([AB])$/,'2$1');const y=/^\d$/.test(x)?'0'+x:x;return DEPT.test(y)?y:null};

// One API record (nature APPEL_OFFRE, deadline ahead) → the kept fields, or null when anything needed is missing.
export function toNotice(r:unknown,now:Date):BoampNotice|null{
 const x=obj(r);
 if(x.nature!=='APPEL_OFFRE')return null;
 const idweb=typeof x.idweb==='string'?x.idweb:'';const url=typeof x.url_avis==='string'?x.url_avis:'';
 if(!IDWEB.test(idweb)||!NOTICE_URL.test(url)||!url.endsWith(`idweb:${idweb}`))return null;
 const family=typeof x.famille==='string'&&FAMILIES.has(x.famille)?x.famille:null;
 const published=typeof x.dateparution==='string'&&DAY.test(x.dateparution)?x.dateparution:null;
 const deadline=typeof x.datelimitereponse==='string'?new Date(x.datelimitereponse):null;
 if(!family||!published||!deadline||!Number.isFinite(deadline.getTime())||deadline.getTime()<=now.getTime())return null;
 const buyerOrg=line(x.nomacheteur,200);
 const read=readDonnees(x.donnees);if(!read)return null;
 const types=arr(x.type_marche).filter((t):t is string=>typeof t==='string'&&TYPES.has(t));
 const title=read.title||line(x.objet);if(!title||!buyerOrg)return null;
 const m=matchNotice({...read,title,types});
 if(!m.trades.length)return null;
 const place=placeOf(read.places);
 return {idweb,publishedOn:published,deadline:deadline.toISOString(),title:clip(title,300),buyerOrg,family,contractTypes:types,
  departments:place.departments,placeSource:place.source,execPlaces:place.source?uniqueExecPlaces(read.exec):[],
  pubDepartments:[...new Set(arr(x.code_departement).filter((d):d is string=>typeof d==='string').map(pubDepartment).filter((d):d is string=>!!d))].sort(),trades:m.trades,corps:m.corps,
  lots:m.lots.slice(0,40).map(l=>({num:l.num,title:clip(l.title,200),corps:l.corps})),sourceUrl:url,tableVersion:BOAMP_TABLE_VERSION};
}
