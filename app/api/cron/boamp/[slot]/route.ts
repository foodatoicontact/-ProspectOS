import {createAdminClient} from '../../../../../src/server/admin-client';
import {cronAuthorized} from '../../../../../src/signals/monitor';
import {collectBoamp} from '../../../../../src/tenders/collect';
// Veille des marchés publics BOAMP (migration 081) — twice a day at most (owner decision, 7 Dec. 2026): two jobs
// (vercel.json: /api/cron/boamp/1 at 9:19 UTC, /2 at 17:19 UTC — one schedule each, the plan allows one run a day per job),
// after the DILA's two daily publications. collectBoamp itself refuses a run less than 5 hours after the previous one.
// Same authorization as the other jobs. Only counts are logged (never a title, a buyer or an identifier). Nothing is sent.
export const runtime='nodejs';
export const maxDuration=60;
export const dynamic='force-dynamic';
const SLOTS=new Set(['1','2']);
const json=(value:unknown,status=200)=>Response.json(value,{status,headers:{'Cache-Control':'no-store'}});
export async function GET(request:Request,context:{params:Promise<{slot:string}>}){
 const auth=cronAuthorized(request.headers.get('authorization'),process.env.CRON_SECRET);
 if(auth==='not_configured')return json({error:'Contrôle non configuré.',code:'CRON_NOT_CONFIGURED'},503);
 if(auth!=='ok')return json({error:'Non autorisé.'},401);
 const {slot}=await context.params;
 if(!SLOTS.has(slot))return json({error:'Introuvable.'},404);
 let admin;try{admin=createAdminClient()}catch{return json({error:'Configuration serveur incomplète.',code:'CONFIGURATION_REQUIRED'},503)}
 const [last,oldest]=await Promise.all([
  admin.from('boamp_notices').select('collected_at').order('collected_at',{ascending:false}).limit(1).maybeSingle(),
  admin.from('boamp_notices').select('published_on').order('published_on',{ascending:true}).limit(1).maybeSingle()]);
 if(last.error||oldest.error)return json({error:'Base indisponible.',code:'DATABASE_REQUEST_FAILED'},503);
 const started=Date.now();
 const report=await collectBoamp(admin,{lastCollectedAt:last.data?new Date((last.data as {collected_at:string}).collected_at):null,
  oldestKept:(oldest.data as {published_on:string}|null)?.published_on??null});
 console.info(JSON.stringify({event:'boamp_collect',slot,...report,ms:Date.now()-started}));
 return json(report);
}
