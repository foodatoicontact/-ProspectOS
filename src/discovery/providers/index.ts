// The Discovery providers a run can be started with — chosen explicitly by the user, never substituted: an
// unavailable provider fails on its own (Brave without its key), it never falls back to another source.
import type {DiscoveryProvider} from '../types.ts';
import {BraveProvider} from './brave.ts';
import {FixtureProvider} from './fixture.ts';
import {RegistryProvider} from './registry.ts';
import {BodaccSalesProvider,BODACC_SALES_LABEL} from './bodacc-sales.ts';
import {getSaleSearch,saleSearchFilters,type SaleParty,type SalePeriod} from '../sale-search.ts';

export type DiscoveryProviderId='fixture'|'brave'|'registry'|'bodacc_sales';
type Env=Record<string,string|undefined>;
export const REGISTRY_LABEL='Registre des entreprises — données publiques';

// The TEST source (synthetic companies) is a development and demonstration tool: never offered nor accepted on a deployed
// build (audit B2, 11 nov. 2026) unless the operator switches it on explicitly (DISCOVERY_FIXTURE_ENABLED=true, e.g. on a
// Preview). The rule reads NODE_ENV, which every deployed build sets to "production" — not VERCEL_ENV, which this
// project's functions do not see at run time (docs/ZERO_FRICTION.md, P0 debt): a guard on it would never fire. Local
// development and the tests keep the source. The no-account demo mode runs it in the browser and is not concerned.
// Never against the production database, whatever the flag says (owner rule, 6 Dec. 2026: the TEST companies found in
// production came from this source): same reference as scripts/refuse-production.mjs.
const PRODUCTION_REF='vptqxhlxwiljfbkybqej';
export function fixtureProviderAvailable(env:Env):boolean{
 if([env.NEXT_PUBLIC_SUPABASE_URL,env.SUPABASE_URL].some(v=>typeof v==='string'&&v.toLowerCase().includes(PRODUCTION_REF)))return false;
 const flag=env.DISCOVERY_FIXTURE_ENABLED?.trim().toLowerCase();
 if(flag==='true'||flag==='1')return true;
 if(flag==='false'||flag==='0')return false;
 return env.NODE_ENV!=='production';
}
export const FIXTURE_PROVIDER_DISABLED='FIXTURE_PROVIDER_DISABLED';

export function createDiscoveryProvider(id:DiscoveryProviderId|undefined,env:Env):DiscoveryProvider{
 if(id==='brave')return new BraveProvider(env.BRAVE_SEARCH_API_KEY??'');
 if(id==='registry')return new RegistryProvider();
 if(id==='bodacc_sales')return new BodaccSalesProvider();
 if(!fixtureProviderAvailable(env))throw Error(FIXTURE_PROVIDER_DISABLED);
 return new FixtureProvider();
}

export function discoveryProviderConfig(env:Env){
 return {providers:[
  {id:'fixture' as const,available:fixtureProviderAvailable(env),mode:'test' as const,label:'TEST — entreprises synthétiques'},
  {id:'brave' as const,available:!!env.BRAVE_SEARCH_API_KEY,mode:'live' as const,label:'Brave Search API'},
  // Public data, no key: always available in live mode.
  {id:'registry' as const,available:true,mode:'live' as const,label:REGISTRY_LABEL},
  // Recent business purchases (BODACC « Ventes et cessions »): public data, no key, always available in live mode.
  {id:'bodacc_sales' as const,available:true,mode:'live' as const,label:BODACC_SALES_LABEL},
 ],website_policy:'Domaines autorisés par l’opérateur et robots.txt vérifié',max_results_transport:100};
}

// Only paid provider requests enter the cost ledger. The register is free (no ledger row: its run cost is 0), but
// its launch still consumes one Discovery quota in start_discovery (migration 019).
export function isMeteredSearchProvider(id:string|undefined):boolean{return id==='brave'}

// Filters that only one provider reads. The headcount range is a structured filter of the register; it is never
// sent with another provider (it never becomes Brave search words, a criterion, a weight or evidence).
// The BODACC sales source sends its own options (buyers or sellers, sellers' NAF codes, period: src/discovery/sale-search.ts),
// chosen on the v2 search screen.
export function providerSpecificFilters(id:string|undefined,employeeRange:{min:number;max:number}|null|undefined):{employee_range?:{min:number;max:number};
 sale_party?:SaleParty;period_days?:SalePeriod;naf_prefixes?:string[]}{
 if(id==='bodacc_sales')return saleSearchFilters(getSaleSearch());
 return id==='registry'&&employeeRange?{employee_range:{min:employeeRange.min,max:employeeRange.max}}:{};
}
