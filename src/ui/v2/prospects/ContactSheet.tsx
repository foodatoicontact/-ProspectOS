'use client';
// PR B1 — « Joindre le décideur » (owner decision, 5 Dec. 2026), on the record of a company that may be prospected.
// On the person's click, the server reads the register live (GET prospects/:id/contact): executives and head office.
// Nothing is stored — not on the server, not in the browser (no storage, the sheet lives in this component's state).
// - LinkedIn: a people-search address built here and opened by the person (src/contact/contact-sheet.ts).
// - Letter: the message draft, the recipient from the register, the sender typed by the person; copied or printed by
//   them. It ends with the written objection mention (no STOP line: digital messages only). ProspectOS never sends anything.
import {useState} from 'react';
import {Button,Icon} from '../primitives.tsx';
import {PhoneBlock} from './PhoneBlock.tsx';
import {FIND_PHONE_TEXT,mapsSearchUrl} from '../../../contact/maps.ts';
import {letterText,letterReady,linkedinSearchUrl,personName,type ContactSheet as Sheet} from '../../../contact/contact-sheet.ts';

type Locale='fr'|'en';
type Api=(path:string,method?:string,body?:unknown)=>Promise<unknown>;
export const CONTACT_TEXT={
 fr:{title:'Joindre le décideur',intro:'Le dirigeant et l’adresse du siège sont lus au registre public à chaque affichage. ProspectOS ne les enregistre pas.',
  show:'Afficher le dirigeant et l’adresse',loading:'Lecture du registre…',noPeople:'Le registre ne liste aucun dirigeant personne physique pour cette entreprise.',
  linkedin:'Rechercher sur LinkedIn',linkedinNote:'Ouvre une recherche LinkedIn dans un nouvel onglet : vérifiez vous-même qu’il s’agit bien de la bonne personne.',
  maps:'Chercher sur Google Maps',registry:'Fiche au registre',hq:'Siège',noAddress:'Adresse du siège non publiée.',
  letter:'Écrire un courrier au siège',to:'Destinataire',noOne:'L’entreprise (sans nom de personne)',sender:'Votre nom et votre adresse',senderHint:'Ils figurent en tête du courrier et dans la mention d’opposition. Ils ne sont pas enregistrés.',
  needDraft:'Préparez d’abord le message : le courrier en reprend le texte.',needSender:'Indiquez votre adresse : le destinataire doit savoir où écrire pour s’opposer.',
  copy:'Copier le courrier',print:'Imprimer',copied:'Courrier copié.',never:'ProspectOS n’envoie rien : vous imprimez et postez le courrier vous-même.',retry:'Réessayer'},
 en:{title:'Reach the decision maker',intro:'The executive and the head office address are read from the public register each time. ProspectOS does not store them.',
  show:'Show the executive and the address',loading:'Reading the register…',noPeople:'The register lists no executive who is a natural person for this company.',
  linkedin:'Search on LinkedIn',linkedinNote:'Opens a LinkedIn search in a new tab: check yourself that it is the right person.',
  maps:'Search on Google Maps',registry:'Register record',hq:'Head office',noAddress:'Head office address not published.',
  letter:'Write a letter to the head office',to:'Recipient',noOne:'The company (no person named)',sender:'Your name and address',senderHint:'They head the letter and appear in the objection notice. They are not stored.',
  needDraft:'Prepare the message first: the letter uses its text.',needSender:'Enter your address: the recipient must know where to write to object.',
  copy:'Copy the letter',print:'Print',copied:'Letter copied.',never:'ProspectOS sends nothing: you print and post the letter yourself.',retry:'Try again'},
} as const;

function printText(text:string){
 // A hidden frame holding the letter only: the page's own content never reaches the printer.
 const frame=document.createElement('iframe');frame.setAttribute('aria-hidden','true');frame.style.cssText='position:fixed;width:0;height:0;border:0;right:0;bottom:0';
 document.body.appendChild(frame);const doc=frame.contentDocument;if(!doc){frame.remove();return}
 const pre=doc.createElement('pre');pre.textContent=text;pre.style.cssText='font:12pt/1.5 Georgia,serif;white-space:pre-wrap;margin:2.5cm 2cm';
 doc.body.style.margin='0';doc.body.appendChild(pre);
 frame.contentWindow?.focus();frame.contentWindow?.print();setTimeout(()=>frame.remove(),1000);
}

