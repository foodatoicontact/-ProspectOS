// Programme partenaires — routes /api/v1/partners/… (migrations 052 and 088, docs/PARTNERS.md). Behind NEXT_PUBLIC_PARTNERS_ENABLED:
// off, nothing answers here (404). Every call runs as the signed-in user: the database decides who sees what (RLS) and who
// may do what (functions check the INTERNAL administrator themselves). Nothing is computed here that the database does not hold.
//   GET  partners/me                                  the caller's partner space (code, link, clients, amounts, lines, statements)
//   GET  partners/me/statements/<id>/lines            the lines of one of the caller's statements (for its CSV)
//   GET  partners/admin                               administrator: partners, clients, blocks, statements, dedicated, applications
//   GET  partners/admin/statements/<id>/lines         administrator: the lines of any statement (for its CSV)
//   GET  partners/admin/organizations?q=…             administrator: organizations not yet attributed, by name
//   POST partners/admin/partners                      administrator: {name,company,siret,email,code,rate_percent?}
//   POST partners/admin/partners/<id>/status          administrator: {status:'ACTIVE'|'SUSPENDED'|'TERMINATED'} (TERMINATED is final)
//   POST partners/admin/partners/<id>/pro-access      administrator: {grant:boolean} (the partner's Pro access, no Stripe)
//   POST partners/admin/statements/<id>/invoice       administrator: {received_on:'YYYY-MM-DD'} (the partner's invoice)
//   POST partners/admin/statements/<id>/paid          administrator: {paid_on:'YYYY-MM-DD',reference}
//   POST partners/admin/organizations/<id>/referral   administrator: {partner_id|null,reason} (journaled)
//   POST partners/admin/organizations/<id>/presented  administrator: {partner_id,presented_on,note} (client presented in writing)
//   POST partners/admin/dedicated/<id>/cashed         administrator: {cashed_on} (quoted dedicated watch statement)
//   POST partners/admin/dedicated/<id>/refund         administrator: {refunded_total_ht_cents,refunded_on}
import {z} from 'zod';
import type {SupabaseClient} from '@supabase/supabase-js';
import {normalizePartnerCode,siretValid,referralLink,blockReason,DEFAULT_RATE_PERCENT} from './model.ts';
type Json=(value:unknown,status?:number)=>Response;
export type PartnerApiDeps={enabled:boolean;origin:string};
const uuid=z.string().uuid();
const CreatePartner=z.object({name:z.string().trim().min(2).max(120),company:z.string().trim().min(2).max(160),siret:z.string().trim().refine(siretValid),
 email:z.string().trim().toLowerCase().email().max(254),code:z.string().transform(v=>normalizePartnerCode(v)).refine((v):v is string=>v!==null),
 rate_percent:z.number().gt(0).max(50).default(DEFAULT_RATE_PERCENT)}).strict();
