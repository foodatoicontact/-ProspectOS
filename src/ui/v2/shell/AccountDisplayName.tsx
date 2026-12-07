'use client';
// « Nom affiché » lives in the account settings (owner decision, 7 Dec. 2026: it has nothing to do on « Votre cible »). The
// account dialog belongs to the frozen part of app/page.tsx; the v2 shell adds the field inside it, at its end, through a
// portal on the dialog (aria-labelledby="account-title") while it is open.
import {useEffect,useState} from 'react';
import {createPortal} from 'react-dom';
import type {Locale} from '../../../i18n/locale.ts';
import {DisplayNameField} from './DisplayNameField.tsx';

export function AccountDisplayName({open,initial,locale,save}:{open:boolean;initial:string;locale:Locale;save:(name:string)=>Promise<void>}){
 const [host,setHost]=useState<Element|null>(null);
 useEffect(()=>{setHost(open?document.querySelector('[role="dialog"][aria-labelledby="account-title"]'):null)},[open]);
 if(!open||!host)return null;
 return createPortal(<DisplayNameField initial={initial} locale={locale} save={save}/>,host);
}
