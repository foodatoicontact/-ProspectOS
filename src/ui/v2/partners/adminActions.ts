// Programme partenaires (052, 088) — the administrator's actions, the same for the cockpit tab « Partenaires » and
// /partenaires/admin, and the download of a statement's CSV (the partner's space and the cockpit). Each one calls the
// partner routes; `run` shows the server's sentence on a refusal and reloads.
import type {AdminActions} from './PartnerAdminView.tsx';
import {statementCsv,statementCsvName,type StatementLines} from './model.ts';
type Api=(path:string,method?:string,body?:unknown)=>Promise<any>;
type Run=(fn:()=>Promise<unknown>,done:string)=>Promise<void>;
export function partnerAdminActions(api:Api,run:Run):AdminActions{
 return {
  markPaid:(id,paidOn,reference)=>run(()=>api(`partners/admin/statements/${id}/paid`,'POST',{paid_on:paidOn,reference}),'Relevé marqué payé.'),
  invoiceReceived:(id,receivedOn)=>run(()=>api(`partners/admin/statements/${id}/invoice`,'POST',{received_on:receivedOn}),'Facture enregistrée : le relevé est à payer sous 30 jours.'),
  setStatus:(id,status)=>run(()=>api(`partners/admin/partners/${id}/status`,'POST',{status}),
   status==='ACTIVE'?'Partenaire réactivé.':status==='SUSPENDED'?'Partenaire suspendu.':'Partenaire résilié : espace et accès Pro fermés, commissions dues maintenues.'),
  setProAccess:(id,grant)=>run(()=>api(`partners/admin/partners/${id}/pro-access`,'POST',{grant}),grant?'Accès Pro ouvert.':'Accès Pro retiré.'),
  create:p=>run(()=>api('partners/admin/partners','POST',p),`Partenaire ${p.code} créé. Son lien : /?ref=${p.code}.`),
  findOrganizations:async q=>{const d=await api(`partners/admin/organizations?q=${encodeURIComponent(q)}`);return Array.isArray(d)?d:[]},
  attribute:(org,partner,presentedOn,note)=>run(()=>api(`partners/admin/organizations/${org}/presented`,'POST',{partner_id:partner,presented_on:presentedOn,note}),'Client attribué.'),
  dedicatedCashed:(id,cashedOn)=>run(()=>api(`partners/admin/dedicated/${id}/cashed`,'POST',{cashed_on:cashedOn}),'Encaissement enregistré.'),
  dedicatedRefund:(id,cents,on)=>run(()=>api(`partners/admin/dedicated/${id}/refund`,'POST',{refunded_total_ht_cents:cents,refunded_on:on}),'Remboursement enregistré.'),
 };
}
export async function downloadStatementCsv(api:Api,scope:'me'|'admin',statementId:string):Promise<void>{
 const d=await api(`partners/${scope}/statements/${statementId}/lines`) as StatementLines;
 const url=URL.createObjectURL(new Blob([statementCsv(d)],{type:'text/csv;charset=utf-8'}));
 const a=document.createElement('a');a.href=url;a.download=statementCsvName(d.partner.code,d.statement.month);
 document.body.appendChild(a);a.click();a.remove();setTimeout(()=>URL.revokeObjectURL(url),1000);
}
