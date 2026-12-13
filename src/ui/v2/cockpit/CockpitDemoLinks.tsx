'use client';
// Cockpit administrateur — « Liens de démo » (migration 087, owner decisions of 13 Dec. 2026). Create a read-only link
// « Aujourd'hui » for a project that has a watch profile (7 days, its address shown this once), see every demo link with
// the date and time of each opening (no address, no tracking — link-preview robots are never counted), revoke a link:
// it shows « Lien expiré ou invalide » at its next opening.
import {useCallback,useEffect,useState} from 'react';
type Api=(path:string,method?:string,body?:unknown)=>Promise<any>;
type Link={id:string;kind:'list'|'today';project:string;organization:string;created_at:string;expires_at:string;revoked_at:string|null;
 view_count:number;last_viewed_at:string|null;active:boolean;opens:string[]};
type Project={id:string;name:string;organization:string;trade_key:string|null};
const at=(iso:string)=>new Date(iso).toLocaleString('fr-FR',{day:'numeric',month:'short',hour:'2-digit',minute:'2-digit',timeZone:'Europe/Paris'});
const day=(iso:string)=>new Date(iso).toLocaleDateString('fr-FR',{day:'numeric',month:'long',timeZone:'Europe/Paris'});
export function CockpitDemoLinks({api}:{api:Api}){
 const [links,setLinks]=useState<Link[]>([]);const [projects,setProjects]=useState<Project[]>([]);
 const [project,setProject]=useState('');const [created,setCreated]=useState<string|null>(null);
 const [error,setError]=useState('');const [busy,setBusy]=useState(false);
 const load=useCallback(async()=>{try{const d=await api('cockpit/demo-links');setLinks(d?.links??[]);setProjects(d?.projects??[]);setError('')}
  catch(e){setError(e instanceof Error?e.message:'Action impossible pour le moment.')}},[api]);
 useEffect(()=>{load()},[load]);
 const create=async()=>{if(!project)return;setBusy(true);setCreated(null);
  try{const d=await api('cockpit/demo-links','POST',{project_id:project});setCreated(d.link);await load()}
  catch(e){setError(e instanceof Error?e.message:'Action impossible pour le moment.')}finally{setBusy(false)}};
 const revoke=async(id:string)=>{if(!confirm('Révoquer ce lien ? Il affichera « Lien expiré ou invalide » dès sa prochaine ouverture.'))return;setBusy(true);
  try{await api(`cockpit/demo-links/${id}/revoke`,'POST',{});await load()}catch(e){setError(e instanceof Error?e.message:'Action impossible pour le moment.')}finally{setBusy(false)}};
 return <div className="pos-ded" data-testid="cockpit-demo-links"><h2>Liens de démo</h2>
  {error&&<p className="pos-ded__note pos-ded__note--error" role="alert">{error}</p>}
  <section aria-label="Créer un lien Aujourd’hui"><p className="pos-ded__muted">Un lien « Aujourd’hui » montre en lecture seule l’écran Aujourd’hui d’un projet, pendant 7 jours, sans compte. Aucun export, aucune action possible.</p>
   <div className="pos-ded__actions"><label>Projet <select value={project} onChange={e=>setProject(e.target.value)} disabled={busy}>
    <option value="">Choisir un projet</option>{projects.map(p=><option key={p.id} value={p.id}>{p.organization} · {p.name}</option>)}</select></label>
    <button className="pos-ded__btn pos-ded__btn--primary" disabled={busy||!project} onClick={create}>Créer le lien (7 jours)</button></div>
   {created&&<p className="pos-ded__note" role="status">Lien créé, affiché une seule fois : <input readOnly value={created} onFocus={e=>e.currentTarget.select()} style={{width:'100%'}}/></p>}
  </section>
  <ul className="pos-ded__list">{links.map(l=><li key={l.id} className="pos-cockpit__card">
   <span className="pos-ded__name">{l.organization} · {l.project}</span>
   <span className="pos-cockpit__summary">{l.kind==='today'?'Aujourd’hui':'Liste'} · créé le {day(l.created_at)} · {l.revoked_at?`révoqué le ${day(l.revoked_at)}`:l.active?`valable jusqu’au ${day(l.expires_at)}`:'expiré'}</span>
   <span className="pos-ded__meta">{l.view_count} ouverture{l.view_count>1?'s':''}{l.opens.length?` : ${l.opens.map(at).join(', ')}`:''}</span>
   {l.active&&<div className="pos-ded__actions"><button className="pos-ded__btn" disabled={busy} onClick={()=>revoke(l.id)}>Révoquer</button></div>}
  </li>)}{!links.length&&<li className="pos-ded__muted">Aucun lien de démo pour l’instant.</li>}</ul>
 </div>;
}
