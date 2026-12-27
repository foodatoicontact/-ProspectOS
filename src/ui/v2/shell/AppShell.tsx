'use client';
// ProspectOS 2.0 app shell (UI-2, docs/UI_V2.md) — rendered by app/page.tsx only when UI_V2_ENABLED is on.
// ≤ 640 px and 641–1023 px: fixed TopBar (ProspectOS, the project, the account) + fixed BottomNav (4 words, safe area).
// ≥ 1024 px: compact SideNav (project on top, 4 primary + 2 secondary entries, account at the bottom) + workspace.
// Owner request (27 Dec. 2026, one style for ProspectOS): the navigation is night, in words — no logo tile, no initials in a
// square, no icon beside a word. An icon stays only where it is the control itself (account, notifications, open / close).
// The existing screens are rendered unchanged inside `.pos-legacy` (their own styles, in every theme) until UI-3/UI-5
// migrates them. Theme, tokens and primitives come from UI-1; nothing is duplicated here.
import {useRef,useState,type ReactNode,type RefObject} from 'react';
import dynamic from 'next/dynamic';
import '../foundations.css';
import './shell.css';
import {ThemeProvider} from '../ThemeProvider.tsx';
import {Button,Icon} from '../primitives.tsx';
import {Sheet,useIsDesktop} from '../panels.tsx';
import {tokensCss} from '../tokens.ts';
import {HOME_FONT_CSS} from '../home/fonts.ts';
import {appPaletteCss} from './palette.ts';
import {Popover} from './Popover.tsx';
import {ProjectList,PROJECT_TEXT,type ProjectSwitcherProps} from './ProjectSwitcher.tsx';
import {UserMenuContent,MENU_TEXT,type UserMenuProps} from './UserMenu.tsx';
import {NAV_LABEL,PRIMARY_NAV,SECONDARY_NAV,type NavKey} from './nav.ts';
import type {Locale} from '../../../i18n/locale.ts';

export type AppShellProps={
 locale:Locale;current:NavKey|null;onNavigate:(key:NavKey)=>void;
 project:ProjectSwitcherProps;account:Omit<UserMenuProps,'locale'>;
 title:string;actions?:ShellAction[];debug?:ReactNode;children:ReactNode;
 // A notice shown over the workspace (e.g. the veille dédiée sign-in notice); absent = nothing.
 notice?:ReactNode;
 // The notification centre (NotificationBell), shown in the top bar and in the side navigation; absent = no bell.
 bell?:(variant:'top'|'side')=>ReactNode;
 // A screen already migrated to v2 (UI-3: Today 2.0) replaces the legacy region for that view.
 screen?:ReactNode;
 // ProspectOS installable (migration 057): the install invitation, notification offer and settings; absent = nothing.
 pwa?:ReactNode;
};
// Actions that belong to the current screen (e.g. Prospects: export, add) — no longer global buttons of the envelope.
export type ShellAction={key:string;label:string;onClick:()=>void;primary?:boolean;disabled?:boolean};

const SHELL_TEXT:Record<Locale,{skip:string;primary:string;secondary:string;home:string}>={
 fr:{skip:'Aller au contenu',primary:'Navigation principale',secondary:'Configuration',home:'ProspectOS'},
 en:{skip:'Skip to content',primary:'Main navigation',secondary:'Configuration',home:'ProspectOS'},
};

// Owner decision (6 Dec. 2026): the display name first, the sign-in email when it is empty.
const whose=(a:{email:string;displayName?:string|null})=>a.displayName?.trim()||a.email;

function NavButton({k,current,locale,onNavigate,variant}:{k:NavKey;current:NavKey|null;locale:Locale;onNavigate:(k:NavKey)=>void;variant:'side'|'bottom'}){
 const on=current===k;
 return <button type="button" className={`pos-nav__item pos-nav__item--${variant}`} aria-current={on?'page':undefined} onClick={()=>onNavigate(k)}>
  <span className="pos-nav__label">{NAV_LABEL[locale][k]}</span>
 </button>;
}

