// « Votre cible » (owner decision, 7 Dec. 2026): the old manual offer and criteria form is NOT RENDERED on that view — not
// hidden by CSS: no flash while loading, nothing for a screen reader. It is built by the shared workspace of app/page.tsx,
// in the frozen part (`{view==='icp'&&<div className="icp-grid">…`); on « Votre cible » the v2 shell renders the workspace
// without it — the element is removed from the tree before React renders anything. Everything else of the workspace
// (paywall banner, notice, demo help, first steps) is kept, in the same order. tests/cible-screen.test.ts renders it.
import {Children,isValidElement,type ReactElement,type ReactNode} from 'react';

export const LEGACY_FORM_CLASS='icp-grid';
export function withoutLegacyForm(workspace:ReactElement):ReactNode[]{
 const kids=Children.toArray((workspace.props as {children?:ReactNode}).children);
 return kids.filter(k=>!(isValidElement(k)&&k.type==='div'&&(k.props as {className?:unknown}).className===LEGACY_FORM_CLASS));
}
