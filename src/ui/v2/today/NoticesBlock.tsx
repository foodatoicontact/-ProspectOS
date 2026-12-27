'use client';
// « N entreprises à confirmer » (owner request, 27 Dec. 2026: « Si le client doit agir, mets une ligne simple en bas de la liste »):
// one folded line on Today for everything that waits for the client — the companies whose official notice waits for a person
// (migration 075, owner decisions of 6 Dec. 2026), each one opening its record, where « Confirmer l'entreprise » shows the notice,
// its official link and the register's card; and the cards with a signal to check. A company in both is said once. Nothing is
// confirmed from here.
import {useEffect,useState,type ReactNode} from 'react';
import {Button,Icon} from '../primitives.tsx';
import type {Locale} from '../../../i18n/locale.ts';
import type {V2Card} from './model.ts';

type Api=(path:string,method?:string,body?:unknown)=>Promise<any>;
const TEXT:Record<Locale,{block:(n:number)=>string;body:string;open:string}>={
 fr:{block:n=>n===1?'1 entreprise à confirmer':`${n} entreprises à confirmer`,
  body:'Lisez l’annonce et la fiche du registre, puis confirmez : l’entreprise passe alors « à contacter » si le registre l’autorise.',open:'Ouvrir la fiche'},
 en:{block:n=>n===1?'1 company to confirm':`${n} companies to confirm`,
  body:'Read the notice and the register’s card, then confirm: the company then moves to « to contact » if the register allows it.',open:'Open the record'},
};
export function NoticesBlock({projectId,api,locale,onOpen,cards,rows}:{projectId:string;api:Api;locale:Locale;onOpen:(prospectId:string)=>void;cards:V2Card[];rows:(cards:V2Card[])=>ReactNode}){
 const t=TEXT[locale];
 const [items,setItems]=useState<{prospect_id:string;name:string}[]>([]);const [open,setOpen]=useState(false);
 useEffect(()=>{let live=true;setItems([]);
  api(`projects/${projectId}/notices-pending`).then(r=>{if(live&&Array.isArray(r?.items))setItems(r.items)}).catch(()=>{});
  return()=>{live=false}},[projectId]);
 const noticed=new Set(items.map(i=>i.prospect_id)),others=cards.filter(c=>!noticed.has(c.prospectId)),n=items.length+others.length;
 if(!n)return null;
 return <section className="pos-identify" data-testid="today-confirm">
  <button type="button" className="pos-disclosure" aria-expanded={open} aria-controls="pos-notices-list" onClick={()=>setOpen(!open)}>
   <span>{t.block(n)}</span><Icon name="chevron-down" size={18} className={open?'pos-disclosure__open':undefined}/></button>
  <div id="pos-notices-list" hidden={!open}>{open&&items.length>0&&<ul className="pos-identify__list"><li className="pos-identify__item"><p className="pos-identify__body">{t.body}</p></li>
   {items.map(i=><li key={i.prospect_id} className="pos-identify__item">
    <p className="pos-identify__name">{i.name}</p>
    <Button variant="secondary" size="sm" onClick={()=>onOpen(i.prospect_id)}>{t.open}</Button>
   </li>)}</ul>}{open&&others.length>0&&rows(others)}</div>
 </section>;
}
