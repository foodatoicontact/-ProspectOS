// Which official source feeds each event of the trade table (owner decision, 7 Dec. 2026). An event whose source is not
// connected yet is never shown on « Votre cible » — no count, no line, no « … » — and is not counted in the totals: today the
// new establishments need SIRENE, not connected yet (public_events holds no ETABLISSEMENT row). The profile still keeps the
// events in the order of the trade table, so the event appears by itself the day its source is connected (add it here).
export type EventKey='TRANSFERT'|'ETABLISSEMENT'|'REPRISE'|'CREATION'|'FUSION'|'CEDANT';
export const EVENT_SOURCE:Record<EventKey,'BODACC'|'SIRENE'>={
 TRANSFERT:'BODACC',REPRISE:'BODACC',CEDANT:'BODACC',FUSION:'BODACC',CREATION:'BODACC',ETABLISSEMENT:'SIRENE',
};
export const ACTIVE_SOURCES:ReadonlySet<string>=new Set(['BODACC']);
// Owner decision (22 Dec. 2026): a merger is never shown to the user — not on « Votre cible », not on a record, a card,
// the recap or a demo. The BODACC merger notices are still collected: the group rule and the exclusion of absorbed
// companies need them. A saved profile that still lists FUSION is filtered at read.
export const HIDDEN_EVENTS:ReadonlySet<string>=new Set(['FUSION']);
export function eventShown(key:string):boolean{return eventHasSource(key)&&!HIDDEN_EVENTS.has(key)}
export function eventHasSource(key:string):boolean{
 const s=(EVENT_SOURCE as Record<string,string|undefined>)[key];
 return !!s&&ACTIVE_SOURCES.has(s);
}
