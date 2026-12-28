// What the client sells, from its own words (owner decisions of 23 Dec. 2026): the words of its site or the few words it
// types, crossed with the register's activity code. No AI, no network: words compared with src/onboarding/trade-words.ts.
//  RECOGNISED  the site and the register agree on one trade; the person still confirms it;
//  CLOSE       one to three trades, the likeliest first, and « Aucun des trois »: the person chooses. This is also the answer
//              when the two disagree or when the company was not found — a trade read on the site is never lost;
//  UNKNOWN     nothing in our list: said as such, never forced onto the nearest trade.
// The words after « pour », « aux », « à des » describe the customers, never the trade.
import {TABLE,type Trade} from './target-table.ts';
import {fold,siteWords,tradesByCode} from './trade.ts';
import {isNeighbour,tooBroad,wideCode} from './neighbours.ts';
import {TRADE_WORDS,NOT_TYPOS} from './trade-words.ts';
import {attribute,elements,openTags,withoutBlocks,withoutTags} from '../discovery/html-scan.ts';
import type {ReadPage} from './site-reader.ts';

// `aside`: read from the « services » page or a paragraph — it helps to name the trade, never to withdraw one.
export type Passage={text:string;weight:number;typed?:boolean;aside?:boolean;url?:string};
export type Reading={kind:'RECOGNISED'|'CLOSE'|'UNKNOWN';trades:Trade[];
 // The exact words of the site (never rewritten) that name the first trade, and the customers it names.
 passage:string|null;customers:string|null};
export const MAX_PROPOSALS=3;

// ——— the text of a page ———
const ENTITIES:Record<string,string>={amp:'&',oelig:'œ',nbsp:' ',quot:'"',apos:'’',rsquo:'’',lsquo:'‘',laquo:'«',raquo:'»',eacute:'é',egrave:'è',ecirc:'ê',agrave:'à',acirc:'â',ccedil:'ç',ocirc:'ô',ucirc:'û',icirc:'î',ndash:'–',mdash:'–',euro:'€',lt:' ',gt:' '};
const plain=(s:string)=>withoutTags(s).replace(/[<>]/g,' ').replace(/&(?:#(\d{1,6})|#x([0-9a-f]{1,5})|([a-z][a-z0-9]*));/gi,(_,d,x,n)=>{
 const c=d?Number(d):x?parseInt(x,16):0;if(c)return c>31&&c<0x10ffff&&c!==60&&c!==62?String.fromCodePoint(c):' ';return ENTITIES[(n as string).toLowerCase()]??' '}).replace(/\s+/g,' ').trim();
const MAX_PASSAGES=80;
export function passages(pages:ReadPage[]):Passage[]{
 const out:Passage[]=[],seen=new Set<string>();
 const add=(raw:string|undefined,weight:number,url:string,aside=false)=>{const text=plain(raw??'').slice(0,300);const k=fold(text);if(k.length<3||seen.has(k)||out.length>=MAX_PASSAGES)return;seen.add(k);out.push({text,weight,url,...(aside?{aside}:{})})};
 for(const p of pages){
  const home=p.role?p.role==='home':p===pages[0];if(!home&&p.role!=='services')continue;
  const own=home?1:.7;
  const html=withoutBlocks(p.html);
  for(const t of elements(html,'title')){add(t.inner,1.5*own,p.url,!home);break}
  for(const m of openTags(html,'meta')){const key=(attribute(m.tag,'name')||attribute(m.tag,'property')).toLowerCase();
   if(key==='description'||key==='og:description'||key==='og:title')add(attribute(m.tag,'content'),1.2*own,p.url,!home);if(out.length>=MAX_PASSAGES)break}
  for(const h of elements(html,'h[1-3]')){add(h.inner,(h.name==='h1'?1.3:.7)*own,p.url,!home);if(out.length>=MAX_PASSAGES)break}
  // A site that says little in its headings: its first sentences, for a small weight.
  if(home){let n=0;for(const e of elements(html,'p')){add(e.inner,.4,p.url,true);if(++n===8)break}}
 }
 return out;
}

// ——— words ———
// « bureaux » = « bureau », « experts » = « expert »: a final s or x never matters.
const stem=(w:string)=>w.length>3?w.replace(/[sx]$/,''):w;
export const stems=(s:string)=>fold(s).split(' ').filter(Boolean).map(stem);
const VOCABULARY=new Set<string>();
const compile=(xs:string[]|undefined)=>(xs??[]).map(x=>{const t=stems(x);for(const w of t)if(w.length>=6)VOCABULARY.add(w);return ` ${t.join(' ')} `});
const LEXICON=TABLE.map(trade=>{const w=TRADE_WORDS[trade.key];
 return {trade,sure:compile(w?.sure),maybe:compile(w?.maybe),both:w?.both?[compile(w.both[0]),compile(w.both[1])] as const:null}});
