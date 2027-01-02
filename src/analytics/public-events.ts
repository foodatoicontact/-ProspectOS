// The counts of the department pages (owner request, 28 Dec. 2026: « Mesure anonyme : combien de visiteurs de ces pages cliquent
// sur ce bouton, puis commencent un essai »): the page opened, its button clicked, a trial started after it.
// A click made while a client is signed in on this browser is counted apart (same day). What is sent: which one, and the department (the
// trial is counted by the server). Nothing else — no identifier, no cookie, nothing written in the browser, no account, no address of a
// page visited before: two visits of one person cannot be linked. Read in the cockpit (src/cockpit/api.ts, cockpit/department-pages).
export const BROWSER_KINDS=['dep_page_viewed','dep_map_clicked','dep_map_clicked_client'] as const;
export const PUBLIC_KINDS=[...BROWSER_KINDS,'dep_trial_started'] as const;
export type PublicKind=typeof PUBLIC_KINDS[number];
export const PUBLIC_EVENTS_PATH='/api/public/mesure';
// Fire and forget: the page never waits for it, and a failure is never shown. `keepalive` lets it leave with the click that changes page.
export function countPublic(kind:typeof BROWSER_KINDS[number],department:string):void{
 try{void fetch(PUBLIC_EVENTS_PATH,{method:'POST',keepalive:true,credentials:'omit',headers:{'content-type':'application/json'},body:JSON.stringify({kind,department})}).catch(()=>{})}catch{/* nothing to say */}
}
