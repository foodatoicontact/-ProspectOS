// Throwaway check, never merged: do the public sources answer a server in Dublin, read exactly as the nightly passes read them?
// Counts, status and time only; no name, nothing written, no database.
import {exportUrl,FAMILIES,parseBodacc} from '../../../../src/collect/bodacc';
import {RECHERCHE,parseCompany} from '../../../../src/collect/enrich';
export const dynamic='force-dynamic';
export const runtime='nodejs';
export const maxDuration=60;
export async function GET(request:Request){
 const day=new URL(request.url).searchParams.get('day')??'';if(!/^\d{4}-\d{2}-\d{2}$/.test(day))return Response.json({error:'day'},{status:400});
 const out:Record<string,unknown>={region:process.env.VERCEL_REGION};const sirens=new Set<string>();
 for(const f of FAMILIES){const t=Date.now();try{const r=await fetch(exportUrl(day,f),{signal:AbortSignal.timeout(20_000)});const rows=r.ok?await r.json():[];const p=parseBodacc(rows,f);for(const e of p.events)sirens.add(e.siren);
  out['bodacc '+f]={status:r.status,notices:rows.length,kept:p.events.length,ms:Date.now()-t}}catch(e){out['bodacc '+f]={error:(e as Error).name,ms:Date.now()-t}}}
 const reads:unknown[]=[];
 for(const s of [...sirens].slice(0,6)){const t=Date.now();try{const r=await fetch(`${RECHERCHE}?q=${s}&per_page=1`,{headers:{accept:'application/json'},signal:AbortSignal.timeout(8_000)});const c=r.ok?parseCompany(s,await r.json()):null;
  reads.push({status:r.status,found:!!c,ms:Date.now()-t})}catch(e){reads.push({error:(e as Error).name,ms:Date.now()-t})}await new Promise(r=>setTimeout(r,500))}
 out.register=reads;return Response.json(out);
}
