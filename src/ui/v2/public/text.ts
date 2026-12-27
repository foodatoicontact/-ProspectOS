// « : », « ; », « ? », « ! » and the quotes never sit alone at the edge of a line. Display only: the texts are not changed.
export const frSpaces=(s:string)=>s.replace(/ ([:;?!»])/g,'\u00a0$1').replace(/« /g,'«\u00a0');
// The whole content of a page, with these spaces (addresses hold none of them).
export const forDisplay=<T,>(x:T):T=>(typeof x==='string'?frSpaces(x):Array.isArray(x)?x.map(forDisplay)
 :x&&typeof x==='object'?Object.fromEntries(Object.entries(x).map(([k,v])=>[k,forDisplay(v)])):x) as T;
// The line above a title is written in capitals in the older pages: shown as a normal sentence, same words.
export const sentenceCase=(s:string)=>s!==s.toUpperCase()?s:s.toLowerCase().split(' · ').map(x=>x.charAt(0).toUpperCase()+x.slice(1)).join(' · ')
 .replace(/\bb2b\b/gi,'B2B').replace(/\bbodacc\b/gi,'BODACC').replace(/\bia\b/gi,'IA');
