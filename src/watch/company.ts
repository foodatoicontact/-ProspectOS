// The company to invoice, read in the official register by its SIREN (owner decision, 28 Dec. 2026). One read at most, inside
// the limit shared by every register reader, and never longer than a few seconds: without an answer the customer writes the name.
import {identityBySiren} from '../onboarding/identify.ts';
import {companyName,sirenValid,COMPANY_NAME_MAX,type CompanyAnswer} from '../domain/company.ts';
import type {Gate} from '../autoverify/run.ts';

export const COMPANY_READ_MS=4000;
export type CompanyDeps={fetch:typeof fetch;gate:Gate;allowed:()=>Promise<boolean>;wait?:(ms:number)=>Promise<void>;now?:()=>number;limitMs?:number};
// The register hides the name of a company that asked for it.
const HIDDEN=/\[ND\]|non[- ]diffusible/i;
export async function readCompany(siren:string,d:CompanyDeps):Promise<CompanyAnswer>{
 if(!sirenValid(siren))return {status:'UNKNOWN'};
 const now=d.now??Date.now,wait=d.wait??((ms:number)=>new Promise<void>(r=>setTimeout(r,ms))),end=now()+(d.limitMs??COMPANY_READ_MS);
 const late=new AbortController();let timer:ReturnType<typeof setTimeout>|undefined;
 const tooLate=new Promise<never>((_,no)=>{timer=setTimeout(()=>{late.abort();no(Error('TOO_LATE'))},d.limitMs??COMPANY_READ_MS)});
 const read=async():Promise<CompanyAnswer>=>{
  if(!await d.allowed())return {status:'SILENT'};
  for(;;){const ms=await d.gate();if(ms<=0)break;if(late.signal.aborted||now()+ms>=end)return {status:'SILENT'};await wait(ms)}
  if(late.signal.aborted)return {status:'SILENT'};
  const c=await identityBySiren(siren,(u,init)=>d.fetch(u,{...init,redirect:'error',signal:late.signal}));
  const name=companyName(c?.name??'').slice(0,COMPANY_NAME_MAX).trim();
  return c&&name.length>=2&&name!==siren&&!HIDDEN.test(name)?{status:'FOUND',siren,name,city:c.city}:{status:'UNKNOWN'};
 };
 try{return await Promise.race([read(),tooLate])}catch{return {status:'SILENT'}}finally{clearTimeout(timer)}
}
