import type {Metadata} from 'next';
import {NewPassword} from '../../src/components/NewPassword';
import {PublicSiteShell} from '../../src/ui/v2/public/PublicSite';
import {homePaletteCss} from '../../src/ui/v2/home/palette';
import {HOME_FONT_CSS} from '../../src/ui/v2/home/fonts';
import '../../src/ui/v2/foundations.css';
import '../../src/ui/v2/home/home.css';
import './page.css';
// The page opened by the « mot de passe oublié » e-mail (owner decision, 23 Dec. 2026): the look of the homepage's sign-in
// card. Never indexed, not in the sitemap.
export const metadata:Metadata={title:{absolute:'Nouveau mot de passe | ProspectOS'},robots:{index:false,follow:false}};
export default function Page(){
 return <PublicSiteShell className="pos-home pos-newpwd" lang="fr">
  <style href="pos-home-palette" precedence="default">{HOME_FONT_CSS+homePaletteCss()}</style>
  <main className="pos-newpwd__main"><div className="pos-home__auth"><section className="login card"><NewPassword/></section></div></main>
 </PublicSiteShell>;
}
