// Product measurement in production (owner decision, 5 Dec. 2026), independent of the UX A/B experiment: four anonymous
// usage events — a prospect record opened, the veille opened, a click on « Préparer le message », an official BODACC
// notice opened. Anonymous: the event carries its kind and the account (organization) it happened in, nothing else — no
// user, no prospect, no company, no URL, no text. The server (src/server/product-events.ts) decides the organization from
// a project the user can read; the browser only names the kind and the project.
export const PRODUCT_KINDS=['prospect_opened','watch_opened','message_prepare_clicked','bodacc_link_opened',
 // PR B1 (owner decision, 5 Dec. 2026): « Joindre le décideur » — the register's contact sheet shown, a LinkedIn search
 // opened, a letter copied or printed. Still a kind and an account, nothing else (no person, no company, no text).
 'contact_sheet_viewed','linkedin_search_opened','letter_copied','letter_printed',
 // PR B2 (owner decision, 5 Dec. 2026): « téléphone affiché », success (by source) or failure — never the number. Recorded
 // by the server (src/contact/phone-api.ts), which knows the outcome.
 'phone_found_site','phone_found_google','phone_not_found',
 // Étape 1 (owner decision, 6 Dec. 2026): the prospects list shown with at least one record — once per project and page
 // session; the cockpit's 48-hour indicator (migration 071) reads the account's first one.
 'list_viewed',
 // « Votre cible » (owner decision, 7 Dec. 2026): the confirmation screen shown with figures (the browser, once per screen),
 // the profile saved (the server, which knows the outcome). Many proposed and few confirmed must show on the cockpit.
 'cible_proposee','cible_confirmee'] as const;
export type ProductKind=typeof PRODUCT_KINDS[number];
// The attribute that marks a button whose click is measured (value: its kind), read by src/ui/v2/shell/ProductTracker.tsx.
export const PRODUCT_EVENT_ATTRIBUTE='data-product-event';
// The kinds counted from a click on an element marked with PRODUCT_EVENT_ATTRIBUTE (each click counts).
export const CLICK_KINDS=['message_prepare_clicked','contact_sheet_viewed','linkedin_search_opened','letter_copied','letter_printed'] as const satisfies readonly ProductKind[];
export const isClickKind=(k:unknown):k is typeof CLICK_KINDS[number]=>typeof k==='string'&&(CLICK_KINDS as readonly string[]).includes(k);
export const isProductKind=(k:unknown):k is ProductKind=>typeof k==='string'&&(PRODUCT_KINDS as readonly string[]).includes(k);

// An official BODACC notice: https on bodacc.fr or www.bodacc.fr, nothing else (no look-alike host, no other scheme).
export function isBodaccHref(href:string|null|undefined):boolean{
 if(!href)return false;
 let u:URL;try{u=new URL(href)}catch{return false}
 return u.protocol==='https:'&&(u.hostname==='bodacc.fr'||u.hostname==='www.bodacc.fr');
}

// One tracker per page session. A record counts once per prospect and the veille once per visit of its screen, so a
// re-render never inflates the figures; a click (« Préparer le message », a BODACC link) counts each time it happens.
// The prospect id only dedupes in the browser: it is never sent.
export type ProductSend=(kind:ProductKind,projectId:string)=>void;
export function createProductTracker(send:ProductSend){
 const seen=new Set<string>();let inWatch=false;
 return {
  recordOpened(projectId:string,prospectId:string){const key=`${projectId}:${prospectId}`;if(!projectId||!prospectId||seen.has(key))return false;seen.add(key);send('prospect_opened',projectId);return true},
  view(projectId:string,view:string){const now=view==='dedicated';const entered=now&&!inWatch;inWatch=now;if(entered&&projectId)send('watch_opened',projectId);return entered},
  prepareClicked(projectId:string){if(!projectId)return false;send('message_prepare_clicked',projectId);return true},
  clicked(projectId:string,kind:unknown){if(!projectId||!isClickKind(kind))return false;send(kind,projectId);return true},
  listShown(projectId:string,view:string,size:number){const key=`list:${projectId}`;if(!projectId||view!=='prospects'||!(size>0)||seen.has(key))return false;seen.add(key);send('list_viewed',projectId);return true},
  linkClicked(projectId:string,href:string|null|undefined){if(!projectId||!isBodaccHref(href))return false;send('bodacc_link_opened',projectId);return true},
 };
}
export type ProductTracker=ReturnType<typeof createProductTracker>;