function ProjectTrigger({p,locale,open,onOpen,triggerRef,variant}:{p:ProjectSwitcherProps;locale:Locale;open:boolean;onOpen:()=>void;
 triggerRef:RefObject<HTMLButtonElement|null>;variant:'top'|'side'}){
 const name=p.projects.find(x=>x.id===p.currentId)?.name??PROJECT_TEXT[locale].none;
 return <button ref={triggerRef} type="button" className={`pos-project pos-project--${variant}`} aria-haspopup="dialog" aria-expanded={open}
  aria-label={PROJECT_TEXT[locale].trigger(name)} onClick={onOpen}>
  <span className="pos-project__name">{name}</span><Icon name="chevron-down" size={16}/>
 </button>;
}

export function TopBar({locale,project,projectOpen,menuOpen,onProject,onMenu,projectRef,menuRef,bell}:{locale:Locale;project:ProjectSwitcherProps;bell?:ReactNode;
 projectOpen:boolean;menuOpen:boolean;onProject:()=>void;onMenu:()=>void;
 projectRef:RefObject<HTMLButtonElement|null>;menuRef:RefObject<HTMLButtonElement|null>}){
 return <header className="pos-topbar">
  <span className="pos-brand">ProspectOS</span>
  <ProjectTrigger p={project} locale={locale} open={projectOpen} onOpen={onProject} triggerRef={projectRef} variant="top"/>
  {bell}
  <button ref={menuRef} type="button" className="pos-iconbtn" aria-haspopup="dialog" aria-expanded={menuOpen} aria-label={MENU_TEXT[locale].trigger} onClick={onMenu}><Icon name="declared" size={22}/></button>
 </header>;
}

export function BottomNav({locale,current,onNavigate}:{locale:Locale;current:NavKey|null;onNavigate:(k:NavKey)=>void}){
 return <nav className="pos-bottomnav" aria-label={SHELL_TEXT[locale].primary}>
  {PRIMARY_NAV.map(k=><NavButton key={k} k={k} current={current} locale={locale} onNavigate={onNavigate} variant="bottom"/>)}
 </nav>;
}

export function SideNav({locale,current,onNavigate,project,account,projectOpen,menuOpen,onProject,onMenu,projectRef,menuRef,onCloseProject,onCloseMenu,bell}:{
 bell?:ReactNode;locale:Locale;current:NavKey|null;onNavigate:(k:NavKey)=>void;project:ProjectSwitcherProps;account:Omit<UserMenuProps,'locale'>;
 projectOpen:boolean;menuOpen:boolean;onProject:()=>void;onMenu:()=>void;onCloseProject:()=>void;onCloseMenu:()=>void;
 projectRef:RefObject<HTMLButtonElement|null>;menuRef:RefObject<HTMLButtonElement|null>}){
 const t=SHELL_TEXT[locale];
 return <aside className="pos-sidenav">
  <div className="pos-sidenav__top"><span className="pos-brand">ProspectOS</span>{bell}</div>
  <div className="pos-sidenav__anchor">
   <ProjectTrigger p={project} locale={locale} open={projectOpen} onOpen={onProject} triggerRef={projectRef} variant="side"/>
   <Popover open={projectOpen} onClose={onCloseProject} label={PROJECT_TEXT[locale].title} anchor={projectRef} className="pos-popover--below">
    <ProjectList {...project} locale={locale} onDone={onCloseProject}/>
   </Popover>
  </div>
  <nav className="pos-sidenav__nav" aria-label={t.primary}>
   {PRIMARY_NAV.map(k=><NavButton key={k} k={k} current={current} locale={locale} onNavigate={onNavigate} variant="side"/>)}
  </nav>
  <div className="pos-sidenav__sep" role="presentation"/>
  <nav className="pos-sidenav__nav" aria-label={t.secondary}>
   {SECONDARY_NAV.map(k=><NavButton key={k} k={k} current={current} locale={locale} onNavigate={onNavigate} variant="side"/>)}
  </nav>
  <div className="pos-sidenav__anchor pos-sidenav__account">
   <Popover open={menuOpen} onClose={onCloseMenu} label={MENU_TEXT[locale].title} anchor={menuRef} className="pos-popover--above">
    <UserMenuContent {...account} locale={locale} onDone={onCloseMenu}/>
   </Popover>
   <button ref={menuRef} type="button" className="pos-account" aria-haspopup="dialog" aria-expanded={menuOpen} aria-label={MENU_TEXT[locale].trigger} onClick={onMenu}>
    <span className="pos-account__name">{account.mode==='live'?whose(account):MENU_TEXT[locale].demo}</span>
    <Icon name="chevron-down" size={16}/>
   </button>
  </div>
 </aside>;
}

