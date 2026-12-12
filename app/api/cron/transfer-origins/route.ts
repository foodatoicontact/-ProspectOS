import {createAdminClient} from '../../../../src/server/admin-client';
import {cronAuthorized} from '../../../../src/signals/monitor';
import {lookupPendingOrigins} from '../../../../src/transfer-origin/run';
// Ancien siège des transferts (migration 079) — every night after the national collection, before the automatic
// verification and the morning recap (vercel.json crons). Same authorization as the other jobs. Only counts are logged.
export const runtime='nodejs';
export const maxDuration=60;
export const dynamic='force-dynamic';
const json=(value:unknown,status=200)=>Response.json(value,{status,headers:{'Cache-Control':'no-store'}});
export async function GET(request:Request){
 const auth=cronAuthorized(request.headers.get('authorization'),process.env.CRON_SECRET);
 if(auth==='not_configured')return json({error:'Tâche non configurée.',code:'CRON_NOT_CONFIGURED'},503);
 if(auth!=='ok')return json({error:'Non autorisé.'},401);
 let admin;try{admin=createAdminClient()}catch{return json({error:'Configuration serveur incomplète.',code:'CONFIGURATION_REQUIRED'},503)}
 const started=Date.now();
 try{
  const report=await lookupPendingOrigins(admin);
  console.info(JSON.stringify({event:'transfer_origins',...report,ms:Date.now()-started}));
  return json(report);
 }catch{return json({error:'Tâche momentanément indisponible.',code:'TRANSFER_ORIGINS_FAILED'},500)}
}
