// The windows of the application (« Nouveau projet », « Compte », the offers, the key, the deletion), in the ONE style of
// ProspectOS (owner request, 27 Dec. 2026; this window: « d'accord, à part »). Their markup is the legacy one, shared with the
// screens served without UI_V2_ENABLED: only their look changes here, and only under the v2 application. Ink and lines, no
// card in a card, no pill, no green. Colours and typefaces come from src/ui/v2/home/palette.ts.
import {HOT,PAPER,STATE,FONT_TEXT,FONT_TITLE} from '../home/palette.ts';

const W='html:has(.pos-ui.pos-app) .modal-backdrop';
const line=`1px solid ${PAPER.line}`,rule=`2px solid ${PAPER.ink}`;
export function dialogCss():string{
 return [
  // They stay light in both themes: so do the boxes, the lists and the calendars the browser draws in them.
  `${W} .modal{color:${PAPER.ink};background:${PAPER.card};color-scheme:light;accent-color:${PAPER.ink}}`,
  `${W} .modal :is(p,label,dd,li){font-family:${FONT_TEXT}}`,
  `${W} .modal :is(.muted,.pricing-subtitle,.pricing-note,.plan-extra,.plan-price span,.quick-intro,.quick-ai-summary,.subscription-date){color:${PAPER.soft}}`,
  `${W} .modal h2{font-size:34px;line-height:1.05;padding-right:44px;text-wrap:balance}`,
  `${W} .quickstart h2{padding-right:0}`,
  `${W} .modal h3{font-family:${FONT_TITLE};font-weight:400;font-size:24px;line-height:1.1;color:${PAPER.ink}}`,
  `${W} .modal :is(input,textarea,select){font-weight:400;border:1px solid ${PAPER.soft};background:${PAPER.card};color:${PAPER.ink}}`,
  `${W} .modal :is(input,textarea)::placeholder{color:${PAPER.soft};opacity:1}`,
  `${W} .modal .close{display:inline-flex;align-items:center;justify-content:center;width:44px;height:44px;background:none;color:${PAPER.ink}}`,
  `${W} .modal :is(button,.button,select,label.checkbox,input:not([type="checkbox"],[type="radio"])){min-height:44px}`,
  `${W} .modal label.checkbox{align-items:center}`,
  `${W} .modal :is(label.checkbox,.note){font-size:15px}`,
  // No text under 14 px: the legacy windows went down to 11.
  `${W} .modal :is(small,.muted,.pricing-note,.quick-weight,.subscription-unavailable,.legal-nav a,.muted a,.muted b,.subscription-unavailable a,button:not(.close)){font-size:14.5px}`,
  `${W} .modal a:focus-visible{outline:2px solid ${HOT.focus};outline-offset:2px}`,
  `${W} .modal .reached{color:${STATE.light.excluded}}`,
  `${W} .modal :is(button,.button):not(.primary,.text-button,.close){border:1px solid ${PAPER.soft}}`,
  // A second action is a line of text, underlined, 44 px to the finger.
  `${W} .modal .text-button{display:inline-flex;align-items:center;min-height:44px;color:${PAPER.ink};font-size:15px;font-weight:600;text-decoration:underline;text-decoration-thickness:1.5px;text-underline-offset:4px}`,
  `${W} .modal .text-button:hover{text-decoration-thickness:3px}`,
  `${W} .modal :is(.legal-nav a,.account-field a:not(.button)){color:${PAPER.ink};text-decoration:underline;text-underline-offset:4px}`,
  `${W} .modal .legal-nav a{display:inline-flex;align-items:center;min-height:44px}`,
  `${W} .modal .note{border:0;border-left:3px solid ${PAPER.ink};border-radius:0;background:none;color:${PAPER.ink}}`,
  // « Nouveau projet »: where one is, in words and a line. The steps are not buttons.
  `${W} .modal .eyebrow{display:block;line-height:44px;margin:0 44px 6px 0;color:${PAPER.soft};font-size:14.5px;font-weight:400;letter-spacing:0;text-transform:lowercase}`,
  `${W} .modal .eyebrow::first-letter{text-transform:uppercase}`,
  `${W} .quick-progress{display:grid;grid-template-columns:repeat(3,minmax(max-content,1fr));gap:8px;margin-bottom:26px}`,
  `${W} .quick-progress li{display:block;padding:8px 0 0;border:0;border-top:${line};border-radius:0;background:none;color:${PAPER.soft};font-size:14.5px;font-weight:400}`,
  `${W} .quick-progress li span{display:inline;width:auto;height:auto;margin-right:6px;border:0;border-radius:0;background:none;color:inherit;font-size:inherit}`,
  `${W} .quick-progress li:is(.done,.active){border-top:${rule};background:none;color:${PAPER.ink}}`,
  `${W} .quick-progress li.active{font-weight:650}`,
  `${W} .quickstart :is(label,.quick-hint,.quick-intro,.quick-suggestion,.quick-ai){font-size:15px!important}`,
  `${W} .quick-suggestion{border:0;border-top:${line};border-bottom:${line};border-radius:0;background:none;padding:12px 0}`,
  `${W} .quick-summary{gap:0;border-top:${rule}}`,
  `${W} .quick-summary>div{border:0;border-bottom:${line};border-radius:0;background:none;padding:14px 0}`,
  `${W} .quick-summary dt{color:${PAPER.soft};font-size:14.5px;font-weight:400;letter-spacing:0;text-transform:none}`,
  `${W} .quick-summary dd{font-size:16px}`,
  `${W} .quick-ai-summary{border-top:${line}}`,
  `${W} :is(.quick-weight,.quick-missing){color:${PAPER.ink}}`,
  // The offers and the access: lines instead of cards.
  `${W} .modal .plan-card{border:0;border-top:${rule};border-radius:0;background:none;box-shadow:none;padding:18px 0}`,
  `${W} .modal .plan-price b{font-family:${FONT_TITLE};font-weight:400;font-size:34px;letter-spacing:0;color:${PAPER.ink}}`,
  `${W} .modal .plan-points{border-top:${line};color:${PAPER.ink};font-size:15px}`,
  `${W} .modal .plan-points li::before{color:${PAPER.ink}}`,
  `${W} .modal .plan-quotas{font-size:15px}`,
  `${W} .modal .plan-quotas li{padding-left:0;color:${PAPER.ink}}`,
  `${W} .modal .plan-quotas li::before{content:none}`,
  `${W} .modal .plan-badge{border:0;border-radius:0;background:none;padding:0;color:${PAPER.ink};font-size:14.5px;font-weight:650}`,
  `${W} .modal :is(.plan-identity,.subscription-card,.subscription-unavailable,.team-link,.upgrade){border:0;border-top:${line};border-bottom:${line};border-radius:0;background:none;padding:14px 0;color:${PAPER.ink}}`,
  `${W} .modal :is(.subscription-card,.subscription-unavailable){border-bottom:0}`,
  `${W} .modal .subscription-usage{border-top:${line}}`,
  `${W} .modal .status-pill{border:0;border-radius:0;background:none;padding:0;color:${PAPER.ink};font-size:14.5px}`,
  `${W} .modal .team-members li{border:0;border-bottom:${line};border-radius:0;background:none;padding:8px 0}`,
  // « Nom affiché » is a part of the account window: a title of its own size.
  `${W} .modal .pos-dname{padding:0;border-radius:0}`,
  `${W} .modal .pos-dname h2{padding:0;font-size:24px}`,
  `${W} .modal .plan-identity{border-bottom:0}`,
  `${W} .modal .plan-identity-name{font-family:${FONT_TITLE};font-weight:400;font-size:24px;line-height:1.1;color:${PAPER.ink}}`,
 ].join('\n');
}
