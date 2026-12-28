'use client';
// A page of the signed-in application with an address of its own (« Votre veille », « Abonnement »): the same menu, bell and colours as the
// other screens (owner request, 28 Dec. 2026: « Un retour clair vers l'appli, et le même menu que les autres pages »). Every entry of
// the menu leads back to /app, on the right screen (src/ui/v2/shell/address.ts). The session is the application's own.
import {useCallback,useEffect,useMemo,useState,type ReactNode} from 'react';
import {createClient} from '@supabase/supabase-js';
import {AppShell,NotificationBell,PwaLayer,displayNameFromToken} from '../shell/AppShell.tsx';
import {appAddress,type AppPlace} from '../shell/address.ts';
import {ThemeProvider} from '../ThemeProvider.tsx';
import {tokensCss} from '../tokens.ts';
import {HOME_FONT_CSS} from '../home/fonts.ts';
import {appPaletteCss} from '../shell/palette.ts';
import {useLocale} from '../../../i18n/useLocale.ts';
import '../foundations.css';
import '../shell/shell.css';
import '../today/today.css';
import './account.css';

const sbUrl=process.env.NEXT_PUBLIC_SUPABASE_URL,sbKey=process.env.NEXT_PUBLIC_SUPABASE_PUBLISHABLE_KEY;
const auth=sbUrl&&sbKey?createClient(sbUrl,sbKey):null;
export const NOT_NOW='Action impossible pour le moment. Réessayez dans un instant.';
export const said=(e:unknown)=>e instanceof Error&&e.message?e.message:NOT_NOW;
export type PageApi=(path:string,method?:string,body?:unknown)=>Promise<any>;
export type PageAccount={email:string|null;role:string|null;entitlement:{plan:string;active:boolean}|null;billing_offers?:any;dedicated_tracking?:{enabled?:boolean;client?:boolean;proposals?:number;statements?:number}};
export type PageContext={api:PageApi;file:(path:string)=>Promise<Blob>;account:PageAccount|null;projects:{id:string;name:string}[]|null};
const go=(p:AppPlace)=>window.location.assign(appAddress(p));

// Without the menu: not signed in, or the session is still being read.
function Plain({children}:{children:ReactNode}){
 return <ThemeProvider className="pos-app">
  <style href="pos-ui-tokens" precedence="default">{tokensCss()}</style>
  <style href="pos-app-palette" precedence="default">{HOME_FONT_CSS+appPaletteCss()}</style>
  <header className="pos-plainbar"><a href="/" className="pos-brand">ProspectOS</a></header>
  <main className="pos-page">{children}</main>
 </ThemeProvider>;
}

export function AccountPage({title,signedOut,children}:{title:string;signedOut:ReactNode;children:(c:PageContext)=>ReactNode}){
 const [token,setToken]=useState<string|null|undefined>(undefined);
 const [account,setAccount]=useState<PageAccount|null>(null);const [projects,setProjects]=useState<{id:string;name:string}[]|null>(null);
 const {locale,setLocale}=useLocale();
 useEffect(()=>{if(!auth){setToken(null);return}auth.auth.getSession().then(({data})=>setToken(data.session?.access_token??null)).catch(()=>setToken(null))},[]);
 // The token is asked for at each call: the session renews it by itself while the page stays open.
 const call=useCallback(async(path:string,method:string,body?:unknown)=>{
  const t=(await auth?.auth.getSession())?.data.session?.access_token;if(!t){setToken(null);throw Error('Votre session est terminée. Reconnectez-vous.')}
  return fetch(`/api/v1/${path}`,{method,headers:{Authorization:`Bearer ${t}`,...(body?{'Content-Type':'application/json'}:{})},body:body?JSON.stringify(body):undefined});
 },[]);
 const api=useCallback<PageApi>(async(path,method='GET',body)=>{
  const res=await call(path,method,body),d=await res.json().catch(()=>({}));if(!res.ok)throw Object.assign(Error(typeof d?.error==='string'?d.error:NOT_NOW),{code:d?.code,company:d?.company});return d},[call]);
 const file=useCallback(async(path:string)=>{const res=await call(path,'GET');if(!res.ok)throw Error('Téléchargement impossible pour le moment.');return res.blob()},[call]);
 const signedIn=!!token;
 useEffect(()=>{if(!signedIn)return;
  api('account').then(setAccount).catch(()=>{});
  api('projects').then(rows=>setProjects((rows as {id:string;name:string}[]).map(p=>({id:p.id,name:p.name})))).catch(()=>{})},[signedIn,api]);
 const context=useMemo(()=>({api,file,account,projects}),[api,file,account,projects]);
 if(token===undefined)return <Plain><p className="pos-page__soft">Chargement…</p></Plain>;
 if(token===null)return <Plain>{signedOut}</Plain>;
 const internal=account?.entitlement?.plan==='INTERNAL',tracking=account?.dedicated_tracking;
 return <AppShell locale={locale} current={null} title={title} onNavigate={nav=>go({nav})}
  bell={v=><NotificationBell api={api} variant={v} onOpen={screen=>go({screen})}/>} pwa={<PwaLayer api={api} locale={locale}/>}
  project={{projects:projects??[],currentId:projects?.[0]?.id??'',busy:!projects,onSelect:project=>go({project}),onNew:()=>go({newProject:true})}}
  account={{mode:'live',email:account?.email??'',displayName:displayNameFromToken(token),internal,busy:false,onLocale:setLocale,
   onAccount:()=>go({account:'compte'}),onTeam:()=>go({account:'equipe'}),onPrivacy:()=>go({account:'confidentialite'}),onOfferTarget:()=>go({nav:'settings'}),onSources:()=>go({nav:'sources'}),
   onBetaAnalytics:()=>go({screen:'beta-analytics'}),onResetDemo:()=>{},onSignOut:()=>{void auth?.auth.signOut().catch(()=>{}).finally(()=>window.location.assign('/'))},
   dedicated:tracking?.client?()=>go({screen:'dedicated'}):null,dedicatedPending:(tracking?.proposals??0)+(tracking?.statements??0),
   dedicatedAdmin:tracking?.enabled&&internal?()=>go({screen:'dedicated-admin'}):null}}
  screen={<div className="pos-page" lang="fr">{children(context)}</div>}>{null}</AppShell>;
}
