import {load,type CheerioAPI} from 'cheerio';
// The page handed to the HTML parser (cheerio): at most MAX_CHARS characters, MAX_DEPTH elements one inside the other and
// MAX_TAGS tags. The page is read once, from left to right; its tags are given back word for word and in order, each one closed
// where it must be. An ordinary page is far below every limit and comes out as it came in. Beyond a limit the words are kept,
// not the tag; beyond MAX_TAGS the rest of the page is not read. Pure.
export const PAGE_LIMITS=Object.freeze({chars:500_000,depth:150,tags:40_000,tag:20_000});
const words=(s:string)=>new Set(s.split(' '));
const VOID=words('area base br col embed hr img input link meta param source track wbr');
// Their content is text for the parser, up to their own end.
const RAW=words('script style textarea title iframe noembed noframes noscript xmp');
// What an opening tag closes by itself when it is directly inside it (« <li>a<li>b », « <p>a<p>b »).
const ENDS:Record<string,Set<string>>=Object.fromEntries(Object.entries({p:'p',li:'p li',dt:'p dt dd',dd:'p dt dd',option:'option',optgroup:'option optgroup',
 td:'p td th',th:'p td th',tr:'p td th tr',tbody:'p td th tr tbody thead tfoot',thead:'p td th tr tbody thead tfoot',tfoot:'p td th tr tbody thead tfoot'}).map(([k,v])=>[k,words(v)]));
const NAME=/<(\/?)([a-z][^\s/>]*)/giy;

// The end of a tag: a « > » inside a quoted value does not count. -1 when it never ends.
function endOf(html:string,from:number):number{
 for(let i=from;;){
  const close=html.indexOf('>',i);if(close<0)return -1;
  const q=/=\s*(["'])/g;q.lastIndex=i;const m=q.exec(html.slice(0,close));
  if(!m)return close+1;
  const e=html.indexOf(m[1]!,q.lastIndex);if(e<0)return -1;i=e+1;
 }
}
export function boundedPage(source:string,limits:{chars:number;depth:number;tags:number;tag:number}=PAGE_LIMITS):string{
 const html=source.slice(0,limits.chars),open:string[]=[];let out='',from=0,tags=0;
 const close=(n:string)=>{out+=`</${n}>`};
 for(;;){
  const at=html.indexOf('<',from);if(at<0){out+=html.slice(from);break}
  out+=html.slice(from,at);
  if(html.startsWith('<!--',at)){const e=html.indexOf('-->',at+4);if(e<0)break;from=e+3;out+=html.slice(at,from);continue}
  NAME.lastIndex=at;const m=NAME.exec(html);
  if(!m){// « 1 < 2 », « <!doctype …> », « <?xml …> »
   if(/[!?/]/.test(html[at+1]??'')){const e=html.indexOf('>',at);if(e<0)break;from=e+1;if(e-at<=limits.tag)out+=html.slice(at,from);continue}
   out+='&lt;';from=at+1;continue}
  const end=endOf(html,NAME.lastIndex);if(end<0)break;
  if(++tags>limits.tags)break;
  const name=m[2]!.toLowerCase(),tag=end-at<=limits.tag?html.slice(at,end):`<${m[1]}${name}>`;from=end;
  if(m[1]){const i=open.lastIndexOf(name);if(i>=0){while(open.length>i+1)close(open.pop()!);open.pop();out+=tag}
   else if(name==='br')out+='<br>';else if(name==='p')out+='<p></p>';// what a browser does of them; any other stray end is nothing
   continue}
  if(VOID.has(name)){out+=tag;continue}
  if(RAW.has(name)){
   if(tag.endsWith('/>')&&open.includes('svg'))continue;
   const c=new RegExp(`</${name}[\\s/>]`,'gi');c.lastIndex=end;const e=c.exec(html);if(!e)break;const stop=html.indexOf('>',e.index);if(stop<0)break;from=stop+1;
   out+=tag+html.slice(end,e.index)+`</${name}>`;continue}
  const ends=ENDS[name];if(ends)while(open.length&&ends.has(open.at(-1)!)){const last=open.pop()!;close(last);if(last===name)break}
  if(open.length>=limits.depth)continue;
  open.push(name);out+=tag;
 }
 while(open.length)close(open.pop()!);
 return out;
}
// The only way a page read on the web reaches the parser (tests/bounded-page.test.ts).
export const loadPage=(html:string,limits:Parameters<typeof boundedPage>[1]=PAGE_LIMITS):CheerioAPI=>load(boundedPage(html,limits));
