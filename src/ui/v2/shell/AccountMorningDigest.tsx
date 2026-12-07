'use client';
// The morning recap in the account settings (owner decision, 7 Dec. 2026): « Plus tard » on Aujourd'hui only hides the
// offer, the setting stays here. Same portal as « Nom affiché » (AccountDisplayName): the account dialog belongs to the
// frozen part of app/page.tsx, the v2 shell adds the toggle inside it while it is open.
import {useEffect,useState} from 'react';
import {createPortal} from 'react-dom';
import type {Locale} from '../../../i18n/locale.ts';
import {MorningDigestToggle} from '../today/MorningDigestToggle.tsx';

type Api=(path:string,method?:string,body?:unknown)=>Promise<any>;
export function AccountMorningDigest({open,api,locale}:{open:boolean;api:Api;locale:Locale}){
 const [host,setHost]=useState<Element|null>(null);
 useEffect(()=>{setHost(open?document.querySelector('[role="dialog"][aria-labelledby="account-title"]'):null)},[open]);
 if(!open||!host)return null;
 return createPortal(<MorningDigestToggle api={api} locale={locale}/>,host);
}