const Status=z.object({status:z.enum(['ACTIVE','SUSPENDED','TERMINATED'])}).strict();
const Day=z.string().regex(/^\d{4}-\d{2}-\d{2}$/);
const ProAccess=z.object({grant:z.boolean()}).strict();
const Invoice=z.object({received_on:Day}).strict();
const Presented=z.object({partner_id:uuid,presented_on:Day,note:z.string().trim().min(5).max(300)}).strict();
const Cashed=z.object({cashed_on:Day}).strict();
const Refund=z.object({refunded_total_ht_cents:z.number().int().positive().max(100000000),refunded_on:Day}).strict();
const Paid=z.object({paid_on:z.string().regex(/^\d{4}-\d{2}-\d{2}$/),reference:z.string().trim().min(3).max(80)}).strict();
const Referral=z.object({partner_id:uuid.nullable(),reason:z.string().trim().min(5).max(300)}).strict();
const KNOWN:Record<string,[string,number]>={
 partner_not_found:['Aucun espace partenaire n’est associé à ce compte. Connectez-vous avec l’adresse e-mail donnée lors de votre inscription au programme.',404],
 partner_code_taken:['Ce code est déjà utilisé par un autre partenaire.',409],
 partner_email_taken:['Un partenaire existe déjà avec cette adresse e-mail.',409],
 partner_code_invalid:['Code invalide : 3 à 20 lettres majuscules ou chiffres.',422],
 partner_siret_invalid:['SIRET invalide.',422],
 partner_statement_not_found:['Relevé introuvable.',404],
 partner_statement_already_paid:['Ce relevé est déjà marqué payé.',409],
 partner_statement_nothing_due:['Rien à verser sur ce relevé.',409],
 partner_statement_superseded:['Un relevé plus récent reprend ce solde : marquez celui-là comme payé.',409],
 partner_invoice_missing:['Enregistrez d’abord la date de réception de la facture du partenaire.',409],
 partner_invoice_already_recorded:['La facture de ce relevé est déjà enregistrée.',409],
 partner_invoice_date_invalid:['Date de réception invalide : pas avant le relevé, et pas dans le futur.',422],
 partner_paid_on_invalid:['Date de virement invalide : pas avant la réception de la facture, et pas dans le futur.',422],
 partner_terminated_final:['Ce partenaire est résilié : la résiliation est définitive.',409],
 partner_terminated:['Ce partenariat est résilié : l’espace partenaire est fermé. Les commissions restant dues vous sont versées sur facture.',403],
 partner_no_account:['Le partenaire n’a pas encore relié son compte : il doit se connecter une fois avec son adresse e-mail.',409],
 partner_not_active:['Ce partenaire n’est pas actif.',409],
 partner_has_manual_plan:['Ce compte a déjà un accès administrateur ou sur devis : rien à ouvrir.',409],
 partner_has_paid_plan:['Ce compte a un abonnement payé en cours : l’accès offert ne le remplace pas.',409],
 partner_presented_on_invalid:['Date de présentation invalide (pas dans le futur).',422],
 dedicated_statement_not_found:['Relevé de veille introuvable.',404],
 dedicated_statement_not_validated:['Ce relevé de veille n’est pas encore validé.',409],
 dedicated_already_cashed:['L’encaissement de ce relevé est déjà enregistré.',409],
 dedicated_cashed_on_invalid:['Date d’encaissement invalide : pas avant le relevé, et pas dans le futur.',422],
 dedicated_not_cashed:['Enregistrez d’abord l’encaissement de ce relevé.',409],
 dedicated_refund_invalid:['Remboursement invalide : total remboursé positif, au plus le montant encaissé, à une date après l’encaissement.',422],
 partner_reference_invalid:['Référence de virement requise (3 à 80 caractères).',422],
 partner_reason_required:['Indiquez la raison du changement.',422],
 partner_organization_not_found:['Organisation introuvable.',404],
};
function refusal(error:{message?:string;code?:string},json:Json):Response{
 const m=String(error.message??'');
 for(const [k,[text,status]] of Object.entries(KNOWN))if(m.includes(k))return json({error:text,code:k.toUpperCase()},status);
 if(/Admin access required/.test(m))return json({error:'Accès administrateur requis.',code:'ADMIN_ACCESS_REQUIRED'},403);
 if(error.code==='22023'||error.code==='23514')return json({error:'Données invalides.',code:'INVALID'},422);
 throw Error('DATABASE_REQUEST_FAILED');
}
export async function handlePartners(request:Request,path:string[],db:SupabaseClient,json:Json,deps:PartnerApiDeps):Promise<Response|null>{
 if(path[0]!=='partners')return null;
 if(!deps.enabled)return json({error:'Route ou action non disponible'},404);
 const [,a,b,c,d]=path;
 const call=async(fn:string,args:Record<string,unknown>,map?:(data:any)=>unknown)=>{const {data,error}=await db.rpc(fn,args);return error?refusal(error,json):json(map?map(data):data)};
 let body:unknown={};
 if(request.method==='POST'){const raw=await request.text();if(raw.length>8000)return json({error:'Corps trop volumineux'},413);try{body=JSON.parse(raw||'{}')}catch{return json({error:'JSON invalide'},400)}}
 // A refusal the database journals and returns (never silent): shown with its reason.
 const refusedOr=(data:any)=>data&&typeof data.refused==='string'?json({error:`Refusé : ${blockReason(data.refused)}.`,code:'ATTRIBUTION_REFUSED',reason:data.refused},409):json(data);
 const lines=(id:string)=>call('partner_statement_lines',{p_statement_id:id});
 if(request.method==='GET'&&a==='me'&&!b)return call('partner_space',{},data=>({...data,link:referralLink(deps.origin,data?.partner?.code??'')}));
 if(request.method==='GET'&&(a==='me'||a==='admin')&&b==='statements'&&c&&uuid.safeParse(c).success&&d==='lines')return lines(c);
 if(a!=='admin')return json({error:'Route ou action non disponible'},404);
 if(request.method==='GET'&&!b)return call('partner_admin_overview',{});
 if(request.method==='GET'&&b==='organizations'&&!c){
  const q=new URL(request.url).searchParams.get('q')??'';if(q.trim().length<2||q.length>80)return json([]);
  return call('partner_find_organizations',{p_query:q.trim()});
 }
 if(request.method!=='POST')return json({error:'Route ou action non disponible'},404);
 if(b==='partners'&&!c){
  const p=CreatePartner.safeParse(body);if(!p.success)return json({error:'Partenaire invalide : nom, entreprise, SIRET valide, e-mail et code (3 à 20 lettres ou chiffres).',code:'INVALID'},422);
  return call('create_partner',{p_name:p.data.name,p_company:p.data.company,p_siret:p.data.siret.replace(/\s/g,''),p_email:p.data.email,p_code:p.data.code,p_rate_percent:p.data.rate_percent});
 }
 if(b==='partners'&&c&&uuid.safeParse(c).success&&d==='status'){
  const p=Status.safeParse(body);if(!p.success)return json({error:'Statut invalide.',code:'INVALID'},422);
  return call('set_partner_status',{p_partner_id:c,p_status:p.data.status});
 }
 if(b==='partners'&&c&&uuid.safeParse(c).success&&d==='pro-access'){
  const p=ProAccess.safeParse(body);if(!p.success)return json({error:'Choix invalide.',code:'INVALID'},422);
  return call('set_partner_pro_access',{p_partner_id:c,p_grant:p.data.grant});
 }
 if(b==='statements'&&c&&uuid.safeParse(c).success&&d==='invoice'){
  const p=Invoice.safeParse(body);if(!p.success)return json({error:'Date de réception de la facture requise (AAAA-MM-JJ).',code:'INVALID'},422);
  return call('record_partner_statement_invoice',{p_statement_id:c,p_received_on:p.data.received_on});
 }
 if(b==='statements'&&c&&uuid.safeParse(c).success&&d==='paid'){
  const p=Paid.safeParse(body);if(!p.success)return json({error:'Date (AAAA-MM-JJ) et référence du virement requises.',code:'INVALID'},422);
  return call('mark_partner_statement_paid',{p_statement_id:c,p_paid_on:p.data.paid_on,p_reference:p.data.reference});
 }
 if(b==='organizations'&&c&&uuid.safeParse(c).success&&d==='referral'){
  const p=Referral.safeParse(body);if(!p.success)return json({error:'Partenaire et raison du changement requis.',code:'INVALID'},422);
  const {data,error}=await db.rpc('set_organization_referral',{p_organization_id:c,p_partner_id:p.data.partner_id,p_reason:p.data.reason});
  return error?refusal(error,json):refusedOr(data);
 }
 if(b==='organizations'&&c&&uuid.safeParse(c).success&&d==='presented'){
  const p=Presented.safeParse(body);if(!p.success)return json({error:'Partenaire, date de présentation et preuve (5 caractères au moins) requis.',code:'INVALID'},422);
  const {data,error}=await db.rpc('attribute_presented_client',{p_organization_id:c,p_partner_id:p.data.partner_id,p_presented_on:p.data.presented_on,p_note:p.data.note});
  return error?refusal(error,json):refusedOr(data);
 }
 if(b==='dedicated'&&c&&uuid.safeParse(c).success&&d==='cashed'){
  const p=Cashed.safeParse(body);if(!p.success)return json({error:'Date d’encaissement requise (AAAA-MM-JJ).',code:'INVALID'},422);
  return call('record_dedicated_cashed',{p_statement_id:c,p_cashed_on:p.data.cashed_on});
 }
 if(b==='dedicated'&&c&&uuid.safeParse(c).success&&d==='refund'){
  const p=Refund.safeParse(body);if(!p.success)return json({error:'Total remboursé (en centimes HT) et date requis.',code:'INVALID'},422);
  return call('record_dedicated_refund',{p_statement_id:c,p_refunded_total_ht_cents:p.data.refunded_total_ht_cents,p_refunded_on:p.data.refunded_on});
 }
 return json({error:'Route ou action non disponible'},404);
}
