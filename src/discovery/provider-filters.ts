import {getSaleSearch,saleSearchFilters,type SaleParty,type SalePeriod} from './sale-search.ts';
// Filters that only one provider reads. The headcount range is a structured filter of the register; it is never
// sent with another provider (it never becomes Brave search words, a criterion, a weight or evidence).
// The BODACC sales source sends its own options (buyers or sellers, sellers' NAF codes, period: src/discovery/sale-search.ts),
// chosen on the v2 search screen.
export function providerSpecificFilters(id:string|undefined,employeeRange:{min:number;max:number}|null|undefined):{employee_range?:{min:number;max:number};
 sale_party?:SaleParty;period_days?:SalePeriod;naf_prefixes?:string[]}{
 if(id==='bodacc_sales')return saleSearchFilters(getSaleSearch());
 return id==='registry'&&employeeRange?{employee_range:{min:employeeRange.min,max:employeeRange.max}}:{};
}
