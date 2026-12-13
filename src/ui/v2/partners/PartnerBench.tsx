'use client';
// Programme partenaires bench (/ui-v2/partenaires, Preview only — the /ui-v2 layout answers 404 without UI_V2_BENCH_ENABLED):
// the partner space and the administrator's dashboard on FICTITIOUS data, actions applied locally. No real partner, client
// or company in this file.
import {useState} from 'react';
import {PartnerSpaceView} from './PartnerViews.tsx';
import {PartnerAdminView} from './PartnerAdminView.tsx';
import type {AdminData,SpaceData,SpaceStatement} from './model.ts';
import '../dedicated/dedicated.css';
const id=(n:number)=>`00000000-0000-4000-8000-${String(n).padStart(12,'0')}`;
const st=(n:number,month:string,o:Partial<SpaceStatement>={}):SpaceStatement=>({id:id(n),month,referred_count:6,paying_clients:2,payments_count:2,month_commissions_cents:2970,
 balance_cents:2970,due_cents:2970,superseded:false,state:'AWAITING_INVOICE',invoice_received_on:null,due_on:null,paid:null,...o});
export const BENCH_SPACE:SpaceData={
 partner:{name:'Alice Exemple',company:'Agence Exemple',code:'AGENCEEX',rate_percent:30,status:'ACTIVE'},link:'https://prospectos.fr/?ref=AGENCEEX',
 signups:7,paying_clients:3,month:'2026-11-01',month_commissions_cents:8910,balance_cents:11880,threshold_cents:0,
 clients:[
  {organization:'Boulangerie Fictive',signed_up_on:'2026-09-14',status:'ABONNE',offer:'Pro (mensuel)',ht_cents:29700,commission_until:'2027-09-20'},
  {organization:'Garage Exemple',signed_up_on:'2026-10-02',status:'ABONNE',offer:'Solo (annuel) + Veille dédiée',ht_cents:49000,commission_until:'2027-10-14'},
  {organization:'Atelier Démo',signed_up_on:'2026-11-28',status:'ESSAI',offer:null,ht_cents:0,commission_until:null}],
 lines:[
  {organization:'Boulangerie Fictive',kind:'COMMISSION',source:'STRIPE',amount_cents:2970,base_ht_cents:9900,occurred_at:'2026-11-20T09:12:00Z'},
  {organization:'Garage Exemple',kind:'COMMISSION',source:'DEDICATED',amount_cents:9000,base_ht_cents:30000,occurred_at:'2026-11-14T11:00:00Z'},
  {organization:'Garage Exemple',kind:'REFUND',source:'STRIPE',amount_cents:-1470,base_ht_cents:null,occurred_at:'2026-10-28T10:00:00Z'},
  {organization:'Boulangerie Fictive',kind:'COMMISSION',source:'STRIPE',amount_cents:2970,base_ht_cents:9900,occurred_at:'2026-10-20T09:12:00Z'}],
 statements:[
  st(0x51,'2026-11-01',{state:'TO_PAY',invoice_received_on:'2026-12-03',due_on:'2027-01-02',balance_cents:11880,due_cents:11880,month_commissions_cents:8910}),
  st(0x52,'2026-10-01',{superseded:true,state:'NOTHING_DUE',due_cents:0}),
  st(0x53,'2026-09-01',{state:'PAID',paid:{paid_on:'2026-10-20',reference:'VIR-2026-10',amount_cents:1500},balance_cents:1500,due_cents:0,month_commissions_cents:1500})],
};
export const BENCH_ADMIN:AdminData={
 partners:[
  {id:id(0xa1),name:'Alice Exemple',company:'Agence Exemple',siret:'99900000100019',email:'alice@agence-exemple.test',code:'AGENCEEX',rate_percent:30,status:'ACTIVE',terminated_at:null,has_account:true,pro_access:true,created_at:'2026-09-02T10:00:00Z',
   signups:7,paying_clients:3,earned_cents:13880,paid_cents:1500,balance_cents:11880,
   clients:[{organization_id:id(0xd1),organization:'Boulangerie Fictive',signed_up_on:'2026-09-14',status:'ABONNE',offer:'Pro (mensuel)',ht_cents:29700,commission_until:'2027-09-20',presented_on:null},
    {organization_id:id(0xd2),organization:'Garage Exemple',signed_up_on:'2026-10-02',status:'ABONNE',offer:'Solo (annuel)',ht_cents:49000,commission_until:'2027-10-14',presented_on:'2026-09-30'}],
   blocks:[{at:'2026-11-03T09:00:00Z',kind:'COMMISSION_BLOCKED',organization_id:id(0xd3),organization:'Agence Exemple Sud',reason:'partner_same_siren',mode:null},
    {at:'2026-10-11T09:00:00Z',kind:'ATTRIBUTION_REFUSED',organization_id:id(0xd4),organization:'Atelier Antérieur',reason:'signed_up_before_presentation',mode:'PRESENTATION'}]},
  {id:id(0xb1),name:'Bruno Fictif',company:'Conseil Fictif',siret:'99900000200017',email:'bruno@conseil-fictif.test',code:'CONSEILF',rate_percent:30,status:'TERMINATED',terminated_at:'2026-11-30T10:00:00Z',has_account:true,pro_access:false,created_at:'2026-10-11T10:00:00Z',
   signups:3,paying_clients:2,earned_cents:8910,paid_cents:2970,balance_cents:5940,clients:[],blocks:[]}],
 to_pay:[{...st(0x61,'2026-11-01',{balance_cents:5940,due_cents:5940}),partner_id:id(0xb1),partner:'Conseil Fictif',code:'CONSEILF'},
  {...st(0x62,'2026-11-01',{state:'TO_PAY',invoice_received_on:'2026-12-03',due_on:'2027-01-02',balance_cents:11880,due_cents:11880}),partner_id:id(0xa1),partner:'Agence Exemple',code:'AGENCEEX'}],
 statements:[],
 dedicated:[{statement_id:id(0x81),organization_id:id(0xd2),organization:'Garage Exemple',partner_id:id(0xa1),month:'2026-11-01',amount_ht_cents:30000,validated:true,cashed_on:null,refunded_ht_cents:null}],
 applications:[{id:id(0x71),name:'Denis Démo',company:'Démo Compta',siret:'99900000100019',email:'denis@demo-compta.test',
  pitch:'Cabinet d’expertise comptable : je recommanderai ProspectOS aux artisans et commerçants que nous accompagnons à la création.',created_at:'2026-11-22T14:00:00Z',is_partner:false}],
};
export function PartnerBench({view}:{view:'space'|'admin'}){
 const [admin,setAdmin]=useState(BENCH_ADMIN);
 return <div className="pos-ui" style={{minHeight:'100vh',background:'var(--pos-bg)'}}>
  {view==='space'?<PartnerSpaceView data={BENCH_SPACE} onCopy={()=>{}}/>
  :<PartnerAdminView data={admin} actions={{
   markPaid:async sid=>setAdmin(a=>({...a,to_pay:a.to_pay.filter(t=>t.id!==sid)})),
   invoiceReceived:async sid=>setAdmin(a=>({...a,to_pay:a.to_pay.map(t=>t.id===sid?{...t,state:'TO_PAY'}:t)})),
   setStatus:async(pid,status)=>setAdmin(a=>({...a,partners:a.partners.map(p=>p.id===pid?{...p,status}:p)})),
   setProAccess:async(pid,grant)=>setAdmin(a=>({...a,partners:a.partners.map(p=>p.id===pid?{...p,pro_access:grant}:p)})),
   create:async()=>{},findOrganizations:async()=>[],attribute:async()=>{},dedicatedCashed:async()=>{},dedicatedRefund:async()=>{},
  }}/>}
 </div>;
}
