'use client';
// « Confirmer l'entreprise » on the record (migration 075, owner decisions of 6 Dec. 2026). Never around « vérifié par une
// personne »: one screen shows the exact excerpt of the official notice, its official link and the register's card (the
// company and its head office — never an executive); the person confirms with one click. The database re-checks rule 068
// on the register read live and refuses with the reason. « Annuler la confirmation » adds a journal row; nothing is
// changed or deleted, and the full history is shown here.
// 076 (owner decisions of 7 Dec. 2026): a notice the system verified automatically (official notice of the same SIREN,
// register read live, rule 068, event of the trade, head office in the zone) says so, with its date and rule; « Pas
// pertinent » withdraws it the same append-only way. Verifying a fact is not deciding to contact: nothing is ever sent.
import {useEffect,useState} from 'react';
import {Button} from '../primitives.tsx';
import type {Locale} from '../../../i18n/locale.ts';

type Api=(path:string,method?:string,body?:unknown)=>Promise<any>;
type Item={id:string;title:string;excerpt:string;source_url:string;published_at:string|null;state:'TO_CONFIRM'|'CONFIRMED'|'REVOKED'|null;confirmable:boolean;
 auto?:{rule:string|null;at:string;office:string|null}|null};
type JournalRow={id:string;signal_id:string;action:'CONFIRMED'|'REVOKED';actor_kind?:'PERSON'|'SYSTEM'|null;rule?:string|null;reason:string|null;created_at:string};
type Card={siren:string;name:string;activity:string|null;head_office:string|null;active:boolean;created_on:string|null;source_url:string};

const TEXT:Record<Locale,Record<string,string>>={
 fr:{title:'Annonces officielles',confirm:'Confirmer l’entreprise',doConfirm:'Confirmer',close:'Fermer',revoke:'Annuler la confirmation',doRevoke:'Annuler la confirmation',
  reason:'Motif (facultatif)',excerpt:'Extrait exact de l’annonce',official:'Voir l’annonce officielle (bodacc.fr)',registry:'Fiche du registre',name:'Nom',siren:'SIREN',
  activity:'Activité (code)',office:'Siège',state:'État',active:'Active',ceased:'Cessée',created:'Créée le',openRegistry:'Ouvrir la fiche du registre',loading:'Lecture du registre…',
  TO_CONFIRM:'À confirmer',CONFIRMED:'Confirmée',REVOKED:'Confirmation annulée',journal:'Journal',jConfirmed:'Confirmée',jRevoked:'Confirmation annulée',
  done:'Entreprise confirmée : la fiche est recalculée.',undone:'Confirmation annulée : la fiche est recalculée. L’historique est conservé.',
  help:'Vérifiez que l’annonce concerne bien cette entreprise. Votre confirmation est enregistrée à votre nom.',
  AUTO:'Vérifiée automatiquement',autoLine:'Vérifiée automatiquement dans les registres officiels le {date} : annonce officielle au même SIREN, registre lu dans les 24 heures, entreprise active, dans votre zone, événement utile à votre métier.',
  notRelevant:'Pas pertinent',doNotRelevant:'Retirer cette vérification',jAuto:'Vérifiée automatiquement (règle {rule})',
  notRelevantHelp:'La vérification automatique est retirée : la fiche est recalculée. L’historique est conservé.'},
 en:{title:'Official notices',confirm:'Confirm the company',doConfirm:'Confirm',close:'Close',revoke:'Cancel the confirmation',doRevoke:'Cancel the confirmation',
  reason:'Reason (optional)',excerpt:'Exact excerpt of the notice',official:'See the official notice (bodacc.fr)',registry:'Register card',name:'Name',siren:'SIREN',
  activity:'Activity (code)',office:'Head office',state:'State',active:'Active',ceased:'Ceased',created:'Created on',openRegistry:'Open the register card',loading:'Reading the register…',
  TO_CONFIRM:'To confirm',CONFIRMED:'Confirmed',REVOKED:'Confirmation cancelled',journal:'Journal',jConfirmed:'Confirmed',jRevoked:'Confirmation cancelled',
  done:'Company confirmed: the record is recomputed.',undone:'Confirmation cancelled: the record is recomputed. The history is kept.',
  help:'Check that the notice is about this company. Your confirmation is recorded under your name.',
  AUTO:'Verified automatically',autoLine:'Verified automatically in the official registers on {date}: official notice of the same SIREN, register read within 24 hours, company active, in your area, event useful to your trade.',
  notRelevant:'Not relevant',doNotRelevant:'Withdraw this verification',jAuto:'Verified automatically (rule {rule})',
  notRelevantHelp:'The automatic verification is withdrawn: the record is recomputed. The history is kept.'},
};
const CSS=`
.pos-notice{display:grid;gap:var(--pos-space-3,12px)}
.pos-notice h3{margin:0;font-size:var(--pos-text-md,16px)}
.pos-notice__item{border:1px solid var(--pos-border);border-radius:var(--pos-radius-lg,12px);padding:var(--pos-space-3,12px);background:var(--pos-surface-card);display:grid;gap:8px}
.pos-notice__state{font-size:var(--pos-text-sm,14px);font-weight:600;color:var(--pos-text-2)}
.pos-notice blockquote{margin:0;padding:8px 12px;border-left:3px solid var(--pos-border-strong,var(--pos-border));color:var(--pos-text-1);white-space:pre-wrap;overflow-wrap:anywhere}
.pos-notice dl{display:grid;grid-template-columns:minmax(90px,auto) 1fr;gap:4px 12px;margin:0;font-size:var(--pos-text-sm,14px)}
.pos-notice dt{color:var(--pos-text-3)}
.pos-notice dd{margin:0;color:var(--pos-text-1);overflow-wrap:anywhere}
.pos-notice a{color:var(--pos-link,var(--pos-text-1))}
.pos-notice__row{display:flex;gap:8px;flex-wrap:wrap}
.pos-notice textarea{width:100%;min-height:64px;font:inherit;font-size:16px;padding:8px;border:1px solid var(--pos-border);border-radius:8px;background:var(--pos-surface-card);color:var(--pos-text-1)}
.pos-notice__journal{margin:0;padding-left:18px;font-size:var(--pos-text-sm,14px);color:var(--pos-text-2)}
.pos-notice p{margin:0}
`;
const day=(s:string|null,locale:Locale)=>s?new Date(s).toLocaleDateString(locale==='en'?'en-GB':'fr-FR',{day:'numeric',month:'long',year:'numeric'}):'';
const safe=(u:string)=>{try{const x=new URL(u);return x.protocol==='https:'?x.href:null}catch{return null}};

