'use client';
// Cockpit administrateur — « Veille » (migration 090): the Monday lists of the self-service watch. While
// VEILLE_DELIVERY_DIRECT is absent, nothing reaches a customer until « Valider l'envoi » here (owner decision: the first
// weeks are checked by hand). The database checks the administrator on every call.
import {useCallback,useEffect,useState} from 'react';
import '../dedicated/dedicated.css';
type Api=(path:string,method?:string,body?:unknown)=>Promise<any>;
type Item={siren:string;name:string;kind:string;event_on:string;department:string|null;commune:string|null;why:string;note:string|null;source_url:string};
type Delivery={id:string;week_start:string;status:'TO_VALIDATE'|'SENT';count:number;items:Item[];organization:string;scope:string;regions:string[];trade_key:string;validated_at:string|null;reminded_at:string|null};
const KIND:Record<string,string>={TRANSFERT_SIEGE:'Transfert de siège',VENTE_FONDS:'Reprise d’un fonds',CREATION:'Création',ETABLISSEMENT:'Nouvel établissement'};
const fr=(iso:string)=>new Date(`${iso.slice(0,10)}T12:00:00Z`).toLocaleDateString('fr-FR',{day:'numeric',month:'long',timeZone:'UTC'});
const message=(e:unknown)=>e instanceof Error&&e.message?e.message:'Action impossible pour le moment.';
export function CockpitWatch({api}:{api:Api}){
 const [rows,setRows]=useState<Delivery[]|null>(null);const [open,setOpen]=useState<string|null>(null);
 const [error,setError]=useState('');const [notice,setNotice]=useState('');const [busy,setBusy]=useState(false);
 const load=useCallback(async()=>{try{setRows((await api('watch/admin/deliveries')).deliveries??[]);setError('')}catch(e){setError(message(e))}},[api]);
 useEffect(()=>{load()},[load]);
 const validate=async(d:Delivery)=>{
  if(!window.confirm(`Envoyer la liste de ${d.count} entreprise${d.count>1?'s':''} à ${d.organization} ?`))return;
  setBusy(true);setError('');setNotice('');
  try{await api(`watch/admin/deliveries/${d.id}/validate`,'POST',{});setNotice('Liste envoyée : le client la voit dans « Votre veille » et reçoit un e-mail.');await load()}
  catch(e){setError(message(e))}finally{setBusy(false)}
 };
 const todo=(rows??[]).filter(r=>r.status==='TO_VALIDATE');
 return <div className="pos-ded" data-testid="cockpit-watch">
  <h2>Veille en libre-service</h2>
  <p className="pos-ded__muted">Les listes du lundi. Rien n’est envoyé au client tant que vous n’avez pas cliqué « Valider l’envoi ».</p>
  {error&&<p className="pos-ded__note pos-ded__note--error" role="alert">{error}</p>}
  {notice&&<p className="pos-ded__note" role="status">{notice}</p>}
  {!rows&&!error&&<p className="pos-ded__muted">Chargement…</p>}
  {rows&&!rows.length&&<p className="pos-ded__muted">Aucune liste pour le moment.</p>}
  {rows&&rows.length>0&&<p><b>{todo.length}</b> liste{todo.length>1?'s':''} à valider.</p>}
  {(rows??[]).map(d=><section key={d.id} className="pos-ded__card" style={{marginBottom:12}}>
   <p><b>{d.organization}</b> · semaine du {fr(d.week_start)} · {d.count} entreprise{d.count>1?'s':''} · {d.status==='SENT'?'envoyée':'à valider'}</p>
   <div className="pos-ded__actions">
    <button type="button" className="pos-ded__btn" onClick={()=>setOpen(open===d.id?null:d.id)}>{open===d.id?'Masquer la liste':'Voir la liste'}</button>
    {d.status==='TO_VALIDATE'&&<button type="button" className="pos-ded__btn pos-ded__btn--primary" disabled={busy} onClick={()=>validate(d)}>Valider l’envoi</button>}
   </div>
   {open===d.id&&<ol style={{paddingLeft:18}}>{d.items.map(i=><li key={i.siren} style={{marginBottom:8}}>
    <b>{i.name}</b> — {KIND[i.kind]??i.kind} · {[i.commune,i.department].filter(Boolean).join(' · ')} · {fr(i.event_on)}<br/>
    <span>{i.why}</span>{i.note&&<><br/><span className="pos-ded__muted">{i.note}</span></>}<br/>
    <a href={i.source_url} target="_blank" rel="noreferrer">Source officielle</a></li>)}</ol>}
  </section>)}
 </div>;
}
