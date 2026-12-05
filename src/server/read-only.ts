// Fin d'essai en lecture seule (owner decision, 5 Dec. 2026; migration 062). Once an account's access has ended (trial over,
// subscription ended), it keeps READING its data but changes none of it. The database refuses the direct writes of the
// business tables (062); this is the same rule on the API, which also covers the writes made through security-definer
// functions (a signal reviewed, a search result accepted, a decision recorded…) and answers a clear « accès expiré » (402)
// instead of a database error.
// Gated: any method but GET/HEAD on a business resource. Never gated: reading; the account itself (privacy, export,
// deletion, team), billing (choosing an offer), notifications and app settings, measurement, demo links, the veille
// dédiée (its own contract), partner and administrator spaces.
// The router adds the resources of modules only it may name (the event-first search: guard 14 of its own test file).
export const BUSINESS_RESOURCES:ReadonlySet<string>=new Set([
 'projects','icps','prospects','evidence','channels','outreach','analyze-company',
 'discovery-runs','discovery-results','candidates','signals',
 'next-best-actions','public-content','outreach-style','icp-imports',
]);
const NONE:ReadonlySet<string>=new Set();
export function writesBusinessData(method:string,path:readonly string[],more:ReadonlySet<string>=NONE):boolean{
 const resource=path[0]??'';
 return !['GET','HEAD','OPTIONS'].includes(method.toUpperCase())&&(BUSINESS_RESOURCES.has(resource)||more.has(resource));
}
