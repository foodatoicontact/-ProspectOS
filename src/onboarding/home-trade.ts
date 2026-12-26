// Owner decision (23 Dec. 2026): the trade a visitor CHOOSES on the home page follows into the trial, already filled in and
// editable. It travels in the address only (?metier=<key>, confirmation e-mail included): nothing is kept in the browser.
// Only a key of our own list counts; anything else in the address is ignored and removed. Pure: no network, no table import
// (the callers give the list they already have), so the sign-up page stays light.
export const HOME_TRADE_PARAM='metier';
const SHAPE=/^[a-z0-9-]{1,40}$/;
// The trade named by the address, only when it is in `known`.
export function homeTradeFrom(search:string,known:readonly string[]):string|null{
 const v=new URLSearchParams(search).getAll(HOME_TRADE_PARAM);
 return v.length===1&&SHAPE.test(v[0]!)&&known.includes(v[0]!)?v[0]!:null;
}
// The same address with this trade, or without any (null). Every other part of the address is left as it is.
export function withHomeTrade(href:string,key:string|null):string{
 const u=new URL(href);u.searchParams.delete(HOME_TRADE_PARAM);
 if(key&&SHAPE.test(key))u.searchParams.set(HOME_TRADE_PARAM,key);
 return u.toString();
}
// « ?metier=… » for the confirmation link: the home page has already removed what is not in the list (HomeV2.tsx) and the
// target screen checks it again; this only refuses what does not even look like a key. '' when there is none.
export function homeTradeQuery(search:string):string{
 const v=new URLSearchParams(search).getAll(HOME_TRADE_PARAM);
 return v.length===1&&SHAPE.test(v[0]!)?`?${HOME_TRADE_PARAM}=${v[0]}`:'';
}
