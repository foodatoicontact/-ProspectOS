// The application's own values for the shared tokens (owner decision, 22 Dec. 2026: once signed in, the same look as the
// homepage — paper grey and ink, night for the navigation, neon pink for the main action and for what has just changed).
// Same rule as the homepage (src/ui/v2/home/palette.ts): every component keeps reading --pos-* names, only their values
// change here, scoped to the shell (.pos-app). Public pages keep their own values. No halo, no glass, no soft shadow.
// Contrasts are computed in tests/ui-v2-app-palette.test.ts.
import {PAPER,NIGHT,HOT} from '../home/palette.ts';

export type Ground={bg:string;card:string;inset:string;ink:string;soft:string;line:string;hover:string};
// Functional colours: green = checked, amber = to check, red = excluded or error. Never the pink, kept for the action.
export type Functional={verified:string;verify:string;excluded:string};
export const APP_LIGHT:Ground&Functional={...PAPER,verified:'#1B6049',verify:'#7A4300',excluded:'#A80F33'};
export const APP_DARK:Ground&Functional={...NIGHT,verified:'#7CD6AE',verify:'#F2BE6A',excluded:'#FF9D8C'};
export {HOT};

const roles=(c:Ground&Functional,scheme:'light'|'dark'):string=>Object.entries({
 bg:c.bg,'surface-shell':c.bg,'surface-drawer':c.card,'surface-sheet':c.card,'surface-card':c.card,'surface-inset':c.inset,'surface-muted':c.inset,
 glass:c.card,'glass-solid':c.card,'glass-border':c.line,border:c.line,'border-strong':c.soft,hairline:c.line,
 'text-1':c.ink,'text-2':c.soft,'text-3':c.soft,
 accent:c.ink,'accent-hover':c.hover,'on-accent':c.bg,'accent-soft':c.inset,'accent-ring':c.soft,
 ai:c.ink,signal:c.ink,'signal-dot':HOT.fill,'signal-ring':'transparent',
 'toast-bg':c.ink,'toast-fg':c.bg,'mark-bg':c.ink,'mark-fg':c.bg,
 'status-contact-fg':c.ink,'status-contact-bg':c.inset,'status-contact-dot':HOT.fill,
 'status-engage-fg':c.ink,'status-engage-bg':c.inset,'status-engage-dot':c.ink,
 'status-watch-fg':c.soft,'status-watch-bg':c.inset,'status-watch-dot':c.soft,
 'status-declared-fg':c.soft,'status-declared-dot':c.soft,
 'status-verified-fg':c.verified,'status-verified-bg':c.inset,'status-verified-dot':c.verified,
 'status-verify-fg':c.verify,'status-verify-bg':c.inset,'status-verify-dot':c.verify,
 'status-excluded-fg':c.excluded,'status-excluded-bg':c.inset,'status-excluded-dot':c.excluded,
}).map(([k,v])=>`--pos-${k}:${v};`).join('')+`color-scheme:${scheme};`;

const TEXT="var(--font-home-text,'Special Gothic'), system-ui, sans-serif",TITLE="var(--font-home-title,'Special Gothic Condensed One'), 'Arial Narrow', sans-serif";
const shape=Object.entries({
 'action-contact':HOT.fill,'action-contact-hover':HOT.hover,'on-action-contact':HOT.on,focus:HOT.focus,
 halo:'none','glass-highlight':'none','shadow-card':'none','shadow-float':'none','shadow-accent':'none','signal-glow':'none','mark-shadow':'none',
 'blur-glass':'0px','blur-glass-compact':'0px',
 'radius-sm':'3px','radius-md':'3px','radius-lg':'3px','radius-xl':'4px','radius-sheet':'4px','radius-shell':'0px','radius-pill':'3px',
 'font-ui':TEXT,'font-display':TITLE,'tracking-title':'0','leading-title':'1.05',
 'text-xs':'13px','text-sm':'14.5px','text-base':'16px','text-md':'17px','text-lg':'20px','text-xl':'24px','text-2xl':'30px','text-3xl':'44px','text-4xl':'54px',
}).map(([k,v])=>`--pos-${k}:${v};`).join('');

