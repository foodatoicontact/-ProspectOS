// The envelope of /rencontre and of its thanks: the public site's colours and type, without its menu nor its long footer. One thing to do,
// few bytes to download, no page fetched in advance (plain links).
import type {ReactNode} from 'react';
import {Mark,PublicSiteShell} from '../ui/v2/public/PublicSite';
import {REQUEST_FORM_CSS} from '../ui/v2/public/request-form';

const CSS=String.raw`
.pos-ui.pos-public .pos-rencontre{max-width:calc(480px + 2 * var(--pos-public-gutter));padding-block:24px 40px}
.pos-ui.pos-public .pos-rencontre__title{margin:0 0 20px;font-size:clamp(38px,11vw,52px)}
.pos-ui.pos-public .pos-rencontre .pos-request{gap:16px}
.pos-ui.pos-public .pos-rencontre .pos-request button{width:100%;padding-inline:12px;font-size:var(--pos-text-md);text-wrap:balance}
.pos-ui.pos-public .pos-rencontre .pos-request label small{font-size:inherit}
.pos-ui.pos-public .pos-rencontre__thanks{display:grid;gap:14px}
.pos-ui.pos-public .pos-rencontre__foot{display:flex;flex-wrap:wrap;gap:4px 20px;padding-block:12px}
.pos-ui.pos-public .pos-rencontre__foot a{display:inline-flex;align-items:center;min-height:44px}
`;
export function RencontreShell({children}:{children:ReactNode}){
 return <PublicSiteShell lang="fr"
  header={<header className="pos-public__top"><div className="pos-public__wrap pos-public__bar"><a className="pos-public__brand" href="/" aria-label="ProspectOS, accueil"><Mark/><span>ProspectOS</span></a></div></header>}
  footer={<footer className="pos-public__footer"><div className="pos-public__wrap pos-rencontre__foot"><a href="/confidentialite">Confidentialité</a><a href="/mentions-legales">Mentions légales</a></div></footer>}>
  <style href="pos-request" precedence="default">{REQUEST_FORM_CSS}</style>
  <style href="pos-rencontre" precedence="default">{CSS}</style>
  <main className="pos-public__wrap pos-rencontre">{children}</main>
 </PublicSiteShell>;
}
