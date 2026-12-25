'use client';
// PR B2 — « Afficher le téléphone » (owner decisions, 5 Dec. 2026). On the person's click only (GET prospects/:id/phone).
// The number lives in this component's state only (never in the browser's storage) and is shown with its source:
// « Site officiel » (the page it was read on) or « Google Maps ». A mobile carries « Numéro publié par l'entreprise sur son
// site ». Without a safe number: why, and the other ways to reach the company (letter, visit, LinkedIn).
import {useState} from 'react';
import {Button,Icon} from '../primitives.tsx';
import type {PhoneAnswer} from '../../../contact/phone-api.ts';

type Locale='fr'|'en';
type Api=(path:string,method?:string,body?:unknown)=>Promise<unknown>;
export const PHONE_TEXT={
 fr:{show:'Afficher le numéro',loading:'Recherche du numéro…',site:'Site officiel',google:'Google Maps',mobile:'Numéro publié par l’entreprise sur son site',
  quota:(u:number,l:number)=>`${u} / ${l} numéros affichés aujourd’hui.`,none:'Aucun numéro sûr trouvé pour cette entreprise.',
  reasons:{NO_WEBSITE:'Aucun site officiel n’est enregistré sur la fiche.',UNREADABLE:'Le site officiel n’a pas pu être lu.',NO_NUMBER:'Le site officiel ne publie aucun numéro.',
   IDENTITY_UNCONFIRMED:'Le site ne permet pas de confirmer qu’il s’agit de la même entreprise (SIREN, ou nom et commune du siège) : aucun numéro n’est affiché.'},
  young:(d:number)=>`Entreprise créée il y a ${d} jour${d>1?'s':''} : elle n’a souvent pas encore de numéro publié.`,
  capped:'Téléphone indisponible pour aujourd’hui.',
  other:'Pour la joindre autrement : le courrier au siège (ci-dessous), une visite au siège, ou le dirigeant sur LinkedIn (« Afficher le dirigeant et l’adresse »).',
  visit:'Adresse du siège pour une visite :',retry:'Réessayer'},
 en:{show:'Show the number',loading:'Looking for the number…',site:'Official website',google:'Google Maps',mobile:'Number published by the company on its website',
  quota:(u:number,l:number)=>`${u} / ${l} numbers shown today.`,none:'No safe number found for this company.',
  reasons:{NO_WEBSITE:'No official website is recorded on this record.',UNREADABLE:'The official website could not be read.',NO_NUMBER:'The official website publishes no number.',
   IDENTITY_UNCONFIRMED:'The website does not confirm it is the same company (SIREN, or name and head office town): no number is shown.'},
  young:(d:number)=>`Company created ${d} day${d>1?'s':''} ago: it often has no published number yet.`,
  capped:'Phone unavailable for today.',
  other:'Other ways to reach it: the letter to the head office (below), a visit to the head office, or the executive on LinkedIn (« Show the executive and the address »).',
  visit:'Head office address for a visit:',retry:'Try again'},
} as const;

export function PhoneBlock({api,prospectId,locale,disabled}:{api:Api;prospectId:string;locale:Locale;disabled?:boolean}){
 const t=PHONE_TEXT[locale];
 const [answer,setAnswer]=useState<PhoneAnswer|null>(null);const [loading,setLoading]=useState(false);const [error,setError]=useState('');
 async function load(){setLoading(true);setError('');try{setAnswer(await api(`prospects/${prospectId}/phone`) as PhoneAnswer)}catch(e){setError(e instanceof Error?e.message:String(e))}finally{setLoading(false)}}
 // The one thing to do on this screen: the only button in the action colour (owner decision, 22 Dec. 2026).
 if(!answer)return <div className="pos-preach__item" data-testid="phone-block">
  <Button variant="contact" size="md" iconStart="phone" disabled={disabled||loading} onClick={load}>{loading?t.loading:error?t.retry:t.show}</Button>
  {error&&<p className="pos-perror" role="alert" data-testid="phone-error">{error}</p>}
 </div>;
 if(answer.status==='FOUND')return <div className="pos-preach__answer" data-testid="phone-block">
  <ul className="pos-pphones" data-testid="phone-found">{answer.phones.map((p,i)=><li key={p.number}>
   <a className={`pos-btn pos-btn--${i?'secondary':'contact'} pos-btn--md pos-pphones__number`} href={`tel:${p.number}`}>{p.display}</a>
   <a href={p.source_url} target="_blank" rel="noopener noreferrer">{answer.source==='site'?t.site:t.google}<Icon name="external" size={14}/></a>
   {p.mobile&&<small>{t.mobile}</small>}</li>)}</ul>
  <p className="pos-psec__muted">{t.quota(answer.quota.used,answer.quota.limit)}</p>
 </div>;
 return <div className="pos-preach__answer" data-testid="phone-block" role="status">
  <p className="pos-psec__muted" data-testid="phone-none"><b>{answer.status==='GOOGLE_CAPPED'?t.capped:t.none}</b>{answer.status==='NOT_FOUND'&&<> {t.reasons[answer.reason]}</>}</p>
  {answer.status==='NOT_FOUND'&&answer.created_days!==null&&answer.created_days<120&&<p className="pos-psec__muted">{t.young(answer.created_days)}</p>}
  <p className="pos-psec__muted">{t.other}</p>
  {answer.address&&<p className="pos-psec__muted">{t.visit} {answer.address}</p>}
 </div>;
}
