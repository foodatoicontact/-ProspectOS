// Owner decisions (19 and 28 Dec. 2026): how many visitors of a department page then start a trial. The department travels in the
// address only, nothing is kept in the browser: /?departement=66 (the button of the page) becomes ?source=dep-66 in the link of the
// confirmation e-mail, and that link alone counts a trial — a client who follows the button is never counted as a new one.
// Pure: no network, no list, so the sign-up page stays light. The server checks the department again (src/server/public-events.ts).
export const MAP_DEPARTMENT_PARAM='departement';
export const SOURCE_PARAM='source';
const CODE=/^(?:\d{2}|2[AB])$/;
const once=(search:string,name:string)=>{const v=new URLSearchParams(search).getAll(name);return v.length===1?v[0]!:null};
// The department of ?source=dep-NN, null for anything else.
export function sourceFrom(search:string):string|null{
 const v=once(search,SOURCE_PARAM);return v?.startsWith('dep-')&&CODE.test(v.slice(4))?v.slice(4):null;
}
// « ?source=dep-66 » for the confirmation link, '' when the visitor does not come from a department page. A link that expired
// brings the visitor back with its source: the next one keeps it.
export function sourceQuery(search:string):string{
 const v=once(search,MAP_DEPARTMENT_PARAM),code=v&&CODE.test(v)?v:sourceFrom(search);return code?`?${SOURCE_PARAM}=dep-${code}`:'';
}
export function withoutSource(href:string):string{const u=new URL(href);u.searchParams.delete(SOURCE_PARAM);return u.toString()}