// One wrong, missing, extra or swapped letter in a word of six letters or more — only for what a person types.
export function oneLetterOff(a:string,b:string):boolean{
 if(a===b)return true;const d=a.length-b.length;if(Math.abs(d)>1)return false;
 let i=0;while(i<a.length&&i<b.length&&a[i]===b[i])i++;
 if(d===0)return a.slice(i+1)===b.slice(i+1)||(a[i]===b[i+1]&&a[i+1]===b[i]&&a.slice(i+2)===b.slice(i+2));
 return d>0?a.slice(i+1)===b.slice(i):a.slice(i)===b.slice(i+1);
}
const corrected=(w:string)=>{if(w.length<6||VOCABULARY.has(w)||NOT_TYPOS.has(w))return w;const near=[...VOCABULARY].filter(v=>oneLetterOff(w,v));return near.length===1?near[0]!:w};
// The customers: what follows « pour », « aux », « à des », « auprès de »… up to the next stop. « pour votre » introduces the
// need itself (« pour votre sécurité incendie », « pour tous vos travaux »): it is kept. A comma does not end the list of
// customers (« pour les plombiers, électriciens, menuisiers »).
const CUSTOMERS=/(?:^|[\s,;:(])(?:pour(?!\s+(?:votre|vos|un|une|(?:tout|toute|tous|toutes)\s+(?:votre|vos|types?|travaux))\b)|aux|à\s+des|à\s+(?:tous|toutes)\s+les|au\s+service\s+des|auprès\s+(?:de|des|d’|d')|à\s+destination\s+(?:de|des)|destinée?s?\s+(?:à|aux)|dédiée?s?\s+(?:à|aux))\s+([^.;:|–—()!?]+)/giu;
export function splitCustomers(text:string):{sells:string;customers:string}{
 const customers:string[]=[];
 const sells=text.normalize('NFC').replace(CUSTOMERS,(_,c:string)=>{const who=c.replace(/\s+(?:dans|en|à|au|sur|depuis)\s.*$/iu,'').replace(/^(?:(?:tous|toutes)\s+les|des|les|le|la|l[’'])\s*/iu,'').trim();if(who)customers.push(who);return ' . '});
 return {sells,customers:customers.join(', ')};
}

// « Restauration » is a meal trade, except when it surely means repair: of a thing that is repaired (« restauration de mobilier »),
// or between two works (« négoce, restauration, fabrication »). In those two cases only, the word names no trade (Buro-Espace,
// 26 Dec. 2026: an office furniture seller was announced as a restaurant supplier). « Matériel de restauration, réparation » or
// « pour la restauration du personnel » stay meals. A neutral word takes its place, so that no other word is left alone.
const WORKS="(?:fabrication|réparation|reparation|rénovation|renovation|négoce|negoce|vente|achat|remise en état)";
const REPAIRED="(?:mobiliers?|meubles?|mat[ée]riels?|machines?|tableaux|œuvres?|oeuvres?|objets?|antiquit[ée]s|vitraux|patrimoine|monuments?|b[âa]timents?|b[âa]tis?|fa[çc]ades?|toitures?|charpentes?|boiseries|parquets?|pierres?|sols?|marbres?|peintures?|sculptures?|v[ée]hicules?|voitures?|automobiles?|motos?|bateaux|pianos?|instruments?|livres?|photos?|photographies|films?|tapis|si[èe]ges|fauteuils|bijoux|montres|horloges)";
const REPAIR=new RegExp(`(?<!\\p{L})restauration(?= (?:de |du |des |d[’'])(?:la |l[’'])?${REPAIRED}(?!\\p{L}))|(?<=${WORKS} ?(?:,|/|&|et|ou) ?)restauration(?= ?(?:,|/|&|et|ou) ?${WORKS}(?!\\p{L}))`,'giu');
export const withoutRepair=(text:string)=>text.normalize('NFC').replace(/\s+/g,' ').replace(REPAIR,'remiseenetat');
// « Bienvenue sur notre site web » speaks of the page, not of what the company sells: an estate agency was offered « Agence web » for
// it (28 Dec. 2026). « Nous créons votre site web » and « notre site vitrine à 990 € » stay a trade; so does whatever a person types.
const WEB="(?: (?:internet|web))?";
const THIS_SITE=new RegExp(`(?<!\\p{L})(?:(?:bienvenue (?:sur|dans) (?:le|la|les|notre|mon|votre)|notre|mon|ce)(?: tout)?(?: nouveau| propre)? site(?!${WEB} (?:vitrine|cl[ée]|sur mesure|e-?commerce|pour|dès|à (?:partir|\\d)))${WEB}(?!\\p{L})|(?:le |un )?(?:nouveau )?site${WEB} (?:officiel|en (?:cours de )?(?:construction|maintenance)|(?:de la|de notre) société|de (?:l[’']|notre )entreprise)(?!\\p{L}))`,'giu');
const withoutThisSite=(text:string)=>text.replace(THIS_SITE,'cettepage');

// ——— the decision ———
// « Assurance », « peinture » : a weak word is enough when it is all the person typed — still proposed, never announced.
const TALK=new Set(stems('je j on nous vends vend vendons fais fait faisons propose proposons suis sommes realise installe un une des de du d la le les l mon ma mes notre nos entreprise societe et en a dans pour'));
type Score={trade:Trade;points:number;sure:number;best:Passage|null};
function score(ps:Passage[]):Score[]{
 const read=ps.map(p=>{const told=withoutRepair(p.text),said=p.typed?told:withoutThisSite(told),{sells}=splitCustomers(said);const words=(t:string)=>` ${(p.typed?stems(t).map(corrected):stems(t)).join(' ')} `;
  return {p,sells:sells.split(/[.|–—:;!?]/).map(words),all:words(said)}});
 return LEXICON.map(({trade,sure,maybe,both})=>{
  let points=0,strong=0,top=0;let best:Passage|null=null;
  const count=(terms:string[],value:number,isSure:boolean)=>{for(const term of terms){let w=0;let from:Passage|null=null;
   for(const r of read)if(r.p.weight>w&&r.sells.some(s=>s.includes(term))){w=r.p.weight;from=r.p}
   if(w){points+=value*w;if(isSure)strong+=w;if(from&&value*w>top){top=value*w;best=from}}}};
  count(sure,2,true);count(maybe,.6,false);
  const only=read.length===1&&read[0]!.p.typed?` ${read[0]!.sells.join(' ').split(' ').filter(w=>w&&!TALK.has(w)).join(' ')} `:'';
  if(!strong&&only.trim()&&maybe.some(m=>` ${m.split(' ').filter(w=>w&&!TALK.has(w)).join(' ')} `===only))strong=.5;
  if(both){const r=read.filter(x=>both[0].some(a=>x.all.includes(a))&&both[1].some(b=>x.all.includes(b))).sort((a,b)=>b.p.weight-a.p.weight)[0];
   if(r){points+=3*r.p.weight;strong+=r.p.weight;if(3*r.p.weight>top)best=r.p}}
  return {trade,points,sure:strong,best};
 }).filter(s=>s.points>0);
}
export function recognise(naf:string|null|undefined,ps:Passage[]):Reading{
 const typed=ps.some(p=>p.typed);
 const text=fold(ps.filter(p=>!p.aside).map(p=>splitCustomers(p.text).sells).join(' '));
 // The trade's own words: a sure one, or several weak ones that agree. « Avocat » or « immobilier » alone never overrules the
 // business next door (src/onboarding/neighbours.ts).
 const scores=score(ps);const own=(t:Trade)=>scores.some(s=>s.trade===t&&(s.sure>0||s.points>=1.8));
 const kept=(t:Trade)=>!isNeighbour(t,naf,text,own(t));
 // Owner decision (28 Dec. 2026): the register's code never decides alone. A site was read → its code only backs a trade the site
 // itself speaks of; nothing of it on the site → « Que vendez-vous ? ». No site was read → the code is proposed, to be confirmed,
 // except the codes shared by several businesses (WIDE_CODES): the person is asked. Those need the trade's own words in the title or
 // the headings: a coordinator of building sites who « works with the bureau de contrôle » is not one. A page that says nothing at all
 // (drawn by a script, an image) counts as a site that could not be read.
 const wide=wideCode(naf),head=wide?score(ps.filter(p=>!p.aside)):scores;
 const backed=(t:Trade)=>ps.length?head.some(s=>s.trade===t&&(!wide||s.sure>0||s.points>=1.8)):!wide;
 const coded=tradesByCode(naf).filter(kept).filter(t=>backed(t)&&!tooBroad(t,text,own(t)));
 // A trade is named by a sure word, or by several weak ones that agree; what is typed is short: one sure word is enough.
 const named=scores.filter(s=>kept(s.trade)&&(s.sure>=(typed?.5:.6)||s.points>=1.8||coded.includes(s.trade)))
  .map(s=>({...s,points:s.points+(coded.includes(s.trade)?2:0)})).sort((a,b)=>b.points-a.points);
 const first=named[0],second=named[1];
 const said=(trades:Trade[],kind:Reading['kind']):Reading=>{const s=scores.find(x=>x.trade===trades[0]);
  const customers=s?.best?splitCustomers(s.best.text).customers:'';return {kind,trades,passage:s?.best?.text??null,customers:customers||null}};
 // Announced only when a sure word is in the title, the description or the main heading, or in several headings: one minor heading
 // (« relié à votre site internet ») is not the trade.
 if(first&&coded.includes(first.trade)&&first.sure>=1&&(!second||first.points>=1.6*second.points))return said([first.trade],'RECOGNISED');
 const close=[...new Set([...named.filter(s=>s.points>=.3*first!.points).map(s=>s.trade),...coded])].slice(0,MAX_PROPOSALS);
 return close.length?said(close,'CLOSE'):{kind:'UNKNOWN',trades:[],passage:null,customers:null};
}
export const typed=(text:string):Passage[]=>[{text,weight:1.5,typed:true}];
