// The client's trade (C1, owner decision of 6 Dec. 2026): the register's activity code is not enough — Détec Incendie is
// registered as « commerce de gros d'équipements industriels » (46.69B) and sells fire safety. The code is crossed with the
// words of the client's own site (title, meta description, headings of the home page) through the same dictionary as the
// free phrase (src/onboarding/target-table.ts):
//  - both point to the same trade → retained;
//  - they diverge → both are proposed, the client chooses (never chosen for them);
//  - only one source speaks → that one is proposed, to be confirmed.
// Deterministic and pure: no AI, no network.
import {TABLE,type Trade} from './target-table.ts';

export const fold=(s:string)=>s.normalize('NFD').replace(/[̀-ͯ]/g,'').toLowerCase().replace(/[’'`]/g,' ').replace(/[^a-z0-9]+/g,' ').trim();
const has=(text:string,word:string)=>(' '+text+' ').includes(' '+fold(word)+' ');

// The site's words that are read: <title>, meta description, h1–h3 of the home page. Nothing else, nothing stored.
export function siteWords(html:string):string{
 const pick=(re:RegExp)=>[...html.matchAll(re)].map(m=>m[1]??'');
 const parts=[...pick(/<title[^>]*>([\s\S]*?)<\/title>/gi),
  ...pick(/<meta[^>]+name=["']description["'][^>]*content=["']([^"']*)["']/gi),...pick(/<meta[^>]+content=["']([^"']*)["'][^>]*name=["']description["']/gi),
  ...pick(/<h[1-3][^>]*>([\s\S]*?)<\/h[1-3]>/gi)];
 return fold(parts.join(' ').replace(/<[^>]+>/g,' ').replace(/&[a-z#0-9]+;/gi,' ')).slice(0,4000);
}

// Trades whose register codes contain the company's code (a code may belong to several trades: 46.69B).
export const tradesByCode=(naf:string|null|undefined):Trade[]=>{
 const n=(naf??'').trim().toUpperCase();if(!n)return [];
 return TABLE.filter(tr=>tr.recognise.naf.some(c=>n.startsWith(c.toUpperCase())));
};
// Trades named by the words, with how many distinct keywords each matched; the best first. A tie is kept as a tie.
export function tradesByWords(text:string):{trade:Trade;hits:number}[]{
 const f=fold(text);if(!f)return [];
 return TABLE.map(trade=>({trade,hits:trade.recognise.keywords.filter(k=>has(f,k)).length})).filter(x=>x.hits>0).sort((a,b)=>b.hits-a.hits);
}

export type TradeVerdict=
 |{kind:'AGREED';trade:Trade}
 |{kind:'CHOOSE';options:Trade[];reason:'DIVERGENT'|'AMBIGUOUS'}
 |{kind:'CONFIRM';trade:Trade;from:'CODE'|'WORDS'}
 |{kind:'UNKNOWN'};
// C1-bis (owner decision, 6 Dec. 2026): a trade that is not recognised gives no proposal. A site naming a trade by one word
// only (« nettoyage » on a stone-treatment site) does not make it that trade: one word counts only when the register code
// says the same; otherwise at least MIN_SITE_HITS distinct words of the dictionary are needed.
export const MIN_SITE_HITS=2;
export function decideTrade(naf:string|null|undefined,words:string):TradeVerdict{
 const byCode=tradesByCode(naf);
 const byWords=tradesByWords(words).filter(x=>x.hits>=MIN_SITE_HITS||byCode.includes(x.trade));
 const top=byWords.filter(x=>x.hits===byWords[0]?.hits).map(x=>x.trade);
 // The words name one trade the code also allows → agreed (this is how 46.69B + « incendie » gives Sécurité incendie).
 if(top.length===1&&byCode.includes(top[0]!))return {kind:'AGREED',trade:top[0]!};
 if(byWords.length&&byCode.length){
  const options=[...new Set([...top,...byCode])];
  return {kind:'CHOOSE',options,reason:top.some(x=>byCode.includes(x))?'AMBIGUOUS':'DIVERGENT'};
 }
 if(top.length===1)return {kind:'CONFIRM',trade:top[0]!,from:'WORDS'};
 if(top.length>1)return {kind:'CHOOSE',options:top,reason:'AMBIGUOUS'};
 if(byCode.length===1)return {kind:'CONFIRM',trade:byCode[0]!,from:'CODE'};
 if(byCode.length>1)return {kind:'CHOOSE',options:byCode,reason:'AMBIGUOUS'};
 return {kind:'UNKNOWN'};
}
