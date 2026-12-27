import {load,type CheerioAPI} from 'cheerio';
// The page handed to the HTML parser (cheerio): at most `chars` characters and `tags` tags, `depth` elements one inside the
// other. The page is read once, from left to right, and written again with every element closed where the HTML rules close it
// (« <li>a<li>b » → « <li>a</li><li>b</li> »): its words, its links and its order do not change. Beyond `tags` the rest of the
// page is not read; beyond `depth` the innermost element is closed first; a tag longer than `tag` loses its attributes. Pure.
export type PageLimits={chars:number;depth:number;tags:number;tag:number};
export const PAGE_LIMITS:Readonly<PageLimits>=Object.freeze({chars:500_000,depth:100,tags:25_000,tag:20_000});
const words=(s:string)=>new Set(s.split(' '));
const VOID=words('area base br col embed hr image img input link meta param source track wbr');
// Their content is text for the parser, up to their own end.
const RAW=words('script style textarea title iframe noembed noframes noscript xmp');
const ONCE=words('html head body');
// What an opening tag closes: the outermost `ends` found from the inside out, before a `stop`.
type Rule={ends:Set<string>;stop:Set<string>};
const SCOPE='html table caption td th applet marquee object template',CELL='caption td th applet marquee object template';
const RULES=new Map<string,Rule>();
const rule=(names:string,ends:string,stop:string)=>{for(const n of names.split(' '))RULES.set(n,{ends:words(ends),stop:words(stop)})};
rule('address article aside blockquote center details dialog dir div dl fieldset figcaption figure footer form header hgroup hr main menu nav ol p pre listing plaintext section summary table ul xmp h1 h2 h3 h4 h5 h6','p',SCOPE+' button');
rule('li','li p',SCOPE+' ul ol menu');rule('dt dd','dt dd p',SCOPE+' dl');rule('a','a',CELL);rule('nobr','nobr',CELL);rule('button','button',SCOPE);
rule('option optgroup','option',SCOPE+' select');rule('rb rt rp rtc','rb rt rp',SCOPE+' ruby');
// A part of a table goes back to the nearest of these; outside a table the parser ignores it, and so do we.
const PARENT=new Map<string,Set<string>>([['td','tr tbody thead tfoot table template'],['th','tr tbody thead tfoot table template'],['tr','tbody thead tfoot table template'],
 ['tbody','table template'],['thead','table template'],['tfoot','table template'],['caption','table template'],['colgroup','table template'],['col','colgroup table template']].map(([k,v])=>[k!,words(v!)]));
const END=words(SCOPE.replace('html ','')),PART=words('table template'),TEMPLATE=words('template');
// Inside a drawing, these tags end it (HTML rules), unless one of INSIDE holds ordinary content.
const LEAVES=words('font b big blockquote body br center code dd div dl dt em embed h1 h2 h3 h4 h5 h6 head hr i img li listing menu meta nobr ol p pre ruby s small span strong strike sub sup table tt u ul var');
const INSIDE=words('foreignobject desc title annotation-xml mi mo mn ms mtext');
// Bold, italic… around a block: their end does not close the block (« <b><h1>Plomberie</b> et chauffage</h1> »).
const FORMAT=words('b big code em font i s small strike strong tt u');
const HEADING=/^h[1-6]$/,NAME=/<(\/?)([a-z][^\t\n\f\r />]*)/giy,COMMENT_END=/--!?>/g;

