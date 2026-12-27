// The application's own names for the ONE palette of ProspectOS (owner request, 27 Dec. 2026: « Le style de l'accueil devient le
// seul style de ProspectOS »): paper grey and ink, night for the navigation. No colour and no typeface is written here, they
// all come from src/ui/v2/home/palette.ts. The main action is ink. The pink (--pos-hot) marks what has just changed, once per
// screen, and nothing else. No halo, no glass, no soft shadow, no corner above 4 px. Contrasts: tests/ui-v2-app-palette.test.ts.
import {PAPER,NIGHT,HOT,STATE,FONT_TEXT,FONT_TITLE,type Ground} from '../home/palette.ts';
import {dialogCss} from './dialogs.ts';

export type State={verified:string;verify:string;excluded:string};
export const APP_LIGHT:Ground&State={...PAPER,...STATE.light};
export const APP_DARK:Ground&State={...NIGHT,...STATE.dark};

const roles=(c:Ground&State,scheme:'light'|'dark'):string=>Object.entries({
 bg:c.bg,'surface-shell':c.bg,'surface-drawer':c.card,'surface-sheet':c.card,'surface-card':c.card,'surface-inset':c.inset,'surface-muted':c.inset,
 glass:c.card,'glass-solid':c.card,'glass-border':c.line,border:c.line,'border-strong':c.soft,hairline:c.line,
 'text-1':c.ink,'text-2':c.soft,'text-3':c.soft,
 accent:c.ink,'accent-hover':c.hover,'on-accent':c.bg,'accent-soft':c.inset,'accent-ring':c.soft,
 ai:c.ink,signal:c.ink,'signal-dot':c.ink,
 'action-contact':c.ink,'action-contact-hover':c.hover,'on-action-contact':c.bg,'signal-ring':'transparent',
 'toast-bg':c.ink,'toast-fg':c.bg,'mark-bg':c.ink,'mark-fg':c.bg,
 'status-contact-fg':c.ink,'status-contact-bg':c.inset,'status-contact-dot':c.ink,
 'status-engage-fg':c.ink,'status-engage-bg':c.inset,'status-engage-dot':c.ink,
 'status-watch-fg':c.soft,'status-watch-bg':c.inset,'status-watch-dot':c.soft,
 'status-declared-fg':c.soft,'status-declared-dot':c.soft,
 'status-verified-fg':c.verified,'status-verified-bg':c.inset,'status-verified-dot':c.verified,
 'status-verify-fg':c.verify,'status-verify-bg':c.inset,'status-verify-dot':c.verify,
 'status-excluded-fg':c.excluded,'status-excluded-bg':c.inset,'status-excluded-dot':c.excluded,
}).map(([k,v])=>`--pos-${k}:${v};`).join('')+`color-scheme:${scheme};`;

const shape=Object.entries({
 hot:HOT.fill,'on-hot':HOT.on,focus:HOT.focus,
 halo:'none','glass-highlight':'none','shadow-card':'none','shadow-float':'none','shadow-accent':'none','shadow-sheet':'none','signal-glow':'none','mark-shadow':'none',scrim:`${NIGHT.bg}B3`,
 'blur-glass':'0px','blur-glass-compact':'0px',
 'radius-sm':'3px','radius-md':'3px','radius-lg':'3px','radius-xl':'4px','radius-sheet':'4px','radius-shell':'0px','radius-pill':'3px',
 'font-ui':FONT_TEXT,'font-display':FONT_TITLE,'font-mono':FONT_TEXT,'tracking-title':'0','leading-title':'1.02',
 'text-xs':'13px','text-sm':'14.5px','text-base':'16px','text-md':'17px','text-lg':'20px','text-xl':'24px','text-2xl':'30px','text-3xl':'44px','text-4xl':'54px',
}).map(([k,v])=>`--pos-${k}:${v};`).join('');

// The screens and dialogs not migrated to v2 yet (settings, sources, account, offers, « Ajouter un prospect », demo banner):
// they keep their own layout and stay light in both themes, but take the same ink, typefaces and corners. Values only.
const OLD=':is(.pos-ui.pos-app :is(.pos-legacy,.demo-mode-banner,.demo-mission),html:has(.pos-ui.pos-app) .modal-backdrop)';
const oldScreens=[
 `${OLD}{--ink:${PAPER.ink};--green:${PAPER.ink};--muted:${PAPER.soft};--line:${PAPER.line};--paper:${PAPER.bg};--font-manrope:${FONT_TITLE};--font-dm-sans:${FONT_TEXT};font-family:${FONT_TEXT};font-synthesis-weight:none}`,
 `${OLD}:is(.demo-mode-banner,.demo-mission){background:${PAPER.card};border:1px solid ${PAPER.line};color:${PAPER.ink}}`,
 `${OLD}:is(.demo-mode-banner,.demo-mission),${OLD} :is(.card,.primary,button,input,select,textarea){border-radius:3px;box-shadow:none}`,
 `${OLD} .primary{background:${PAPER.ink};border-color:${PAPER.ink};color:${PAPER.card}}`,
 `${OLD} .primary:hover:not(:disabled){background:${PAPER.hover}}`,
 `${OLD} :is(h1,h2){font-family:${FONT_TITLE};font-weight:400;letter-spacing:0;color:${PAPER.ink}}`,
 `${OLD} :is(h3,strong,b,.price,[class*="price"]){letter-spacing:0}`,
 `${OLD} :is(input,select,textarea,button):focus-visible{outline:2px solid ${HOT.focus};outline-offset:2px;box-shadow:none}`,
 `${OLD} :is(.process-strip li,.process-index){border-radius:3px;background:${PAPER.inset};border-color:${PAPER.line};color:${PAPER.ink}}`,
 `html:has(.pos-ui.pos-app) .modal-backdrop{background:${NIGHT.bg}B3;backdrop-filter:none}`,
 // On a phone the demo must open on the companies: the banner says it is a demo, the steps and the second button wait below.
 `@media (max-width:640px){.pos-ui.pos-app .demo-mission :is(.process-strip,.demo-mission-objective){display:none}}`,
].join('\n');

const APP='.pos-ui.pos-app',NAV=':is(.pos-topbar,.pos-sidenav,.pos-bottomnav)',MENU=':is(.pos-popover,.pos-bell__panel)';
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
  dialogCss(),
 ].join('\n');
}