// 22 Dec. 2026: right under « Pourquoi l'appeler » — the number, who to ask for, then the Google Maps search link the person
// opens (« Trouver le numéro », 21 Dec. 2026: company and commune only, nothing fetched or stored).
export function ContactSheet({api,prospectId,draft,locale,disabled,company,city}:{api:Api;prospectId:string;draft:string;locale:Locale;disabled?:boolean;company?:string|null;city?:string|null}){
 const t=CONTACT_TEXT[locale];
 const [sheet,setSheet]=useState<Sheet|null>(null);const [loading,setLoading]=useState(false);const [error,setError]=useState('');
 const [who,setWho]=useState(0);const [sender,setSender]=useState('');const [done,setDone]=useState('');
 async function load(){setLoading(true);setError('');try{setSheet(await api(`prospects/${prospectId}/contact`) as Sheet)}catch(e){setError(e instanceof Error?e.message:String(e))}finally{setLoading(false)}}
 const maps=mapsSearchUrl(company,city);
 const mapsLink=maps&&<a className="pos-btn pos-btn--quiet pos-btn--md" href={maps} target="_blank" rel="noreferrer" title={FIND_PHONE_TEXT[locale].hint} data-testid="record-find-phone"><span className="pos-btn__label">{t.maps}</span><Icon name="external" size={16}/></a>;
 if(!sheet)return <section className="pos-psec" aria-labelledby="pos-prec-contact" data-testid="record-contact">
  <div className="pos-psec__head"><h3 id="pos-prec-contact" className="pos-psec__title">{t.title}</h3></div>
  <div className="pos-preach">
   <PhoneBlock api={api} prospectId={prospectId} locale={locale} disabled={disabled}/>
   <Button variant="secondary" size="md" disabled={disabled||loading} onClick={load} data-product-event="contact_sheet_viewed">{loading?t.loading:error?t.retry:t.show}</Button>
   {mapsLink}
  </div>
  {error&&<p className="pos-perror" role="alert" data-testid="contact-error">{error}</p>}
  <p className="pos-psec__muted">{t.intro}</p>
 </section>;
 const person=sheet.people[who]??null;
 const letter=letterText({sheet,person,sender,body:draft,locale,date:new Date()});
 const ready=letterReady(sender,draft);
 return <section className="pos-psec" aria-labelledby="pos-prec-contact" data-testid="record-contact">
  <div className="pos-psec__head"><h3 id="pos-prec-contact" className="pos-psec__title">{t.title}</h3>
   <div className="pos-psec__actions"><a className="pos-btn pos-btn--quiet pos-btn--sm" href={sheet.source_url} target="_blank" rel="noopener noreferrer"><span className="pos-btn__label">{t.registry}</span><Icon name="external" size={14}/></a></div></div>
  {sheet.people.length?<ul className="pos-ppeople" data-testid="contact-people">{sheet.people.map((p,i)=><li key={i}><b>{personName(p)}</b><span>{p.role}</span>
   <a href={linkedinSearchUrl(p,sheet.name)} target="_blank" rel="noopener noreferrer" data-product-event="linkedin_search_opened" title={t.linkedinNote}>{t.linkedin}<Icon name="external" size={14}/></a></li>)}</ul>
   :<p className="pos-psec__muted">{t.noPeople}</p>}
  <p className="pos-psec__muted"><b>{t.hq} :</b> {sheet.address??t.noAddress}</p>
  <div className="pos-preach"><PhoneBlock api={api} prospectId={prospectId} locale={locale} disabled={disabled}/>{mapsLink}</div>
  <p className="pos-psec__muted">{t.intro}</p>
  <details className="pos-pdetails pos-pletter" data-testid="contact-letter-form"><summary>{t.letter}<Icon name="chevron-down" size={16}/></summary>
  {sheet.people.length>0&&<label className="pos-pfilter pos-pfilter--full"><span>{t.to}</span>
   <select value={who} onChange={e=>setWho(Number(e.target.value))} data-testid="contact-recipient">
    {sheet.people.map((p,i)=><option key={i} value={i}>{personName(p)} — {p.role}</option>)}<option value={-1}>{t.noOne}</option></select><Icon name="chevron-down" size={16}/></label>}
  <label className="pos-pcheck pos-pcheck--block"><span>{t.sender}</span>
   <textarea className="pos-pdraft" rows={3} value={sender} onChange={e=>setSender(e.target.value)} autoComplete="off" data-testid="contact-sender"/></label>
  <p className="pos-psec__muted">{t.senderHint}</p>
  {!draft.trim()?<p className="pos-psec__muted" role="note">{t.needDraft}</p>:<textarea className="pos-pdraft" readOnly rows={12} value={letter} aria-label={t.letter} data-testid="contact-letter"/>}
  {draft.trim()&&!ready&&<p className="pos-psec__muted" role="note">{t.needSender}</p>}
  <div className="pos-pactions">
   <Button variant="secondary" size="md" disabled={!ready} data-product-event="letter_copied" onClick={async()=>{try{await navigator.clipboard.writeText(letter);setDone(t.copied)}catch{setDone('')}}}>{t.copy}</Button>
   <Button variant="quiet" size="md" disabled={!ready} data-product-event="letter_printed" onClick={()=>printText(letter)}>{t.print}</Button>
  </div>
  {done&&<p className="pos-psec__muted" role="status">{done}</p>}
  <p className="pos-psec__muted">{t.never}</p></details>
 </section>;
}
