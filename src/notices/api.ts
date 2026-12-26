// « Confirmer l'entreprise » / « Annuler la confirmation » (migration 075, owner decisions of 6 Dec. 2026). Every route runs
// as the member (RLS); the database decides and audits (confirm_official_notice / revoke_official_notice). The server only
// reads the register LIVE before a confirmation and writes that reading to the shared cache with its privileged writer
// (injected by the router), so the database re-checks rule 068 on a reading made seconds ago.
//
//  GET  /prospects/:id/notices         the record's official notices, their state, whether the button is offered, the journal
//  GET  /signals/:id/notice-card       the register's card for the screen (read live): name, SIREN, activity, head office,
//                                      state, creation date — never an executive
//  POST /signals/:id/confirm-notice    the one click: live register → rule 068 → confirmation (or the refusal and its reason)
//  POST /signals/:id/revoke-notice     {reason?} a new journal row; nothing is changed or deleted
//  GET  /projects/:id/notices-pending  how many official notices wait for a confirmation (Today's block)
import {markedNow,isRefused,type ReadFacts} from '../server/opposition.ts';
import {z} from 'zod';
import type {SupabaseClient} from '@supabase/supabase-js';
import {checked} from '../discovery/repository.ts';
import {resolveCompany,PublicRecordsError,SIRENE_PAGE,type SireneCompany} from '../discovery/public-records.ts';
import {parseCompany} from '../collect/enrich.ts';
import {projectCriteria} from '../domain/relations.ts';
import {icpZoneOf,geoRelevance,type NbaSignal} from '../nba/engine.ts';
import {confirmable,isOfficialNoticeOf,latestReviews,noticeState,noticeCriteria,REFUSAL_TEXT,type NoticeReview,type NoticeSignal} from './rules.ts';

type Json=(data:unknown,status?:number)=>Response;
export type NoticeDeps={fetch?:typeof fetch;writeCompanyCache?:(rows:unknown[])=>Promise<unknown>;log?:(e:Record<string,string|number|null>)=>void;registerFacts?:ReadFacts};
const uuid=z.string().uuid();
const RevokeBody=z.object({reason:z.string().trim().max(300).optional()}).strict();
const SIGNAL_COLUMNS='id,prospect_id,project_id,provider,signal_type,status,title,excerpt,source_url,source_domain,source_type,confidence,event_date,published_at,observed_at,matched_terms,raw_metadata';
const DB_REFUSALS:Record<string,[string,number]>={
 notice_not_official:['Seule une annonce officielle rattachée au SIREN de la fiche peut être confirmée.',409],
 notice_already_confirmed:['Cette annonce est déjà confirmée.',409],
 notice_not_pending:['Cette annonce a déjà été revue autrement.',409],
 notice_not_confirmed:['Cette annonce n’est pas confirmée.',409],
 notice_criteria_invalid:['Les critères de la cible ont changé : rechargez la fiche.',409],
};
const dbRefusal=(json:Json,error:{message?:string}|null)=>{const msg=String(error?.message??'');
 for(const [code,[text,status]] of Object.entries(DB_REFUSALS))if(msg.includes(code))return json({error:text,code},status);
 return json({error:'Opération refusée : vérifiez vos droits.',code:'DATABASE_REQUEST_FAILED'},400)};

async function reviewsOf(db:SupabaseClient,signalIds:string[]):Promise<NoticeReview[]>{
 if(!signalIds.length)return [];
 return (await checked(db.from('notice_reviews').select('signal_id,action,seq,evidence_ids').in('signal_id',signalIds))??[]) as NoticeReview[];
}
// 076: a notice the system verified (the latest journal row is the system's confirmation) — when, under which rule, and the
// real category of a moved head office when the register showed one (« Siège administratif transféré à … »).
type JournalRow={id:string;signal_id:string;action:string;actor_kind?:string|null;rule?:string|null;created_at:string;registry?:{activity?:{category?:string;sentence?:string}|null}|null};
function autoOf(signalId:string,latest:Map<string,NoticeReview>,journal:JournalRow[]){
 const last=latest.get(signalId);if(last?.action!=='CONFIRMED')return null;
 const row=[...journal].reverse().find(j=>j.signal_id===signalId&&j.action==='CONFIRMED');
 if(!row||row.actor_kind!=='SYSTEM')return null;
 const a=row.registry?.activity;
 return {rule:row.rule??null,at:row.created_at,office:a?.category==='HEAD_OFFICE'&&typeof a.sentence==='string'?a.sentence:null};
}
// The register's card shown on the screen — the head office and the company, never a person.
export function registryCard(c:SireneCompany){
 return {siren:c.siren,name:(c.nom_raison_sociale||c.nom_complet||c.siren).replace(/\s+/g,' ').trim(),activity:c.activite_principale??null,
  head_office:c.siege?.adresse?.replace(/\s+/g,' ').trim()||null,active:c.etat_administratif==='A',created_on:c.date_creation??null,source_url:SIRENE_PAGE(c.siren)};
}

