'use client';
// Programme partenaires (052, 088) — the administrator's screen (cockpit « Partenaires », and /partenaires/admin): the
// statements to pay (« en attente de facture » until the partner's invoice is keyed, then « à payer avant le » reception
// + 30 days, then the transfer date and reference — no automatic transfer, no threshold), every partner with their clients,
// their blocked attributions and commissions (with the reason, never silent), their Pro access, suspension and the
// definitive termination; the attribution by hand of a client presented in writing; « encaissé le … » and refunds on the
// quoted dedicated watch statements; the creation of a partner (prefilled from an application). Every refusal is the
// server's sentence.
import {useState} from 'react';
import {euros,monthLabel,dayLabel,normalizePartnerCode,siretValid} from '../../../partners/model.ts';
import {statementLabel,blockReason,CLIENT_STATUS_LABEL,type AdminData,type Application} from './model.ts';
export type AdminActions={
 markPaid:(statementId:string,paidOn:string,reference:string)=>Promise<void>;
 invoiceReceived:(statementId:string,receivedOn:string)=>Promise<void>;
 setStatus:(partnerId:string,status:'ACTIVE'|'SUSPENDED'|'TERMINATED')=>Promise<void>;
 setProAccess:(partnerId:string,grant:boolean)=>Promise<void>;
 create:(p:{name:string;company:string;siret:string;email:string;code:string;rate_percent:number})=>Promise<void>;
 findOrganizations:(query:string)=>Promise<{id:string;name:string;created_on:string}[]>;
 attribute:(organizationId:string,partnerId:string,presentedOn:string,note:string)=>Promise<void>;
 dedicatedCashed:(statementId:string,cashedOn:string)=>Promise<void>;
 dedicatedRefund:(statementId:string,refundedTotalHtCents:number,refundedOn:string)=>Promise<void>;
};
const today=()=>new Intl.DateTimeFormat('en-CA',{timeZone:'Europe/Paris'}).format(new Date());
const STATUS_PILL={ACTIVE:null,SUSPENDED:'Suspendu',TERMINATED:'Résilié'} as const;
const line={display:'grid',gap:6,paddingTop:8,borderTop:'1px solid var(--pos-border)'} as const;
export function PartnerAdminView({data,actions,busy=false}:{data:AdminData;actions:AdminActions;busy?:boolean}){
 const [pay,setPay]=useState<Record<string,{date:string;ref:string}>>({});
 const [inv,setInv]=useState<Record<string,string>>({});
 const [ded,setDed]=useState<Record<string,{date:string;refund:string}>>({});
 const empty={name:'',company:'',siret:'',email:'',code:'',rate:'30'};
 const [form,setForm]=useState(empty);const [open,setOpen]=useState(false);
 const [att,setAtt]=useState({query:'',org:'',orgName:'',partner:'',date:'',note:''});
 const [found,setFound]=useState<{id:string;name:string;created_on:string}[]>([]);
 const prefill=(a:Application)=>{setForm({name:a.name,company:a.company,siret:a.siret,email:a.email,code:'',rate:'30'});setOpen(true)};
 const valid=form.name.trim().length>1&&form.company.trim().length>1&&siretValid(form.siret)&&/@/.test(form.email)&&!!normalizePartnerCode(form.code)&&Number(form.rate)>0&&Number(form.rate)<=50;
 const toPayTotal=data.to_pay.reduce((s,x)=>s+x.due_cents,0);
 const active=data.partners.filter(p=>p.status==='ACTIVE');
 const nameOf=(id:string)=>data.partners.find(p=>p.id===id)?.company??'';
 return <div className="pos-ded" aria-labelledby="pos-partners-admin-title" data-testid="partner-admin">
  <div><h2 id="pos-partners-admin-title">Partenaires</h2><p className="pos-ded__muted">{data.partners.length} partenaire{data.partners.length>1?'s':''} · {data.to_pay.length} relevé{data.to_pay.length>1?'s':''} à traiter ({euros(toPayTotal)})</p></div>
  <section className="pos-ded__card pos-ded__card--accent" aria-label="Relevés à payer">
   <h3>Relevés à payer</h3>
   {data.to_pay.length?<ul className="pos-ded__list">{data.to_pay.map(t=>{const v=pay[t.id]??{date:today(),ref:''};const r=inv[t.id]??today();return <li key={t.id} className="pos-ded__form" style={line}>
    <div className="pos-ded__row"><span><b>{t.partner}</b> · {t.code}<br/><span className="pos-ded__muted">{monthLabel(t.month)} · {euros(t.month_commissions_cents)} ce mois-là · {statementLabel(t)}</span></span><span className="pos-ded__amount">{euros(t.due_cents)}</span></div>
    {t.state==='AWAITING_INVOICE'?<>
     <div className="pos-ded__formrow"><label>Facture du partenaire reçue le<input type="date" value={r} max={today()} onChange={e=>setInv({...inv,[t.id]:e.target.value})}/></label></div>
     <div className="pos-ded__actions"><button type="button" className="pos-ded__btn pos-ded__btn--primary" disabled={busy||!r}
      onClick={()=>{if(window.confirm(`Facture de ${t.partner} reçue le ${r} ? Le virement sera à faire avant le ${r} + 30 jours.`))actions.invoiceReceived(t.id,r)}}>Enregistrer la facture</button></div>
    </>:<>
     <div className="pos-ded__formrow">
      <label>Date du virement<input type="date" value={v.date} max={today()} onChange={e=>setPay({...pay,[t.id]:{...v,date:e.target.value}})}/></label>
      <label>Référence du virement<input value={v.ref} maxLength={80} placeholder="VIR-2026-12-01" onChange={e=>setPay({...pay,[t.id]:{...v,ref:e.target.value}})}/></label>
     </div>
     <div className="pos-ded__actions"><button type="button" className="pos-ded__btn pos-ded__btn--primary" disabled={busy||v.ref.trim().length<3||!v.date}
      onClick={()=>{if(window.confirm(`Marquer payé : ${euros(t.due_cents)} à ${t.partner} (virement ${v.ref.trim()} du ${v.date}) ?`))actions.markPaid(t.id,v.date,v.ref.trim())}}>Marquer payé</button></div>
    </>}
   </li>})}</ul>:<p className="pos-ded__muted">Aucun relevé à payer. Les relevés sont établis le 1er du mois ; tout solde positif est à payer, quel qu’en soit le montant, après réception de la facture du partenaire.</p>}
  </section>
  <section className="pos-ded__card" aria-label="Partenaires">
   <div className="pos-ded__row"><h3>Partenaires</h3><button type="button" className="pos-ded__btn" aria-expanded={open} onClick={()=>setOpen(!open)}>{open?'Fermer':'Nouveau partenaire'}</button></div>
   {open&&<div className="pos-ded__form" aria-label="Nouveau partenaire">
    <div className="pos-ded__formrow">
     <label>Nom<input value={form.name} maxLength={120} onChange={e=>setForm({...form,name:e.target.value})}/></label>
     <label>Entreprise<input value={form.company} maxLength={160} onChange={e=>setForm({...form,company:e.target.value})}/></label>
     <label>SIRET<input value={form.siret} inputMode="numeric" maxLength={17} onChange={e=>setForm({...form,siret:e.target.value})}/></label>
    </div>
    <div className="pos-ded__formrow">
     <label>E-mail<input type="email" value={form.email} maxLength={254} onChange={e=>setForm({...form,email:e.target.value})}/></label>
     <label>Code (3 à 20 lettres ou chiffres)<input value={form.code} maxLength={24} onChange={e=>setForm({...form,code:e.target.value.toUpperCase()})}/></label>
     <label>Taux (%)<input type="number" min={1} max={50} step={0.5} value={form.rate} onChange={e=>setForm({...form,rate:e.target.value})}/></label>
    </div>
    {form.siret&&!siretValid(form.siret)&&<p className="pos-ded__note pos-ded__note--error">SIRET invalide (clé de contrôle).</p>}
    <div className="pos-ded__actions"><button type="button" className="pos-ded__btn pos-ded__btn--primary" disabled={busy||!valid}
     onClick={async()=>{await actions.create({name:form.name.trim(),company:form.company.trim(),siret:form.siret.replace(/\s/g,''),email:form.email.trim(),code:normalizePartnerCode(form.code)!,rate_percent:Number(form.rate)});setForm(empty);setOpen(false)}}>Créer le partenaire</button></div>
   </div>}
   {data.partners.length?<ul className="pos-ded__list">{data.partners.map(p=><li key={p.id} style={line} data-testid={`partner-${p.code}`}>
    <div className="pos-ded__row"><span><b>{p.company}</b> · {p.code}{STATUS_PILL[p.status]&&<span className="pos-ded__pill" style={{marginLeft:6}}>{STATUS_PILL[p.status]}{p.terminated_at?` le ${dayLabel(p.terminated_at)}`:''}</span>}<br/>
     <span className="pos-ded__muted">{p.name} · {p.email} · {p.rate_percent.toLocaleString('fr-FR')} %{p.has_account?' · compte relié':' · compte pas encore relié'}{p.pro_access?' · accès Pro offert':''}</span></span>
     <span className="pos-ded__amount">{euros(p.balance_cents)}</span></div>
    <div className="pos-ded__grid" style={{gridTemplateColumns:'repeat(2,minmax(0,1fr))'}}>
     <div className="pos-ded__stat"><b>{p.signups}</b><span>inscrits</span></div>
     <div className="pos-ded__stat"><b>{p.paying_clients}</b><span>payants</span></div>
     <div className="pos-ded__stat"><b>{euros(p.earned_cents)}</b><span>gagné</span></div>
     <div className="pos-ded__stat"><b>{euros(p.paid_cents)}</b><span>versé</span></div>
    </div>
    {p.clients.length>0&&<details><summary>Clients ({p.clients.length})</summary><ul className="pos-ded__list">{p.clients.map(c=><li key={c.organization_id} className="pos-ded__row">
     <span>{c.organization}<br/><span className="pos-ded__muted">Inscrit le {dayLabel(c.signed_up_on)} · {CLIENT_STATUS_LABEL[c.status]}{c.offer?` · ${c.offer}`:''}{c.presented_on?` · présenté par écrit le ${dayLabel(c.presented_on)}`:''}{c.commission_until?` · commission jusqu’au ${dayLabel(c.commission_until)}`:''}</span></span>
     <span>{euros(c.ht_cents)} HT</span></li>)}</ul></details>}
    {p.blocks.length>0&&<details open><summary>Attributions et commissions bloquées ({p.blocks.length})</summary><ul className="pos-ded__list">{p.blocks.map((b,i)=><li key={i} className="pos-ded__muted">
     {dayLabel(b.at)} · {b.kind==='COMMISSION_BLOCKED'?'commission bloquée':'attribution refusée'}{b.organization?` · ${b.organization}`:''} : {blockReason(b.reason)}</li>)}</ul></details>}
    {p.status!=='TERMINATED'&&<div className="pos-ded__actions">
     {p.has_account&&p.status==='ACTIVE'&&<button type="button" className="pos-ded__btn" disabled={busy}
      onClick={()=>{if(window.confirm(p.pro_access?`Retirer l’accès Pro offert à ${p.company} ?`:`Ouvrir l’accès Pro offert à ${p.company} (sans paiement, jusqu’à la fin du contrat) ?`))actions.setProAccess(p.id,!p.pro_access)}}>
      {p.pro_access?'Retirer l’accès Pro':'Ouvrir l’accès Pro'}</button>}
     <button type="button" className="pos-ded__btn" disabled={busy}
      onClick={()=>{const next=p.status==='ACTIVE'?'SUSPENDED':'ACTIVE';if(window.confirm(next==='SUSPENDED'?`Suspendre ${p.company} ? Les nouvelles inscriptions ne lui seront plus attribuées ; ses commissions restent dues.`:`Réactiver ${p.company} ?`))actions.setStatus(p.id,next)}}>
      {p.status==='ACTIVE'?'Suspendre':'Réactiver'}</button>
     <button type="button" className="pos-ded__btn" disabled={busy}
      onClick={()=>{if(window.confirm(`Résilier définitivement ${p.company} ? Son espace et son accès Pro se ferment, aucun nouveau client ne lui sera attribué. Les commissions sur ses clients déjà apportés courent jusqu’au terme de leurs 12 mois, et ses relevés restent à payer ici.`))actions.setStatus(p.id,'TERMINATED')}}>Résilier</button>
    </div>}
   </li>)}</ul>:<p className="pos-ded__muted">Aucun partenaire. Créez-en un, ou depuis une candidature ci-dessous.</p>}
  </section>
  <section className="pos-ded__card" aria-label="Attribuer un client présenté par écrit">
   <h3>Attribuer un client présenté par écrit</h3>
   <p className="pos-ded__muted">Pour un client que le partenaire vous a présenté par écrit avant son inscription. Refusé si le client s’est inscrit avant la date de présentation.</p>
   <div className="pos-ded__formrow">
    <label>Organisation<input value={att.query} maxLength={80} placeholder="Nom de l’organisation" onChange={e=>setAtt({...att,query:e.target.value,org:'',orgName:''})}/></label>
    <div className="pos-ded__actions" style={{alignSelf:'end'}}><button type="button" className="pos-ded__btn" disabled={busy||att.query.trim().length<2}
     onClick={async()=>setFound(await actions.findOrganizations(att.query.trim()))}>Chercher</button></div>
   </div>
   {found.length>0&&!att.org&&<ul className="pos-ded__list">{found.map(o=><li key={o.id} className="pos-ded__row"><span>{o.name}<br/><span className="pos-ded__muted">inscrite le {dayLabel(o.created_on)}</span></span>
    <button type="button" className="pos-ded__btn" onClick={()=>{setAtt({...att,org:o.id,orgName:o.name});setFound([])}}>Choisir</button></li>)}</ul>}
   {att.org&&<>
    <p className="pos-ded__calc">{att.orgName}</p>
    <div className="pos-ded__formrow">
     <label>Partenaire<select value={att.partner} onChange={e=>setAtt({...att,partner:e.target.value})}><option value="">Choisir</option>{active.map(p=><option key={p.id} value={p.id}>{p.company} · {p.code}</option>)}</select></label>
     <label>Date de présentation<input type="date" value={att.date} max={today()} onChange={e=>setAtt({...att,date:e.target.value})}/></label>
    </div>
    <label>Preuve de la présentation (ex. « e-mail du 11/12 »)<input value={att.note} maxLength={300} onChange={e=>setAtt({...att,note:e.target.value})}/></label>
    <div className="pos-ded__actions"><button type="button" className="pos-ded__btn pos-ded__btn--primary" disabled={busy||!att.partner||!att.date||att.note.trim().length<5}
     onClick={async()=>{if(window.confirm(`Attribuer ${att.orgName} à ${nameOf(att.partner)}, présenté le ${att.date} ?`)){await actions.attribute(att.org,att.partner,att.date,att.note.trim());setAtt({query:'',org:'',orgName:'',partner:'',date:'',note:''})}}}>Attribuer</button></div>
   </>}
  </section>
  {data.dedicated.length>0&&<section className="pos-ded__card" aria-label="Veilles dédiées des clients apportés">
   <h3>Veilles dédiées des clients apportés</h3>
   <p className="pos-ded__muted">La commission du partenaire est créée quand vous saisissez la date d’encaissement du relevé ; un remboursement crée la ligne négative correspondante.</p>
   <ul className="pos-ded__list">{data.dedicated.map(d=>{const v=ded[d.statement_id]??{date:today(),refund:''};return <li key={d.statement_id} style={line}>
    <div className="pos-ded__row"><span><b>{d.organization}</b> · {nameOf(d.partner_id)}<br/><span className="pos-ded__muted">{monthLabel(d.month)} · {d.validated?'validé':'pas encore validé'}{d.cashed_on?` · encaissé le ${dayLabel(d.cashed_on)}`:''}{d.refunded_ht_cents?` · remboursé ${euros(d.refunded_ht_cents)} HT`:''}</span></span>
     <span className="pos-ded__amount">{euros(d.amount_ht_cents)} HT</span></div>
    {d.validated&&!d.cashed_on&&<div className="pos-ded__formrow"><label>Encaissé le<input type="date" value={v.date} max={today()} onChange={e=>setDed({...ded,[d.statement_id]:{...v,date:e.target.value}})}/></label>
     <div className="pos-ded__actions" style={{alignSelf:'end'}}><button type="button" className="pos-ded__btn pos-ded__btn--primary" disabled={busy||!v.date}
      onClick={()=>{if(window.confirm(`${d.organization} : ${euros(d.amount_ht_cents)} HT encaissés le ${v.date} ?`))actions.dedicatedCashed(d.statement_id,v.date)}}>Enregistrer l’encaissement</button></div></div>}
    {d.cashed_on&&<div className="pos-ded__formrow">
     <label>Total remboursé à ce jour (€ HT)<input inputMode="decimal" value={v.refund} onChange={e=>setDed({...ded,[d.statement_id]:{...v,refund:e.target.value}})}/></label>
     <label>Remboursé le<input type="date" value={v.date} max={today()} onChange={e=>setDed({...ded,[d.statement_id]:{...v,date:e.target.value}})}/></label>
     <div className="pos-ded__actions" style={{alignSelf:'end'}}><button type="button" className="pos-ded__btn" disabled={busy||!(Number(v.refund.replace(',','.'))>0)||!v.date}
      onClick={()=>{const cents=Math.round(Number(v.refund.replace(',','.'))*100);if(window.confirm(`${d.organization} : ${euros(cents)} HT remboursés au total ?`))actions.dedicatedRefund(d.statement_id,cents,v.date)}}>Enregistrer le remboursement</button></div></div>}
   </li>})}</ul>
  </section>}
  <section className="pos-ded__card" aria-label="Candidatures">
   <h3>Candidatures</h3>
   {data.applications.length?<ul className="pos-ded__list">{data.applications.map(a=><li key={a.id} style={{display:'grid',gap:4,paddingTop:8,borderTop:'1px solid var(--pos-border)'}}>
    <span><b>{a.company}</b> · {a.name} · <span className="pos-ded__muted">{dayLabel(a.created_at)}</span></span>
    <span className="pos-ded__muted">{a.email} · SIRET {a.siret}</span>
    <span className="pos-ded__calc">{a.pitch}</span>
    <div className="pos-ded__actions">{a.is_partner?<span className="pos-ded__pill">Déjà partenaire</span>
     :<button type="button" className="pos-ded__btn" onClick={()=>prefill(a)}>Créer ce partenaire</button>}</div>
   </li>)}</ul>:<p className="pos-ded__muted">Aucune candidature reçue.</p>}
  </section>
 </div>;
}
