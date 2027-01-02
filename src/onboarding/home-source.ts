// Owner decisions (19 and 28 Dec. 2026): how many visitors of a department page then start a trial. The department travels in the
// address only, nothing is kept in the browser: /?departement=66 (the button of the page) becomes ?source=dep-66 in the link of the
// confirmation e-mail. The trial is counted by the server, when it really opens (app/api/v1, account/activate-trial): an existing client,
// a link opened twice or a reload counts nothing. Pure: no network, no list, so the sign-up page stays light.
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