export function AppShell({locale,current,onNavigate,project,account,title,actions,debug,notice,bell,children,screen,pwa}:AppShellProps){
 const desktop=useIsDesktop();
 const [projectOpen,setProjectOpen]=useState(false);
 const [menuOpen,setMenuOpen]=useState(false);
 const topProject=useRef<HTMLButtonElement>(null),topMenu=useRef<HTMLButtonElement>(null);
 const sideProject=useRef<HTMLButtonElement>(null),sideMenu=useRef<HTMLButtonElement>(null);
 const navigate=(k:NavKey)=>{setProjectOpen(false);setMenuOpen(false);onNavigate(k)};
 const t=SHELL_TEXT[locale];
 return <ThemeProvider className="pos-app">
  <style href="pos-ui-tokens" precedence="default">{tokensCss()}</style>
  <style href="pos-app-palette" precedence="default">{HOME_FONT_CSS+appPaletteCss()}</style>
  <a className="pos-skip" href="#pos-main">{t.skip}</a>
  <TopBar locale={locale} project={project} projectOpen={projectOpen&&!desktop} menuOpen={menuOpen&&!desktop}
   onProject={()=>{setMenuOpen(false);setProjectOpen(true)}} onMenu={()=>{setProjectOpen(false);setMenuOpen(true)}} projectRef={topProject} menuRef={topMenu} bell={bell?.('top')}/>
  <SideNav locale={locale} current={current} onNavigate={navigate} project={project} account={account}
   projectOpen={projectOpen&&desktop} menuOpen={menuOpen&&desktop} onProject={()=>{setMenuOpen(false);setProjectOpen(o=>!o)}} onMenu={()=>{setProjectOpen(false);setMenuOpen(o=>!o)}}
   onCloseProject={()=>setProjectOpen(false)} onCloseMenu={()=>setMenuOpen(false)} projectRef={sideProject} menuRef={sideMenu} bell={bell?.('side')}/>
  <main id="pos-main" className="pos-app__main" tabIndex={-1}>
   <h1 className="pos-visually-hidden">{title}</h1>
   {debug}{notice}
   {actions&&actions.length>0&&<div className="pos-app__toolbar">{actions.map(a=><Button key={a.key} variant={a.primary?'primary':'secondary'} size="sm"
    disabled={a.disabled} onClick={a.onClick}>{a.label.replace(/^＋\s*/,'')}</Button>)}</div>}
   {screen??<div className="pos-legacy">{children}</div>}
  </main>
  <BottomNav locale={locale} current={current} onNavigate={navigate}/>
  {pwa}
  <Sheet open={projectOpen&&!desktop} onClose={()=>setProjectOpen(false)} title={PROJECT_TEXT[locale].title} locale={locale}>
   <ProjectList {...project} locale={locale} onDone={()=>setProjectOpen(false)}/>
  </Sheet>
  <Sheet open={menuOpen&&!desktop} onClose={()=>setMenuOpen(false)} title={MENU_TEXT[locale].title} locale={locale}>
   <UserMenuContent {...account} locale={locale} onDone={()=>setMenuOpen(false)}/>
  </Sheet>
 </ThemeProvider>;
}
// What the page calls at once, small.
export {outreachDescriptionKey,setApart,isUnidentified,hasAnswers,matchesName} from '../prospects/model.ts';
export {saveProspectsCsv} from '../prospects/export.ts';
export {withoutLegacyForm} from '../onboarding/legacy-form.ts';
export {displayNameFromToken} from './display-name.ts';
export {requestSiteFocus,requestWiden} from '../onboarding/focus.ts';
// The screens (screens.tsx): asked for as soon as the shell is drawn, or right now for someone who has a session. A visitor of the
// homepage gets this small file only (owner request, 27 Dec. 2026).
let asked:Promise<typeof import('./screens.tsx')>|null=null;
const load=()=>import('./screens.tsx');
// One more try after a second: a lost connection must not cost the screen.
const screens=()=>asked??=load().catch(()=>new Promise(r=>setTimeout(r,1000)).then(load)).catch(e=>{asked=null;throw e});
try{if(Object.keys(window.localStorage).some(k=>/^sb-.+-auth-token/.test(k)))screens().catch(()=>{})}catch{/* no storage: with the first drawing */}
export const TodayV2=dynamic(()=>screens().then(m=>m.TodayV2));
export const ProspectsV2=dynamic(()=>screens().then(m=>m.ProspectsV2));
export const ContactSheet=dynamic(()=>screens().then(m=>m.ContactSheet));
export const SearchV2=dynamic(()=>screens().then(m=>m.SearchV2));
export const SearchNative=dynamic(()=>screens().then(m=>m.SearchNative));
export const IcpImport=dynamic(()=>screens().then(m=>m.IcpImport));
export const TendersPanel=dynamic(()=>screens().then(m=>m.TendersPanel));
export const DemoSharePanel=dynamic(()=>screens().then(m=>m.DemoSharePanel));
export const DemoClaim=dynamic(()=>screens().then(m=>m.DemoClaim));
export const ActivityV2=dynamic(()=>screens().then(m=>m.ActivityV2));
export const ActionsNative=dynamic(()=>screens().then(m=>m.ActionsNative));
export const ActivityOverview=dynamic(()=>screens().then(m=>m.ActivityOverview));
export const DedicatedClient=dynamic(()=>screens().then(m=>m.DedicatedClient));
export const DedicatedAdmin=dynamic(()=>screens().then(m=>m.DedicatedAdmin));
export const DedicatedNotice=dynamic(()=>screens().then(m=>m.DedicatedNotice));
export const PwaLayer=dynamic(()=>screens().then(m=>m.PwaLayer));
export const NotificationBell=dynamic(()=>screens().then(m=>m.NotificationBell));
export const ProductTracker=dynamic(()=>screens().then(m=>m.ProductTracker));
export const WelcomeOnce=dynamic(()=>screens().then(m=>m.WelcomeOnce));
export const TrialEnded=dynamic(()=>screens().then(m=>m.TrialEnded));
export const WatchSetup=dynamic(()=>screens().then(m=>m.WatchSetup));
export const DisplayNameField=dynamic(()=>screens().then(m=>m.DisplayNameField));
export const AccountDisplayName=dynamic(()=>screens().then(m=>m.AccountDisplayName));
export const AccountMorningDigest=dynamic(()=>screens().then(m=>m.AccountMorningDigest));
export const TargetScreen=dynamic(()=>screens().then(m=>m.TargetScreen));
export const HomeTradeStart=dynamic(()=>screens().then(m=>m.HomeTradeStart));
export const AdvancedTarget=dynamic(()=>screens().then(m=>m.AdvancedTarget));
export const MorningDigestToggle=dynamic(()=>screens().then(m=>m.MorningDigestToggle));
export const NoticeConfirm=dynamic(()=>screens().then(m=>m.NoticeConfirm));
export const WhyCallBlock=dynamic(()=>screens().then(m=>m.WhyCallBlock));
