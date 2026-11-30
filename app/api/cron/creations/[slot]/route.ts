import {createAdminClient} from '../../../../../src/server/admin-client';
import {cronAuthorized} from '../../../../../src/signals/monitor';
import {loadFromRegister,runCreationFigures} from '../../../../../src/collect/creation-figures';
// Pages « Créations d'entreprises » (migration 061, plan BODACC step 3): two runs a night (vercel.json:
// /api/cron/creations/1 and /2), each computing the zones not yet computed today until its deadline, and saving them in
// public.creation_figures. A failed zone keeps its last good figures; any failure is recorded (COLLECT_FAILED).
export const runtime='nodejs';
export const maxDuration=60;
export const dynamic='force-dynamic';
const SLOTS=new Set(['1','2']);
const json=(value:unknown,status=200)=>Response.json(value,{status,headers:{'Cache-Control':'no-store'}});
export async function GET(request:Request,context:{params:Promise<{slot:string}>}){
 const auth=cronAuthorized(request.headers.get('authorization'),process.env.CRON_SECRET);
 if(auth==='not_configured')return json({error:'Calcul non configuré.',code:'CRON_NOT_CONFIGURED'},503);
 if(auth!=='ok')return json({error:'Non autorisé.'},401);
 const {slot}=await context.params;
 if(!SLOTS.has(slot))return json({error:'Introuvable.'},404);
 let admin;try{admin=createAdminClient()}catch{return json({error:'Configuration serveur incomplète.',code:'CONFIGURATION_REQUIRED'},503)}
 const started=Date.now();
 try{
  const {data,error}=await admin.from('creation_figures').select('zone,computed_at');
  if(error)throw Error('DATABASE_REQUEST_FAILED');
  const existing=new Map((data??[]).map((r:{zone:string;computed_at:string})=>[r.zone,r.computed_at]));
  const today=new Intl.DateTimeFormat('en-CA',{timeZone:'Europe/Paris'}).format(new Date());
  const report=await runCreationFigures({existing,today,now:Date.now,deadline:started+50000,load:loadFromRegister,
   save:async(zone,c)=>{const {error:e}=await admin.rpc('save_creation_figures',{p_zone:zone.slug,p_kind:zone.kind,p_month:c.month,p_data:c.data});if(e)throw Error('DATABASE_REQUEST_FAILED')}});
  console.info(JSON.stringify({event:'creation_figures',slot,done:report.done.length,failed:report.failed.length,due:report.due,stoppedEarly:report.stoppedEarly}));
  if(report.failed.length)try{await admin.rpc('record_collect_failure',{p_job:`creations-${slot}`,p_code:'CREATIONS_FAILED'})}catch{}
  return json({slot,...report});
 }catch{
  try{await admin.rpc('record_collect_failure',{p_job:`creations-${slot}`,p_code:'CREATIONS_FAILED'})}catch{}
  return json({error:'Calcul momentanément indisponible.',code:'CREATIONS_FAILED'},500)}
}
