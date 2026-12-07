import {createAdminClient} from '../../../../src/server/admin-client';
import {cronAuthorized} from '../../../../src/signals/monitor';
import {autoVerifyPending} from '../../../../src/autoverify/run';
// Vérification automatique officielle (migration 076) — every night after the signals job (vercel.json crons), before the
// morning recap. Same authorization as the other jobs. Only counts are logged (never a name or a SIREN). Nothing is sent.
export const runtime='nodejs';
export const maxDuration=60;
export const dynamic='force-dynamic';
const json=(value:unknown,status=200)=>Response.json(value,{status,headers:{'Cache-Control':'no-store'}});
export async function GET(request:Request){
 const auth=cronAuthorized(request.headers.get('authorization'),process.env.CRON_SECRET);
 if(auth==='not_configured')return json({error:'Contrôle non configuré.',code:'CRON_NOT_CONFIGURED'},503);
 if(auth!=='ok')return json({error:'Non autorisé.'},401);
 let admin;try{admin=createAdminClient()}catch{return json({error:'Configuration serveur incomplète.',code:'CONFIGURATION_REQUIRED'},503)}
 const started=Date.now();
 const report=await autoVerifyPending(admin,{limit:150});
 console.info(JSON.stringify({event:'auto_verify',...report,ms:Date.now()-started}));
 return json(report);
}