// The end of a tag: a « > » inside a quoted value does not count. -1 when it never ends.
function endOf(html:string,from:number):number{
 let quote=0,at=0;// 0 before a name, 1 in a name, 2 after a name, 3 before a value, 4 in a value without quotes
 for(let i=from;i<html.length;i++){
  const c=html.charCodeAt(i);
  if(quote){if(c===quote){quote=0;at=0}continue}
  if(c===62)return i+1;
  const blank=c===32||c===9||c===10||c===12||c===13;
  if(at===3){if(blank)continue;if(c===34||c===39)quote=c;else at=4}
  else if(at===4){if(blank)at=0}
  else if(c===47)at=0;
  else if(blank)at=at?2:0;
  else if(c===61&&at)at=3;
  else at=1;
 }
 return -1;
}
const rawEnd=(html:string,name:string,from:number)=>{const c=new RegExp(`</${name}(?=[\\s/>])`,'gi');c.lastIndex=from;return c.exec(html)?.index??-1};
// The end of a script: one written between « <!-- » and « --> » inside it does not end it (HTML rules).
function scriptEnd(html:string,from:number):number{
 const mark=/<!--|-->|<(\/?)script(?=[\s/>])/gi;mark.lastIndex=from;let state=0;// 1: after « <!-- », 2: in a script within it
 for(let m;(m=mark.exec(html));){
  if(m[0]==='<!--'){if(!state)state=1;mark.lastIndex-=2}
  else if(m[0]==='-->')state=0;
  else if(!m[1]){if(state===1)state=2}
  else if(state===2)state=1;
  else return m.index;
 }
 return -1;
}
export function boundedPage(source:string,limits:PageLimits=PAGE_LIMITS):string{
 // Half of a two-part character (the cut can leave one) is replaced, as a browser does.
 const html=source.slice(0,limits.chars).replace(/[\ud800-\udfff]/gu,'\ufffd'),open:string[]=[],seen=new Set<string>(),out:string[]=[];let from=0,tags=0,foreign=0;
 const close=()=>{const n=open.pop()!;if(n==='svg'||n==='math')foreign--;out.push('</',n,'>')};
 const closeTo=(length:number)=>{while(open.length>length)close()};
 for(;;){
  const at=html.indexOf('<',from);if(at<0){out.push(html.slice(from));break}
  out.push(html.slice(from,at));
  if(html.startsWith('<!--',at)){COMMENT_END.lastIndex=at+2;const e=COMMENT_END.exec(html);if(!e)break;from=COMMENT_END.lastIndex;out.push(html.slice(at,from));continue}
  NAME.lastIndex=at;const m=NAME.exec(html);
  if(!m){// « 1 < 2 », « <!doctype …> », « <?xml …> »
   if(/[!?/]/.test(html[at+1]??'')){const e=html.indexOf('>',at);if(e<0)break;from=e+1;if(e-at<=limits.tag&&!html.startsWith('<![CDATA[',at))out.push(html.slice(at,from));continue}
   out.push('&lt;');from=at+1;continue}
  const end=endOf(html,NAME.lastIndex);if(end<0||++tags>limits.tags)break;
  const name=m[2]!.replace(/[A-Z]/g,c=>c.toLowerCase()),tag=end-at<=limits.tag?html.slice(at,end):`<${m[1]}${name}>`;from=end;
  if(m[1]){
   // An end crosses neither a cell nor an embedded object; the end of a part of a table stays within its table.
   const stop=PARENT.has(name)?PART:name==='table'?TEMPLATE:END;let i=open.length-1;while(i>=0&&open[i]!==name&&!(HEADING.test(name)&&HEADING.test(open[i]!)))i=stop.has(open[i]!)?-1:i-1;
   // Of the ends without a beginning, a browser keeps these two.
   if(i>=0&&FORMAT.has(name)&&open.slice(i+1).some(n=>RULES.get(n)?.ends.has('p')))continue;
   if(i>=0)closeTo(i);else if(name==='br')out.push('<br>');else if(name==='p')out.push('<p></p>');
   continue}
  // A mark in the page (« <a name="bas"> »), not a link: often never closed, it would hold what follows.
  if(name==='a'&&!/\shref\s*=/i.test(tag))continue;
  if(ONCE.has(name)){if(seen.has(name))continue;seen.add(name)}
  if(foreign&&LEAVES.has(name)){let i=open.length-1;while(open[i]!=='svg'&&open[i]!=='math'&&!INSIDE.has(open[i]!))i--;if(!INSIDE.has(open[i]!)){while(open[i-1]==='svg'||open[i-1]==='math')i--;closeTo(i)}}
  if(foreign&&name!=='br'&&(tag.endsWith('/>')||VOID.has(name))){out.push(tag.replace(/\/?>$/,''),'></',name,'>');continue}
  const parent=foreign?undefined:PARENT.get(name),r=RULES.get(name);
  if(parent){let i=open.length-1;while(i>=0&&!parent.has(open[i]!))i--;if(i<0)continue;closeTo(i+1)}
  else if(r){let to=open.length;for(let i=open.length-1;i>=0&&!r.stop.has(open[i]!);i--)if(r.ends.has(open[i]!))to=i;closeTo(to)}
  if(HEADING.test(name)&&HEADING.test(open.at(-1)??''))close();
  if(VOID.has(name)){out.push(tag);continue}
  if(RAW.has(name)&&!foreign){const last=name==='script'?scriptEnd(html,end):rawEnd(html,name,end),stop=last<0?-1:html.indexOf('>',last);if(stop<0)break;from=stop+1;
   // Where the parser does not take such a tag, its content would be read as tags.
   if(open.includes('template')||open.includes('frameset')||name!=='script'&&open.includes('select'))continue;
   // Neither « <!-- » nor « </script » inside a script changes where the parser ends it.
   out.push(tag,html.slice(end,last).replaceAll('<!--','< !--').replace(/<\/(?=script)/gi,'<\\/'),`</${name}>`);continue}
  if(open.length>=limits.depth)close();
  if(name==='svg'||name==='math')foreign++;
  open.push(name);out.push(tag);
 }
 closeTo(0);
 return out.join('');
}
// The only way a page read on the web reaches the parser (tests/bounded-page.test.ts).
export const loadPage=(html:string,limits:PageLimits=PAGE_LIMITS):CheerioAPI=>load(boundedPage(html,limits));