export function NoticeConfirm({prospectId,projectId,api,locale}:{prospectId:string;projectId:string;api:Api;locale:Locale}){
 const t=TEXT[locale];
 const [items,setItems]=useState<Item[]>([]);const [journal,setJournal]=useState<JournalRow[]>([]);
 const [screen,setScreen]=useState<{id:string;mode:'confirm'|'revoke'}|null>(null);const [card,setCard]=useState<Card|null>(null);
 const [reason,setReason]=useState('');const [busy,setBusy]=useState(false);const [note,setNote]=useState('');const [error,setError]=useState('');
 async function load(){const r=await api(`prospects/${prospectId}/notices`);setItems(Array.isArray(r?.items)?r.items:[]);setJournal(Array.isArray(r?.journal)?r.journal:[])}
 useEffect(()=>{setItems([]);setJournal([]);setScreen(null);setNote('');setError('');load().catch(()=>{})},[prospectId]);
 async function open(id:string,mode:'confirm'|'revoke'){
  setScreen({id,mode});setCard(null);setError('');setNote('');setReason('');
  if(mode==='confirm')try{setCard(await api(`signals/${id}/notice-card`))}catch(e){setError(e instanceof Error?e.message:'')}
 }
 async function run(fn:()=>Promise<void>,done:string){
  if(busy)return;setBusy(true);setError('');
  try{await fn();setScreen(null);setNote(done);
   try{await api(`projects/${projectId}/next-best-actions/compute`,'POST',{})}catch{/* recomputed on the next visit */}
   await load();
  }catch(e){setError(e instanceof Error?e.message:'')}finally{setBusy(false)}
 }
 if(!items.length&&!journal.length)return null;
 return <section className="pos-notice" data-testid="notice-confirm"><style>{CSS}</style>
  <h3>{t.title}</h3>
  {items.map(i=>{const link=safe(i.source_url);const showing=screen?.id===i.id;return <div key={i.id} className="pos-notice__item">
   <p className="pos-notice__state">{i.state==='CONFIRMED'&&i.auto?t.AUTO:i.state?t[i.state]:''}{i.published_at?` · ${day(i.published_at,locale)}`:''}</p>
   <p>{i.title}</p>
   {i.state==='CONFIRMED'&&i.auto&&<p data-testid="notice-auto">{t.autoLine.replace('{date}',day(i.auto.at,locale))}</p>}
   {i.state==='CONFIRMED'&&i.auto?.office&&<p data-testid="notice-office">{i.auto.office}</p>}
   {showing&&screen!.mode==='confirm'&&<>
    <p>{t.help}</p>
    <p className="pos-notice__state">{t.excerpt}</p>
    <blockquote data-testid="notice-excerpt">{i.excerpt}</blockquote>
    {link&&<a href={link} target="_blank" rel="noreferrer">{t.official}</a>}
    <p className="pos-notice__state">{t.registry}</p>
    {!card&&!error&&<p>{t.loading}</p>}
    {card&&<dl data-testid="notice-registry">
     <dt>{t.name}</dt><dd>{card.name}</dd><dt>{t.siren}</dt><dd>{card.siren}</dd>
     <dt>{t.activity}</dt><dd>{card.activity??'—'}</dd><dt>{t.office}</dt><dd>{card.head_office??'—'}</dd>
     <dt>{t.state}</dt><dd>{card.active?t.active:t.ceased}</dd><dt>{t.created}</dt><dd>{card.created_on?day(card.created_on,locale):'—'}</dd>
    </dl>}
    {card&&safe(card.source_url)&&<a href={safe(card.source_url)!} target="_blank" rel="noreferrer">{t.openRegistry}</a>}
    <div className="pos-notice__row">
     <Button variant="primary" size="md" disabled={busy||!card} onClick={()=>run(()=>api(`signals/${i.id}/confirm-notice`,'POST',{}),t.done)}>{t.doConfirm}</Button>
     <Button variant="secondary" size="md" disabled={busy} onClick={()=>setScreen(null)}>{t.close}</Button>
    </div>
   </>}
   {showing&&screen!.mode==='revoke'&&<>
    <label htmlFor={`reason-${i.id}`}>{t.reason}</label>
    <textarea id={`reason-${i.id}`} maxLength={300} value={reason} onChange={e=>setReason(e.target.value)}/>
    <div className="pos-notice__row">
     <Button variant="primary" size="md" disabled={busy} onClick={()=>run(()=>api(`signals/${i.id}/revoke-notice`,'POST',reason.trim()?{reason:reason.trim()}:i.auto?{reason:t.notRelevant}:{}),i.auto?t.notRelevantHelp:t.undone)}>{i.auto?t.doNotRelevant:t.doRevoke}</Button>
     <Button variant="secondary" size="md" disabled={busy} onClick={()=>setScreen(null)}>{t.close}</Button>
    </div>
   </>}
   {!showing&&i.confirmable&&<div className="pos-notice__row"><Button variant="primary" size="sm" onClick={()=>open(i.id,'confirm')}>{t.confirm}</Button></div>}
   {!showing&&i.state==='CONFIRMED'&&<div className="pos-notice__row"><Button variant="secondary" size="sm" onClick={()=>open(i.id,'revoke')}>{i.auto?t.notRelevant:t.revoke}</Button></div>}
   {(()=>{const rows=journal.filter(j=>j.signal_id===i.id);return rows.length?<>
    <p className="pos-notice__state">{t.journal}</p>
    <ol className="pos-notice__journal">{rows.map(j=><li key={j.id}>{day(j.created_at,locale)} — {j.action==='CONFIRMED'?(j.actor_kind==='SYSTEM'?t.jAuto.replace('{rule}',j.rule??''):t.jConfirmed):t.jRevoked}{j.reason?` (${j.reason})`:''}</li>)}</ol></>:null})()}
  </div>})}
  {error&&<p role="alert">{error}</p>}
  {note&&<p role="status">{note}</p>}
 </section>;
}
