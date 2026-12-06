// D2 — identification of prospects without a SIREN by their own legal notice (owner decision, 6 Dec. 2026).
// Reads nothing from the database and writes nothing: it takes a JSON list of prospects [{id,name,city,website}]
// (exported by the operator, kept OUT of git) and writes the decision of each to a JSON file, for the dry run report and
// for the real backfill, which the operator then applies in the owner's name (RLS and audit apply).
// Usage: node --experimental-strip-types scripts/d2-identify.ts <in.json> <out.json> [concurrency=4]
import {readFile,writeFile} from 'node:fs/promises';
import {identifyFromLegalNotice,pageReader,createPoliteSafeFetch,createPoliteRegistryFetch} from '../src/discovery/legal-notice.ts';
import {legalNoticeObservation} from '../src/discovery/public-records.ts';
import {parseCompany} from '../src/collect/enrich.ts';

type In={id:string;name:string;city:string|null;website:string|null};
const [input,output,conc='4']=process.argv.slice(2);
if(!input||!output)throw Error('usage: d2-identify.ts <in.json> <out.json> [concurrency]');
const prospects:In[]=JSON.parse(await readFile(input,'utf8'));
const read=pageReader(createPoliteSafeFetch(1000)),registry=createPoliteRegistryFetch(fetch,250,5);
const out:unknown[]=new Array(prospects.length);let next=0;
async function worker(){
 while(next<prospects.length){const i=next++,p=prospects[i];
  try{
   const r=await identifyFromLegalNotice(p,{readPages:read,fetch:registry});
   const base={id:p.id,name:p.name,outcome:r.outcome,stats:r.stats};
   if(r.outcome==='IDENTIFIED')out[i]={...base,siren:r.company.siren,registry_name:(r.company.nom_raison_sociale||r.company.nom_complet||'').trim(),
    source:r.source,observation:legalNoticeObservation(r.company,r.source),cache_row:parseCompany(r.company.siren,{results:[r.company]})};
   // Excluded: its reason only — and, for an objection, what the 063 rule needs to mark the record (no name).
   else if(r.outcome==='EXCLUDED')out[i]={...base,reason:r.reason,...(r.reason==='OPPOSED'?{siren:r.company.siren,cache_row:{...parseCompany(r.company.siren,{results:[r.company]}),name:null}}:{})};
   else if(r.outcome==='CANDIDATES')out[i]={...base,reason:r.reason,candidates:r.candidates.length};
   else out[i]={...base,reason:r.reason};
  }catch(e){out[i]={id:p.id,name:p.name,outcome:'ERROR',reason:String((e as Error)?.message??e).slice(0,120)}}
  if((i+1)%10===0)console.error(`${i+1}/${prospects.length}`);
 }
}
await Promise.all(Array.from({length:Math.max(1,Math.min(8,Number(conc)||4))},worker));
await writeFile(output,JSON.stringify(out,null,1));
const count=(k:string)=>(out as Array<{outcome:string}>).filter(o=>o.outcome===k).length;
console.log(JSON.stringify({total:out.length,IDENTIFIED:count('IDENTIFIED'),CANDIDATES:count('CANDIDATES'),NOT_FOUND:count('NOT_FOUND'),EXCLUDED:count('EXCLUDED'),ERROR:count('ERROR')}));
