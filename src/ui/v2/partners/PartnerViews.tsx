'use client';
// Programme partenaires (052, 088) — the partner's space (contrat v3 art. B4, B7): their link and code, their clients
// (organization name, sign-up date, status, offer, HT collected, end of the commission period), the commissions of the month
// and the balance, each line, and each monthly statement with its state and its CSV. Never contact details or a person's
// name: the database sends nothing else (partner_space, migration 088).
import {useState} from 'react';
import {euros,monthLabel,dayLabel,COMMISSION_MONTHS,PAYMENT_DAYS} from '../../../partners/model.ts';
import {statementLabel,CLIENT_STATUS_LABEL,type SpaceData} from './model.ts';
export function PartnerSpaceView({data,onCopy,onDownload}:{data:SpaceData;onCopy?:(text:string)=>Promise<void>|void;onDownload?:(statementId:string,month:string)=>Promise<void>|void}){
 const [copied,setCopied]=useState('');
 const copy=async(what:string,text:string)=>{try{await onCopy?.(text);setCopied(what);setTimeout(()=>setCopied(''),2000)}catch{}};
 const p=data.partner;
 return <div className="pos-ded" aria-labelledby="pos-partner-title">
  <div><h2 id="pos-partner-title">Espace partenaire</h2><p className="pos-ded__muted">{p.company} · {p.rate_percent.toLocaleString('fr-FR')} % du montant HT encaissé sur chaque client apporté, pendant ses {COMMISSION_MONTHS} premiers mois à compter de son premier paiement.</p></div>
  {p.status==='SUSPENDED'&&<p className="pos-ded__note pos-ded__note--error" role="status">Votre partenariat est suspendu : les nouvelles inscriptions ne vous sont plus attribuées. Vos commissions sur les clients déjà apportés restent dues.</p>}
  <section className="pos-ded__card pos-ded__card--accent" aria-label="Votre lien">
   <h3>Votre lien de recommandation</h3>
   <p className="pos-ded__calc"><b>{data.link}</b></p>
   <p className="pos-ded__muted">Ou votre code, à saisir à l’inscription : <b>{p.code}</b></p>
   <div className="pos-ded__actions">
    <button type="button" className="pos-ded__btn pos-ded__btn--primary" onClick={()=>copy('link',data.link)}>{copied==='link'?'Lien copié':'Copier le lien'}</button>
    <button type="button" className="pos-ded__btn" onClick={()=>copy('code',p.code)}>{copied==='code'?'Code copié':'Copier le code'}</button>
   </div>
  </section>
  <section className="pos-ded__card" aria-label="Vos chiffres">
   <div className="pos-ded__grid">
    <div className="pos-ded__stat"><b>{data.signups}</b><span>inscrits</span></div>
    <div className="pos-ded__stat"><b>{data.paying_clients}</b><span>clients payants</span></div>
   </div>
   <div className="pos-ded__row"><span className="pos-ded__muted">Commissions de {monthLabel(data.month)}</span><b>{euros(data.month_commissions_cents)}</b></div>
   <div className="pos-ded__row"><span className="pos-ded__muted">Solde</span><span className="pos-ded__amount">{euros(data.balance_cents)}</span></div>
   <p className="pos-ded__muted">Relevé le 1er de chaque mois. Vous émettez une facture du montant du relevé ; le virement part dans les {PAYMENT_DAYS} jours suivant sa réception, quel qu’en soit le montant.</p>
  </section>
  <section className="pos-ded__card" aria-label="Vos clients">
   <h3>Vos clients</h3>
   {data.clients.length?<table className="pos-ded__table"><tbody>{data.clients.map((c,i)=><tr key={i}>
    <td><b>{c.organization}</b><br/><span className="pos-ded__muted">Inscrit le {dayLabel(c.signed_up_on)} · {CLIENT_STATUS_LABEL[c.status]}{c.offer?` · ${c.offer}`:''}</span>
     {c.commission_until&&<><br/><span className="pos-ded__muted">Commission jusqu’au {dayLabel(c.commission_until)}</span></>}</td>
    <td>{euros(c.ht_cents)} HT</td></tr>)}</tbody></table>
   :<p className="pos-ded__muted">Aucun client pour l’instant : ils apparaissent ici dès leur inscription avec votre lien ou votre code.</p>}
   <p className="pos-ded__muted">Vous voyez le nom de l’organisation, sa date d’inscription, son statut, son offre et les montants hors taxes encaissés : jamais de coordonnées ni de nom de personne.</p>
  </section>
  <section className="pos-ded__card" aria-label="Commissions">
   <h3>Commissions</h3>
   {data.lines.length?<table className="pos-ded__table"><tbody>{data.lines.map((l,i)=><tr key={i}>
    <td><b>{l.organization}</b><br/><span className="pos-ded__muted">{dayLabel(l.occurred_at)} · {l.kind==='REFUND'?'remboursement':`paiement de ${euros(l.base_ht_cents??0)} HT`}{l.source==='DEDICATED'?' · veille dédiée':''}</span></td>
    <td>{euros(l.amount_cents)}</td></tr>)}</tbody></table>
   :<p className="pos-ded__muted">Aucune commission pour l’instant : elles apparaissent ici dès le premier paiement d’un client que vous avez apporté.</p>}
  </section>
  <section className="pos-ded__card" aria-label="Relevés">
   <h3>Relevés mensuels</h3>
   {data.statements.length?<ul className="pos-ded__list">{data.statements.map(s=><li key={s.id} className="pos-ded__row">
    <span><b>{monthLabel(s.month)}</b><br/><span className="pos-ded__muted">{s.payments_count} paiement{s.payments_count>1?'s':''} · {euros(s.month_commissions_cents)} · solde {euros(s.balance_cents)}{s.state==='AWAITING_INVOICE'||s.state==='TO_PAY'?` · à facturer ${euros(s.due_cents)}`:''}</span></span>
    <span style={{display:'grid',gap:4,justifyItems:'end'}}><span className="pos-ded__pill">{statementLabel(s)}</span>
     {onDownload&&<button type="button" className="pos-ded__btn" onClick={()=>onDownload(s.id,s.month)}>Relevé CSV</button>}</span></li>)}</ul>
   :<p className="pos-ded__muted">Votre premier relevé sera établi le 1er du mois prochain.</p>}
  </section>
 </div>;
}
