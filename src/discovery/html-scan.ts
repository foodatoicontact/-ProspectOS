// Cutting up a page whose author is not trusted. A pattern such as /<!--[\s\S]*?-->/ or /<[^>]+>/ takes four times longer each
// time a hostile page doubles (« <!-- » repeated over 4 MB kept the server busy for minutes): everything here reads the page
// once, from left to right, and stops looking for an end that does not exist. Pure; same result as those patterns on a page.
const DROPPED='script|style|noscript|template|svg';
const closing=(name:string)=>new RegExp(`</${name}\\s*>`,'gi');

// Without its comments, scripts, styles… (one space each). One that never ends is left as it is.
export function withoutBlocks(html:string):string{
 const open=new RegExp(`<!--|<(${DROPPED})\\b`,'gi'),dead=new Set<string>();let out='',from=0;
 for(let m;(m=open.exec(html));){
  const name=m[1]?.toLowerCase()??'!--';if(dead.has(name))continue;
  let end=-1;
  if(name==='!--'){const i=html.indexOf('-->',m.index+4);if(i>=0)end=i+3}
  else{const c=closing(name);c.lastIndex=open.lastIndex;const e=c.exec(html);if(e)end=e.index+e[0].length}
  if(end<0){dead.add(name);if(dead.size===6)break;continue}
  out+=html.slice(from,m.index)+' ';from=end;open.lastIndex=end;
 }
 return out+html.slice(from);
}
// Every « <name …> » (at most 5 000 characters of it).
export function* openTags(html:string,name:string):Generator<{tag:string;end:number;name:string}>{
 const open=new RegExp(`<(${name})\\b`,'gi');
 for(let m;(m=open.exec(html));){
  const i=html.indexOf('>',open.lastIndex);if(i<0)return;
  yield {tag:html.slice(m.index,Math.min(i+1,m.index+5000)),end:i+1,name:m[1]!.toLowerCase()};open.lastIndex=i+1;
 }
}
// Every « <name …>…</name> »: its opening tag and what it holds (at most 20 000 characters).
export function* elements(html:string,name:string):Generator<{tag:string;name:string;inner:string}>{
 const dead=new Set<string>();let after=0;
 for(const t of openTags(html,name)){
  if(t.end<=after||dead.has(t.name))continue;
  const c=closing(t.name);c.lastIndex=t.end;const e=c.exec(html);if(!e){dead.add(t.name);continue}
  yield {tag:t.tag,name:t.name,inner:html.slice(t.end,Math.min(e.index,t.end+20_000))};after=e.index+e[0].length;
 }
}
export const attribute=(tag:string,name:string):string=>new RegExp(`\\s${name}\\s*=\\s*(?:"([^"]*)"|'([^']*)')`,'i').exec(tag)?.slice(1).find(x=>x!==undefined)??'';
// Every tag replaced by `by(tag)`; a « < » that opens no tag stays.
export function withoutTags(html:string,by:(tag:string)=>string=()=>' '):string{
 let out='',from=0;
 for(;;){
  const a=html.indexOf('<',from);if(a<0)return out+html.slice(from);
  const b=html.indexOf('>',a+2);if(b<0)return out+html.slice(from);
  out+=html.slice(from,a)+by(html.slice(a,b+1));from=b+1;
 }
}
// A numbered character of a page (« &#233; »); one that does not exist is a space.
export const characterOf=(code:number):string=>Number.isInteger(code)&&code>0&&code<=0x10ffff&&!(code>=0xd800&&code<=0xdfff)?String.fromCodePoint(code):' ';
