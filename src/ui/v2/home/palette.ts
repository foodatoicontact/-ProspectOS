// The homepage's own values for the shared tokens (owner decision, 21 Dec. 2026: paper grey and ink, night for the first
// screen, neon pink kept for the map and for what has just changed). The shared envelope, the header, the footer
// and the sign-up card read the same --pos-* names, so they follow without a rule of their own. Contrasts are computed in
// tests/web-v2-home.test.ts.
export const PAPER={bg:'#E8EBE9',card:'#FFFFFF',inset:'#EDF0EE',ink:'#0B1517',soft:'#4F5C5B',line:'#BFC9C6',hover:'#33413F'} as const;
export const NIGHT={bg:'#0B1517',card:'#16262A',inset:'#1D3035',ink:'#FFFFFF',soft:'#A3B3B3',line:'#2B3C40',hover:'#D3DBD8'} as const;
export const HOT={fill:'#FF2F7D',hover:'#FF5795',on:'#0B1517',focus:'#3F8CFF'} as const;
// No notice → the busiest communes.
export const MAP_RAMP=['#15252A','#2B2430','#6D1C45','#FF2F7D','#FFC4AE'] as const;

const FONT_TEXT="var(--font-home-text,'Special Gothic'), system-ui, sans-serif";
const FONT_TITLE="var(--font-home-title,'Special Gothic Condensed One'), 'Arial Narrow', sans-serif";
type Ground={bg:string;card:string;inset:string;ink:string;soft:string;line:string;hover:string};
const vars=(c:Ground,scheme:'light'|'dark')=>`--pos-bg:${c.bg};--pos-surface-card:${c.card};--pos-surface-inset:${c.inset};--pos-surface-muted:${c.inset};--pos-glass:${c.bg};--pos-glass-solid:${c.bg};--pos-glass-border:${c.line};`+
 `--pos-border:${c.line};--pos-border-strong:${c.soft};--pos-hairline:${c.line};--pos-text-1:${c.ink};--pos-text-2:${c.soft};--pos-text-3:${c.soft};--pos-accent:${c.ink};--pos-accent-hover:${c.hover};--pos-on-accent:${c.bg};`+
 `--pos-accent-soft:${c.inset};--pos-mark-bg:${c.ink};--pos-mark-fg:${c.bg};color-scheme:${scheme}`;
export const homePaletteCss=()=>`.pos-ui.pos-home{${vars(PAPER,'light')};--pos-hot:${HOT.fill};--pos-hot-hover:${HOT.hover};--pos-on-hot:${HOT.on};--pos-focus:${HOT.focus};`+
 `--pos-status-verify-bg:${PAPER.inset};--pos-status-verify-fg:${PAPER.ink};--pos-halo:none;--pos-mark-shadow:none;--pos-shadow-card:none;--pos-shadow-float:none;--pos-shadow-accent:none;`+
 `--pos-radius-sm:3px;--pos-radius-md:3px;--pos-radius-lg:3px;--pos-radius-xl:4px;--pos-radius-sheet:4px;--pos-font-ui:${FONT_TEXT};--pos-font-display:${FONT_TITLE};`+
 `--pos-text-xs:14px;--pos-text-sm:15px;--pos-text-base:16px;--pos-text-md:17px;--pos-text-lg:19px}`+
 `.pos-ui.pos-home :is(.pos-home__night,.pos-public__top,.pos-public__footer){${vars(NIGHT,'dark')}}`+
 `.pos-ui.pos-home .pos-home__light{${vars(PAPER,'light')}}`+
 // Behind the page (status bar of a phone, overscroll): the night of the header, never a light strip above it.
 `html:has(.pos-ui.pos-home.pos-public),html:has(.pos-ui.pos-home.pos-public) body{background:${NIGHT.bg}}`;