// The screens and dialogs not migrated to v2 yet (settings, sources, account, offers, « Ajouter un prospect », demo banner):
// they keep their own layout and stay light in both themes, but take the same ink, typefaces and corners. Values only.
const OLD=':is(.pos-ui.pos-app :is(.pos-legacy,.demo-mode-banner,.demo-mission),html:has(.pos-ui.pos-app) .modal-backdrop)';
const oldScreens=[
 `${OLD}{--ink:${PAPER.ink};--green:${PAPER.ink};--muted:${PAPER.soft};--line:${PAPER.line};--paper:${PAPER.bg};--font-manrope:${TITLE};--font-dm-sans:${TEXT};font-family:${TEXT};font-synthesis-weight:none}`,
 `${OLD}:is(.demo-mode-banner,.demo-mission){background:${PAPER.card};border:1px solid ${PAPER.line};color:${PAPER.ink}}`,
 `${OLD}:is(.demo-mode-banner,.demo-mission),${OLD} :is(.card,.primary,button,input,select,textarea){border-radius:3px;box-shadow:none}`,
 `${OLD} .primary{background:${PAPER.ink};border-color:${PAPER.ink};color:${PAPER.card}}`,
 `${OLD} .primary:hover:not(:disabled){background:${PAPER.hover}}`,
 `${OLD} :is(h1,h2){font-family:${TITLE};font-weight:400;letter-spacing:0;color:${PAPER.ink}}`,
 `${OLD} :is(h3,strong,b,.price,[class*="price"]){letter-spacing:0}`,
 `${OLD} :is(input,select,textarea,button):focus-visible{outline:2px solid ${HOT.focus};outline-offset:2px;box-shadow:none}`,
 `${OLD} :is(.process-strip li,.process-index){border-radius:3px;background:${PAPER.inset};border-color:${PAPER.line};color:${PAPER.ink}}`,
 `html:has(.pos-ui.pos-app) .modal-backdrop{background:${NIGHT.bg}B3;backdrop-filter:none}`,
 // On a phone the demo must open on the companies: the banner says it is a demo, the steps and the second button wait below.
 `@media (max-width:640px){.pos-ui.pos-app .demo-mission :is(.process-strip,.demo-mission-objective){display:none}}`,
].join('\n');

const APP='.pos-ui.pos-app',NAV=':is(.pos-topbar,.pos-sidenav,.pos-bottomnav)',MENU=':is(.pos-popover)';
export function appPaletteCss():string{
 const light=roles(APP_LIGHT,'light'),dark=roles(APP_DARK,'dark');
 return [
  `${APP}{${light}${shape}}`,
  `${APP}[data-theme="dark"]{${dark}}`,
  `@media (prefers-color-scheme: dark){${APP}:not([data-theme]){${dark}}}`,
  // The navigation is always night; a menu opened from it takes the theme of the page again.
  `${APP} ${NAV}{${dark}}`,
  `${APP} ${NAV} ${MENU}{${light}}`,
  `${APP}[data-theme="dark"] ${NAV} ${MENU}{${dark}}`,
  `@media (prefers-color-scheme: dark){${APP}:not([data-theme]) ${NAV} ${MENU}{${dark}}}`,
  // More contrast requested: the outlines take the colour of the secondary text, in both themes.
  `@media (prefers-contrast:more){${APP},${APP}[data-theme]{--pos-border:var(--pos-border-strong);--pos-hairline:var(--pos-border-strong)}}`,
  // The document behind the application (overscroll, and the strip under the phone's status bar): the bar's night.
  `html:has(${APP}),html:has(${APP}) body{background:${NIGHT.bg}}`,
  oldScreens,
 ].join('\n');
}
