// The two typefaces of the homepage, self-hosted like the others (src/fonts.ts): downloaded at build time, served by the
// site. They exist only on the homepage and, since 22 Dec. 2026, in the application (same look once signed in). The title face
// is preloaded: it draws the first line people read.
import {Special_Gothic,Special_Gothic_Condensed_One} from 'next/font/google';
const title=Special_Gothic_Condensed_One({subsets:['latin'],weight:'400',display:'swap'});
const text=Special_Gothic({subsets:['latin'],display:'swap'});
export const HOME_FONT_CSS=`.pos-ui.pos-home,.pos-ui.pos-app,html:has(.pos-ui.pos-app) .modal-backdrop{--font-home-title:${title.style.fontFamily};--font-home-text:${text.style.fontFamily}}`;
