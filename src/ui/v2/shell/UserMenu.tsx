'use client';
// The account menu (ZF-UI0 MOBILE_INFORMATION_ARCHITECTURE). Every entry opens what already exists:
// the account dialog (account, team, data & privacy), the offer & target screen, the sources screen, the language and
// theme choices, sign-out. Bêta Analytics and the Cockpit only for an INTERNAL plan. In the demo: language, theme, reset, exit.
import {Chip,ChipGroup,Icon} from '../primitives.tsx';
import {ThemeSwitcher} from '../ThemeSwitcher.tsx';
import type {Locale} from '../../../i18n/locale.ts';
import {clearAllDrafts} from '../../../icp-import/client.ts';

export type UserMenuProps={
 mode:'live'|'demo';email:string;displayName?:string|null;internal:boolean;busy:boolean;locale:Locale;onLocale:(l:Locale)=>void;
 onAccount:()=>void;onTeam:()=>void;onOfferTarget:()=>void;onSources:()=>void;onPrivacy:()=>void;
 onBetaAnalytics:()=>void;onSignOut:()=>void;onResetDemo:()=>void;
 // Veille dédiée (migration 043): the client's follow-up space / the administrator's dashboard. Absent or null = no entry.
 dedicated?:(()=>void)|null;dedicatedAdmin?:(()=>void)|null;
 // Actions waiting in the follow-up space (proposal to accept, statement to validate): shown next to the entry.
 dedicatedPending?:number;
};

export const MENU_TEXT:Record<Locale,{title:string;trigger:string;demo:string;account:string;watch:string;team:string;offer:string;sources:string;
 language:string;theme:string;privacy:string;privacyPolicy:string;creations:string;beta:string;dedicated:string;dedicatedAdmin:string;cockpit:string;notifications:string;signOut:string;exitDemo:string;resetDemo:string}>={
 fr:{title:'Compte',trigger:'Menu du compte : langue, thème, compte, déconnexion',demo:'Démo sur cet appareil',account:'Compte',watch:'Votre veille',
  team:'Organisation et équipe',offer:'Offre et cible',sources:'Sources',language:'Langue',theme:'Thème',privacy:'Données et confidentialité',
  privacyPolicy:'Politique de confidentialité',creations:'Créations d’entreprises',beta:'Bêta Analytics',dedicated:'Veille dédiée, suivi',dedicatedAdmin:'Veille dédiée, clients',cockpit:'Cockpit',notifications:'Notifications',signOut:'Se déconnecter',exitDemo:'Quitter la démo',resetDemo:'Réinitialiser la démo'},
 en:{title:'Account',trigger:'Account menu: language, theme, account, sign out',demo:'Demo on this device',account:'Account',watch:'Your watch',
  team:'Organization and team',offer:'Offer and target',sources:'Sources',language:'Language',theme:'Theme',privacy:'Data and privacy',
  privacyPolicy:'Privacy policy',creations:'New businesses (France)',beta:'Beta Analytics',dedicated:'Dedicated watch, tracking',dedicatedAdmin:'Dedicated watch, clients',cockpit:'Cockpit',notifications:'Notifications',signOut:'Sign out',exitDemo:'Exit demo',resetDemo:'Reset demo'},
};

function Item({label,onClick,disabled,danger}:{label:string;onClick:()=>void;disabled?:boolean;danger?:boolean}){
 return <li><button type="button" className={`pos-menu__item${danger?' pos-menu__item--danger':''}`} disabled={disabled} onClick={onClick}>
  <span className="pos-menu__label">{label}</span>
 </button></li>;
}

export function UserMenuContent(p:UserMenuProps&{onDone:()=>void}){
 const t=MENU_TEXT[p.locale];
 // Close first, then act: the action may open a dialog or leave the workspace.
 const act=(fn:()=>void)=>()=>{p.onDone();fn()};
 const live=p.mode==='live';
 return <div className="pos-usermenu">
  <p className="pos-menu__who">{live?p.email:t.demo}</p>
  <ul className="pos-menu__list">
   {live&&<Item label={t.account} onClick={act(p.onAccount)}/>}
   {/* « Votre veille » (owner request, 28 Dec. 2026): the self-service watch has its own address, the same from every page. */}
   {live&&<li><a className="pos-menu__item" href="/veille" onClick={p.onDone}><span className="pos-menu__label">{t.watch}</span></a></li>}
   {live&&<Item label={t.team} onClick={act(p.onTeam)}/>}
   <Item label={t.offer} onClick={act(p.onOfferTarget)}/>
   <Item label={t.sources} onClick={act(p.onSources)}/>
   {/* The public company-creation barometer, opened beside the app (live and demo alike). */}
   <li><a className="pos-menu__item" href="/creations-entreprises" target="_blank" rel="noopener" onClick={p.onDone}>
    <span className="pos-menu__label">{t.creations}</span><Icon name="external" size={14}/></a></li>
   {live&&<Item label={t.privacy} onClick={act(p.onPrivacy)}/>}
   {/* Web push (migration 057): the settings of src/ui/v2/pwa/PwaLayer.tsx, mounted in the signed-in app. */}
   {live&&<Item label={t.notifications} onClick={act(()=>window.dispatchEvent(new Event('prospectos:open-notification-settings')))}/>}
   {live&&p.internal&&<Item label={t.beta} onClick={act(p.onBetaAnalytics)}/>}
   {/* Cockpit administrateur (migration 056): its own page; the database still checks the INTERNAL entitlement. */}
   {live&&p.internal&&<li><a className="pos-menu__item" href="/cockpit" onClick={p.onDone}><span className="pos-menu__label">{t.cockpit}</span></a></li>}
   {live&&p.dedicated&&<Item label={p.dedicatedPending?`${t.dedicated} (${p.dedicatedPending})`:t.dedicated} onClick={act(p.dedicated)}/>}
   {live&&p.dedicatedAdmin&&<Item label={t.dedicatedAdmin} onClick={act(p.dedicatedAdmin)}/>}
  </ul>
  <div className="pos-menu__group">
   <p className="pos-menu__heading">{t.language}</p>
   <ChipGroup label={t.language} variant="segmented">
    {(['fr','en'] as const).map(l=><Chip key={l} pressed={p.locale===l} onPressedChange={()=>p.onLocale(l)} lang={l}>{l==='fr'?'Français':'English'}</Chip>)}
   </ChipGroup>
  </div>
  <div className="pos-menu__group">
   <p className="pos-menu__heading">{t.theme}</p>
   <ThemeSwitcher locale={p.locale}/>
  </div>
  {live&&<p className="pos-menu__note"><a href="/confidentialite" target="_blank" rel="noreferrer">{t.privacyPolicy}</a></p>}
  <div className="pos-menu__sep" role="presentation"/>
  <ul className="pos-menu__list">
   {!live&&<Item label={t.resetDemo} disabled={p.busy} onClick={act(p.onResetDemo)}/>}
   {/* Signing out also clears the ICP import drafts kept in this tab (src/icp-import/client.ts). */}
   <Item label={live?t.signOut:t.exitDemo} disabled={p.busy} danger onClick={act(()=>{clearAllDrafts();p.onSignOut()})}/>
  </ul>
 </div>;
}
