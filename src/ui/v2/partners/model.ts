// Programme partenaires (052, 088) — the shapes returned by partner_space(), partner_statement_lines() and
// partner_admin_overview(), for the partner's space and the cockpit, plus the CSV of a statement. Pure: no browser API.
import {euros,dayLabel} from '../../../partners/model.ts';
export type ClientStatus='ESSAI'|'ESSAI_TERMINE'|'ABONNE'|'RESILIE';
// What a partner sees of a client (contrat v3 art. B4, conditions art. 9): a closed list, never a person.
export type SpaceClient={organization:string;signed_up_on:string;status:ClientStatus;offer:string|null;ht_cents:number;commission_until:string|null};
export type SpaceLine={organization:string;kind:'COMMISSION'|'REFUND';source:'STRIPE'|'DEDICATED';amount_cents:number;base_ht_cents:number|null;occurred_at:string};
export type Paid={paid_on:string;reference:string;amount_cents:number}|null;
export type StatementState='PAID'|'AWAITING_INVOICE'|'TO_PAY'|'NOTHING_DUE';
export type SpaceStatement={id:string;month:string;referred_count:number;paying_clients:number;payments_count:number;month_commissions_cents:number;balance_cents:number;
 superseded:boolean;due_cents:number;state:StatementState;invoice_received_on:string|null;due_on:string|null;paid:Paid};
export type PartnerStatus='ACTIVE'|'SUSPENDED'|'TERMINATED';
export type SpaceData={partner:{name:string;company:string;code:string;rate_percent:number;status:PartnerStatus};link:string;signups:number;paying_clients:number;
 month:string;month_commissions_cents:number;balance_cents:number;threshold_cents:number;clients:SpaceClient[];lines:SpaceLine[];statements:SpaceStatement[]};
export type AdminClient=SpaceClient&{organization_id:string;presented_on:string|null};
export type AdminBlock={at:string;kind:'ATTRIBUTION_REFUSED'|'COMMISSION_BLOCKED';organization_id:string|null;organization:string|null;reason:string|null;mode:string|null};
export type AdminPartner={id:string;name:string;company:string;siret:string;email:string;code:string;rate_percent:number;status:PartnerStatus;terminated_at:string|null;
 has_account:boolean;pro_access:boolean;created_at:string;signups:number;paying_clients:number;earned_cents:number;paid_cents:number;balance_cents:number;
 clients:AdminClient[];blocks:AdminBlock[]};
export type ToPay=SpaceStatement&{partner_id:string;partner:string;code:string};
export type DedicatedRow={statement_id:string;organization_id:string;organization:string;partner_id:string;month:string;amount_ht_cents:number;validated:boolean;
 cashed_on:string|null;refunded_ht_cents:number|null};
export type Application={id:string;name:string;company:string;siret:string;email:string;pitch:string;created_at:string;is_partner:boolean};
export type AdminData={partners:AdminPartner[];to_pay:ToPay[];statements:(SpaceStatement&{partner_id:string})[];dedicated:DedicatedRow[];applications:Application[]};
export type StatementLines={partner:{company:string;code:string};statement:SpaceStatement;
 lines:{organization:string;occurred_at:string;kind:'COMMISSION'|'REFUND';source:'STRIPE'|'DEDICATED';base_ht_cents:number|null;rate_percent:number;amount_cents:number}[]};

export const CLIENT_STATUS_LABEL:Record<ClientStatus,string>={ESSAI:'Essai',ESSAI_TERMINE:'Essai terminé',ABONNE:'Abonné',RESILIE:'Résilié'};
// The words of a statement, the same in the space, the cockpit and the CSV (conditions art. 5): no threshold; « en attente de
// facture » until the partner's invoice is received, then « à payer avant le » reception + 30 days. A statement whose
// amount was settled with a later statement's transfer reads « réglé avec un relevé suivant ».
export function statementLabel(s:Pick<SpaceStatement,'state'|'due_on'|'paid'|'superseded'|'balance_cents'>):string{
 if(s.state==='PAID')return s.paid?`Payé le ${dayLabel(s.paid.paid_on)}`:'Payé';
 if(s.state==='NOTHING_DUE')return s.balance_cents>0?'Réglé avec un relevé suivant':'Rien à verser';
 if(s.state==='AWAITING_INVOICE')return 'En attente de facture';
 return s.due_on?`À payer avant le ${dayLabel(s.due_on)}`:'À payer';
}
export {BLOCK_REASON_LABEL,blockReason} from '../../../partners/model.ts';

// The CSV of one statement (contrat v3 art. B4: relevé mensuel téléchargeable). « ; » separated, French amounts, a BOM so a
// spreadsheet opens the accents right. Only the organization's name, dates and amounts: what the database sends.
const cell=(v:string)=>/[;"\n\r]/.test(v)?`"${v.replace(/"/g,'""')}"`:v;
const amount=(cents:number|null)=>cents===null?'':(cents/100).toFixed(2).replace('.',',');
export function statementCsv(d:StatementLines):string{
 const s=d.statement;
 const head=[
  ['Relevé partenaire',d.partner.company],['Code',d.partner.code],['Mois',s.month.slice(0,7)],
  ['Commissions du mois (€)',amount(s.month_commissions_cents)],['Solde (€)',amount(s.balance_cents)],['Reste à payer (€)',amount(s.due_cents)],['État',statementLabel(s)],
 ];
 const rows=[['Date','Organisation','Type','Origine','Montant HT encaissé (€)','Taux (%)','Commission (€)'],
  ...d.lines.map(l=>[l.occurred_at.slice(0,10),l.organization,l.kind==='REFUND'?'Remboursement':'Paiement',l.source==='DEDICATED'?'Veille dédiée':'Abonnement',
   amount(l.base_ht_cents),String(l.rate_percent).replace('.',','),amount(l.amount_cents)])];
 return '﻿'+[...head,[],...rows].map(r=>r.map(cell).join(';')).join('\r\n')+'\r\n';
}
export const statementCsvName=(code:string,month:string)=>`releve-${code.toLowerCase()}-${month.slice(0,7)}.csv`;
export const centsLabel=euros;
