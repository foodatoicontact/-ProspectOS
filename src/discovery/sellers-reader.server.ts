// Server only — imported by the API route (app/api/v1/[...path]/route.ts): the reader of « Entreprises ayant cédé un fonds »
// (migration 058, public.sale_sellers) with the privileged client. Kept out of src/discovery/providers/bodacc-sales.ts,
// which the browser's bundle also contains: the privileged client never reaches a browser.
// Owner rule (5 Dec. 2026): with the rows, how many sellers of the zone were left out because they refused prospecting
// (migration 063, public.sale_sellers_opposed) — a count only; without it the list is shown as before.
// It also registers the cache side of the buyers' consent lookup (migration 063, public.prospecting_consent).
import {createAdminClient} from '../server/admin-client.ts';
import {registerSellersReader} from './providers/bodacc-sales.ts';
import {registerCachedConsentReader} from './registry/consent-lookup.ts';
registerSellersReader(async args=>{
 const admin=createAdminClient();
 const {data,error}=await admin.rpc('sale_sellers',args);
 if(error)throw Error('SELLERS_UNAVAILABLE');
 const {data:hidden,error:countError}=await admin.rpc('sale_sellers_opposed',{p_departments:args.p_departments,p_since:args.p_since,p_naf_prefixes:args.p_naf_prefixes});
 return countError||typeof hidden!=='number'?data:{rows:data,opposed_hidden:hidden};
});
registerCachedConsentReader(async sirens=>{
 const {data,error}=await createAdminClient().rpc('prospecting_consent',{p_sirens:sirens});
 if(error||!data||typeof data!=='object')return {};
 return data as Record<string,never>;
});