export async function handleNotices(request:Request,path:string[],body:unknown,db:SupabaseClient,json:Json,deps:NoticeDeps={}):Promise<Response|null>{
 const [resource,id,action]=path;
 const route=resource==='prospects'&&action==='notices'&&request.method==='GET'?'list'
  :resource==='signals'&&action==='notice-card'&&request.method==='GET'?'card'
  :resource==='signals'&&action==='confirm-notice'&&request.method==='POST'?'confirm'
  :resource==='signals'&&action==='revoke-notice'&&request.method==='POST'?'revoke'
  :resource==='projects'&&action==='notices-pending'&&request.method==='GET'?'pending':null;
 if(!route)return null;
 if(!uuid.safeParse(id).success)return json({error:'Identifiant invalide'},400);
 const log=(outcome:string)=>deps.log?.({component:'notice_confirm',route,outcome});

 if(route==='pending'){
  const marked=(await checked(db.from('prospects').select('id,name,siren').eq('project_id',id).not('siren','is',null).is('registry_excluded_at',null).limit(2000))??[]) as {id:string;name:string;siren:string}[];
  // Owner request (25 Dec. 2026): the refusal of prospecting is checked again when the screen opens.
  const prospects=(await markedNow(marked,deps.registerFacts??(async()=>new Map()))).filter(p=>!isRefused(p));
  if(!prospects.length)return json({count:0,items:[]});
  const byId=new Map(prospects.map(p=>[p.id,p]));
  const signals=(await checked(db.from('signals').select('id,prospect_id,provider,source_type,source_url,excerpt,status,raw_metadata,published_at').in('prospect_id',[...byId.keys()])
   .eq('provider','bodacc').limit(5000))??[]) as (NoticeSignal&{prospect_id:string;published_at:string|null})[];
  const latest=latestReviews(await reviewsOf(db,signals.map(s=>s.id)));
  const waiting=signals.filter(s=>noticeState(s,latest)==='TO_CONFIRM'&&confirmable(s,byId.get(s.prospect_id)?.siren,latest))
   .sort((a,b)=>String(b.published_at??'').localeCompare(String(a.published_at??'')));
  const seen=new Set<string>();const items:{prospect_id:string;name:string}[]=[];
  for(const s of waiting){if(seen.has(s.prospect_id))continue;seen.add(s.prospect_id);items.push({prospect_id:s.prospect_id,name:byId.get(s.prospect_id)!.name})}
  return json({count:items.length,items:items.slice(0,50)});
 }
 if(route==='list'){
  const p=await checked(db.from('prospects').select('id,siren,registry_exclusion').eq('id',id).maybeSingle()) as {id:string;siren:string|null;registry_exclusion:string|null}|null;
  if(!p)return json({error:'Prospect introuvable'},404);
  const signals=(await checked(db.from('signals').select(SIGNAL_COLUMNS).eq('prospect_id',id).eq('provider','bodacc').order('published_at',{ascending:false}).limit(50))??[]) as (NoticeSignal&Record<string,unknown>)[];
  const ids=signals.map(s=>s.id);
  const reviews=await reviewsOf(db,ids);const latest=latestReviews(reviews);
  const journal=(ids.length?(await checked(db.from('notice_reviews').select('id,signal_id,action,reason,actor_id,actor_kind,rule,created_at,notice,registry,evidence_ids').in('signal_id',ids).order('seq',{ascending:true}))??[]):[]) as JournalRow[];
  return json({siren:p.siren,excluded:p.registry_exclusion,
   items:signals.filter(s=>isOfficialNoticeOf(s,p.siren)).map(s=>({id:s.id,title:s.title,excerpt:s.excerpt,source_url:s.source_url,published_at:s.published_at,signal_type:s.signal_type,
    state:noticeState(s,latest),confirmable:!p.registry_exclusion&&confirmable(s,p.siren,latest),auto:autoOf(s.id,latest,journal)})),journal});
 }

 // The signal and its record, read as the member.
 const s=await checked(db.from('signals').select(SIGNAL_COLUMNS).eq('id',id).maybeSingle()) as (NbaSignal&NoticeSignal&{prospect_id:string;project_id:string})|null;
 if(!s)return json({error:'Annonce introuvable'},404);
 const p=await checked(db.from('prospects').select('id,siren,project_id').eq('id',s.prospect_id).maybeSingle()) as {id:string;siren:string|null;project_id:string}|null;
 if(!p)return json({error:'Prospect introuvable'},404);

 if(route==='revoke'){
  const parsed=RevokeBody.safeParse(body??{});if(!parsed.success)return json({error:'Motif trop long (300 caractères au plus).'},400);
  const {data,error}=await db.rpc('revoke_official_notice',{p_signal_id:s.id,p_reason:parsed.data.reason??null});
  if(error){log('refused');return dbRefusal(json,error)}
  log('revoked');return json(data);
 }

 if(!isOfficialNoticeOf(s,p.siren))return json({error:DB_REFUSALS.notice_not_official![0],code:'notice_not_official'},409);
 let company:SireneCompany;
 try{company=await resolveCompany({name:'',city:null,siren:p.siren},deps.fetch??fetch)}
 catch(e){
  if(e instanceof PublicRecordsError&&e.message==='COMPANY_NOT_FOUND')return json({error:'Aucune entreprise ne porte ce SIREN dans le registre.',code:'COMPANY_NOT_FOUND'},404);
  if(e instanceof PublicRecordsError)return json({error:'Registre public momentanément indisponible. Réessayez dans un instant.',code:'PUBLIC_RECORDS_UNAVAILABLE'},503);
  throw e;
 }
 if(route==='card')return json(registryCard(company));

 // confirm: the register's live reading goes to the cache (server writer), rule 068 is applied to the record (member),
 // then the database confirms or refuses with the reason — and audits either way.
 const row=parseCompany(company.siren,{results:[company]});
 if(row&&deps.writeCompanyCache){await deps.writeCompanyCache([row]);await db.rpc('sync_registry_opposition',{p_prospect_id:p.id,p_siren:company.siren})}
 const project=await checked(db.from('projects').select('id,icps(criteria)').eq('id',p.project_id).single()) as {icps:unknown};
 const criteria=projectCriteria(project.icps as never);
 const zone=icpZoneOf(criteria);
 // The client's trade targets as saved with its watch profile (072: [{key, naf}]; an empty list = every activity).
 const profile=await checked(db.from('watch_profiles').select('targets').eq('project_id',p.project_id).maybeSingle()) as {targets:unknown}|null;
 const targetNaf=(Array.isArray(profile?.targets)?profile!.targets as {naf?:unknown}[]:[])
  .flatMap(t=>Array.isArray(t?.naf)?(t.naf.length?t.naf.filter((x):x is string=>typeof x==='string'):['']):[]);
 const c=noticeCriteria(criteria,{signalType:s.signal_type,zoneMatch:!!zone&&geoRelevance(s,zone).relevance==='MATCH',naf:row?.naf??null,targetNaf});
 const {data,error}=await db.rpc('confirm_official_notice',{p_signal_id:s.id,p_notice_criteria:c.notice,p_registry_criteria:c.registry});
 if(error){log('refused');return dbRefusal(json,error)}
 const out=data as {ok:boolean;reason?:string;review_id?:string;evidence_ids?:string[]};
 if(!out.ok){log(out.reason??'refused');return json({error:REFUSAL_TEXT[out.reason??'']??REFUSAL_TEXT.UNKNOWN_STATUS,code:out.reason??'UNKNOWN_STATUS'},409)}
 log('confirmed');
 return json({...out,criteria:c,card:registryCard(company)});
}
