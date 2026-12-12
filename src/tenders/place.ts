// Place of performance of a BOAMP notice, read only from what the notice DECLARES as its place of performance — never
// from the buyer's address (owner decision, 7 Dec. 2026: « lieu d'exécution lu sans deviner »). The API's
// code_departement field lists the departments where the notice was PUBLISHED, not where the work is done, and its
// code_departement_prestation field is empty: the place is read in the notice itself (`donnees`), field by field.
//
// A declared place gives departments in four exact ways, and only these:
//  - a French postal code (5 digits, standalone) → its department (97x overseas, 20xxx Corsica: 200/201 → 2A, 202/206 → 2B);
//  - an official NUTS 3 code (FRxxx, GISCO NUTS 2024: one department each) → that department;
//  - a department code written in brackets « (40) » or a department's exact name (the whole field, or « Département de … »);
//  - a region's exact name (the whole field) → its departments, kept only when nothing more precise was declared.
// A town name alone (« Laval », « LE MANS ») is never resolved: two towns can share a name. Nothing → place unknown.
import {DEPARTMENTS} from '../discovery/geo-fr.ts';

// NUTS 3 (2024) → department, 101 of 101, matched by exact name against GISCO's list.
export const NUTS3:Readonly<Record<string,string>>=Object.freeze({
 FR101:'75',FR102:'77',FR103:'78',FR104:'91',FR105:'92',FR106:'93',FR107:'94',FR108:'95',FRB01:'18',FRB02:'28',
 FRB03:'36',FRB04:'37',FRB05:'41',FRB06:'45',FRC11:'21',FRC12:'58',FRC13:'71',FRC14:'89',FRC21:'25',FRC22:'39',
 FRC23:'70',FRC24:'90',FRD11:'14',FRD12:'50',FRD13:'61',FRD21:'27',FRD22:'76',FRE11:'59',FRE12:'62',FRE21:'02',
 FRE22:'60',FRE23:'80',FRF11:'67',FRF12:'68',FRF21:'08',FRF22:'10',FRF23:'51',FRF24:'52',FRF31:'54',FRF32:'55',
 FRF33:'57',FRF34:'88',FRG01:'44',FRG02:'49',FRG03:'53',FRG04:'72',FRG05:'85',FRH01:'22',FRH02:'29',FRH03:'35',
 FRH04:'56',FRI11:'24',FRI12:'33',FRI13:'40',FRI14:'47',FRI15:'64',FRI21:'19',FRI22:'23',FRI23:'87',FRI31:'16',
 FRI32:'17',FRI33:'79',FRI34:'86',FRJ11:'11',FRJ12:'30',FRJ13:'34',FRJ14:'48',FRJ15:'66',FRJ21:'09',FRJ22:'12',
 FRJ23:'31',FRJ24:'32',FRJ25:'46',FRJ26:'65',FRJ27:'81',FRJ28:'82',FRK11:'03',FRK12:'15',FRK13:'43',FRK14:'63',
 FRK21:'01',FRK22:'07',FRK23:'26',FRK24:'38',FRK25:'42',FRK26:'69',FRK27:'73',FRK28:'74',FRL01:'04',FRL02:'05',
 FRL03:'06',FRL04:'13',FRL05:'83',FRL06:'84',FRM01:'2A',FRM02:'2B',FRY10:'971',FRY20:'972',FRY30:'973',FRY40:'974',
 FRY50:'976',
});
const CODES=new Set(DEPARTMENTS.map(d=>d.code));
const fold=(s:string)=>s.normalize('NFD').replace(/[̀-ͯ]/g,'').replace(/[’'`]/g,' ').replace(/[-_]+/g,' ').toLowerCase().replace(/\s+/g,' ').trim();
const BY_NAME=new Map(DEPARTMENTS.map(d=>[fold(d.name),d.code]));
const REGION_DEPTS=new Map<string,string[]>();
for(const d of DEPARTMENTS){const k=fold(d.region);REGION_DEPTS.set(k,[...(REGION_DEPTS.get(k)??[]),d.code])}
REGION_DEPTS.set('ile de france',REGION_DEPTS.get(fold('Île-de-France'))??[]);

export type PlaceSource='code_postal'|'nuts'|'departement'|'region';
export type Place={departments:string[];source:PlaceSource|null};
export const UNKNOWN_PLACE:Place=Object.freeze({departments:[],source:null}) as Place;

export function postalDepartment(cp:string):string|null{
 if(!/^\d{5}$/.test(cp))return null;
 if(cp.startsWith('97')){const d=cp.slice(0,3);return CODES.has(d)?d:null}
 if(cp.startsWith('20')){const p=cp.slice(0,3);return p==='200'||p==='201'?'2A':p==='202'||p==='206'?'2B':null}
 const d=cp.slice(0,2);return d!=='00'&&d!=='96'&&d!=='98'&&d!=='99'&&CODES.has(d)?d:null;
}

type Found={dept:Set<string>;region:Set<string>;sources:Set<PlaceSource>};
const found=():Found=>({dept:new Set(),region:new Set(),sources:new Set()});

/** One declared place, as free text (FNS « lieuExecution », a MAPA street field) or a structured code. */
export function readPlaceText(raw:string,f:Found=found()):Found{
 const text=raw.replace(/\s+/g,' ').trim();if(!text)return f;
 for(const m of text.matchAll(/(?<![A-Z0-9])FR[A-Z0-9]{3}(?![A-Z0-9])/g)){const d=NUTS3[m[0]];if(d){f.dept.add(d);f.sources.add('nuts')}}
 for(const m of text.matchAll(/(?<![\d,.])\d{5}(?![\d,.]|\s?(?:€|euros?|eur\b|m2|m²|ml|km|kg|t\b|h\b|heures?|habitants?|exemplaires?|unit))/gi)){
  const d=postalDepartment(m[0]);if(d){f.dept.add(d);f.sources.add('code_postal')}}
 for(const m of text.matchAll(/\((\d{2,3}|2[AB])\)/gi)){const c=m[1].toUpperCase();if(CODES.has(c)){f.dept.add(c);f.sources.add('departement')}}
 // Exact names: the whole field, a field after a NUTS prefix (« FRG04 - Sarthe »), or « Département de l'Aveyron ».
 const parts=[text,...text.split(/\s[-–]\s|,/)].map(fold).map(p=>p.replace(/^fr[a-z0-9]{1,3}\s+/,'').replace(/^(?:le |la |les )?departement (?:de la |de l |du |des |de |d )?/,'').trim());
 for(const p of parts){
  const d=BY_NAME.get(p);if(d){f.dept.add(d);f.sources.add('departement');continue}
  const r=REGION_DEPTS.get(p.replace(/^(?:la )?region /,''));if(r){r.forEach(x=>f.region.add(x));f.sources.add('region')}
 }
 return f;
}

/** Combines every declared place of a notice: departments when any is declared, else a declared region, else unknown. */
export function placeOf(texts:readonly string[]):Place{
 const f=found();for(const t of texts)readPlaceText(t,f);
 if(f.dept.size){
  const source:PlaceSource=f.sources.has('code_postal')?'code_postal':f.sources.has('nuts')?'nuts':'departement';
  return {departments:[...f.dept].sort(),source};
 }
 if(f.region.size)return {departments:[...f.region].sort(),source:'region'};
 return {departments:[],source:null};
}

// Owner decision (12 Dec. 2026, zone of the BOAMP watch): a notice is in the client's zone when its place of performance is
// in the zone by the SAME rule as the fiches (src/autoverify/rules.ts inZone: the main department, a postal code of the
// zone's arrondissements, or « département|commune » among the zone's communes). The commune is read only next to its postal
// code, as the notice writes it (eForms CityName + PostalZone of one address, MAPA cp + ville, « 77100 Meaux » or
// « Meaux (77100) » in a free-text field). A town name alone is still never resolved.
export type ExecPlace={cp:string;dep:string;commune:string|null};
export const MAX_EXEC_PLACES=20;
const NAME=/^[A-Za-zÀ-ÖØ-öø-ÿŒœ][A-Za-zÀ-ÖØ-öø-ÿŒœ'’ -]{0,58}[A-Za-zÀ-ÖØ-öø-ÿŒœ]$/;
const STOP=/\b(?:rue|avenue|bd|boulevard|chemin|route|place|all[ée]e|impasse|quai|bp|cs|tel|t[ée]l[ée]phone|fax|site|lot|b[aâ]timent)\b/i;
/** The commune as written, without « CEDEX » and its number, or null when it is not a plain name. */
export function communeName(raw:string|null|undefined):string|null{
 if(typeof raw!=='string')return null;
 const s=raw.replace(/\s+/g,' ').replace(/\s+cedex(?:\s+\d{1,2})?\s*$/i,'').trim();
 return NAME.test(s)&&!STOP.test(s)?s:null;
}
export function execPlace(cp:unknown,commune:unknown):ExecPlace|null{
 if(typeof cp!=='string')return null;const c=cp.trim();const dep=postalDepartment(c);if(!dep)return null;
 return {cp:c,dep,commune:communeName(typeof commune==='string'?commune:null)};
}
/** « 77100 Meaux », « 77100 - MEAUX », « Meaux (77100) », or a postal code alone on its line followed by the commune alone on
 * the next one, in a free-text place, one line or comma-separated part at a time. */
export function execPlacesInText(raw:string):ExecPlace[]{
 const out:ExecPlace[]=[];
 const lines=raw.split(/[\n\r,;]+/).map(l=>l.replace(/\s+/g,' ').trim()).filter(Boolean);
 for(let i=0;i<lines.length;i++){
  const line=lines[i];
  if(/^\d{5}$/.test(line)&&i+1<lines.length&&communeName(lines[i+1])){const q=execPlace(line,lines[i+1]);if(q){out.push(q);i++;continue}}
  const a=line.match(/(?<![\d,.])(\d{5})\s*[-–]?\s*([A-Za-zÀ-ÖØ-öø-ÿŒœ][A-Za-zÀ-ÖØ-öø-ÿŒœ'’ -]*)$/);
  const b=line.match(/^([A-Za-zÀ-ÖØ-öø-ÿŒœ][A-Za-zÀ-ÖØ-öø-ÿŒœ'’ -]*?)\s*\((\d{5})\)$/);
  const p=a?execPlace(a[1],a[2]):b?execPlace(b[2],b[1]):null;
  if(p)out.push(p);
  else if(/^\d{5}$/.test(line)){const q=execPlace(line,null);if(q)out.push(q)} // a postal code alone on its line
 }
 return out;
}
/** Unique places (a named place wins over the same postal code without a name), at most MAX_EXEC_PLACES. */
export function uniqueExecPlaces(list:readonly ExecPlace[]):ExecPlace[]{
 const named=new Map<string,ExecPlace>();const bare=new Map<string,ExecPlace>();
 for(const p of list){if(p.commune){const k=`${p.cp}|${p.commune.toLowerCase()}`;if(!named.has(k))named.set(k,p)}else if(!bare.has(p.cp))bare.set(p.cp,p)}
 const cps=new Set([...named.values()].map(p=>p.cp));
 return [...named.values(),...[...bare.values()].filter(p=>!cps.has(p.cp))].slice(0,MAX_EXEC_PLACES);
}
