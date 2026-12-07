'use client';
// « N annonces officielles à confirmer » (migration 075, owner decisions of 6 Dec. 2026): one folded block on Today, like
// the identification block — the companies whose official notice waits for a person, each one opening its record, where
// « Confirmer l'entreprise » shows the notice, its official link and the register's card. Nothing is confirmed from here.
import {useEffect,useState} from 'react';
import {Button,Icon} from '../primitives.tsx';
import type {Locale} from '../../../i18n/locale.ts';

type Api=(path:string,method?:string,body?:unknown)=>Promise<any>;
const TEXT:Record<Locale,{block:(n:number)=>string;body:string;open:string}>={
 fr:{block:n=>n===1?'1 annonce officielle à confirmer':`${n} annonces officielles à confirmer`,
  body:'Lisez l’annonce et la fiche du registre, puis confirmez : l’entreprise passe alors « à contacter » si le registre l’autorise.',open:'Ouvrir la fiche'},
 en:{block:n=>n===1?'1 official notice to confirm':`${n} official notices to confirm`,
  body:'Read the notice and the register’s card, then confirm: the company then moves to « to contact » if the register allows it.',open:'Open the record'},
};
export function NoticesBlock({projectId,api,locale,onOpen}:{projectId:string;api:Api;locale:Locale;onOpen:(prospectId:string)=>void}){
 const t=TEXT[locale];
 const [items,setItems]=useState<{prospect_id:string;name:string}[]>([]);const [open,setOpen]=useState(false);
 useEffect(()=>{let live=true;setItems([]);
  api(`projects/${projectId}/notices-pending`).then(r=>{if(live&&Array.isArray(r?.items))setItems(r.items)}).catch(()=>{});
  return()=>{live=false}},[projectId]);
 if(!items.length)return null;
 return <section className="pos-identify pos-card" data-testid="today-notices">
  <button type="button" className="pos-disclosure" aria-expanded={open} aria-controls="pos-notices-list" onClick={()=>setOpen(!open)}>
   <span>{t.block(items.length)}</span><Icon name="chevron-down" size={18} className={open?'pos-disclosure__open':undefined}/></button>
  <ul id="pos-notices-list" className="pos-identify__list" hidden={!open}>{open&&<li className="pos-identify__item"><p className="pos-identify__body">{t.body}</p></li>}
   {open&&items.map(i=><li key={i.prospect_id} className="pos-identify__item">
    <p className="pos-identify__name">{i.name}</p>
    <Button variant="primary" size="sm" onClick={()=>onOpen(i.prospect_id)}>{t.open}</Button>
   </li>)}</ul>
 </section>;
}
