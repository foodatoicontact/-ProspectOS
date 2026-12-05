// Owner rule (5 Dec. 2026), everywhere — lists, records, monitoring, public pages: a company registered as OPPOSED to
// commercial prospecting is never proposed as a prospect. It may only enter the aggregate figures of the public pages.
// One rule, read from the register's own fields (API Recherche d'entreprises), used by every path that turns register
// data into a candidate; the SQL lists apply the same rule on public.company_cache (opposition, individual, active).
//  - PROSPECTABLE: publicly diffusible ('O'), not opposed, active, a legal entity (never a sole trader);
//  - OPPOSED: the register says « opposition à la prospection » (or partial diffusion 'P', as src/collect/enrich.ts);
//  - EXCLUDED: not active, not diffusible, or a sole trader (the switch below stays off until the owner's lawyer agrees);
//  - UNKNOWN: the register did not answer or does not know the SIREN yet — never proposed, tried again later.
// No opposed company is ever named in a count: the lists say how many were left out, nothing else.
export type ConsentVerdict='PROSPECTABLE'|'OPPOSED'|'EXCLUDED'|'UNKNOWN';
export type RegistryConsentFields={siren?:string|null;statut_diffusion?:string|null;opposition_diffusion_commerciale?:boolean|null;
 etat_administratif?:string|null;nature_juridique?:string|null;complements?:{est_entrepreneur_individuel?:boolean|null}|null};

// Owner decision (5 Dec. 2026, PR C point 4): sole traders stay excluded. This single switch would later let a sole
// trader appear with its name, commune and activity only (no address, no contact) — OFF until the owner's lawyer agrees.
export const SOLE_TRADERS_SHOWN=false as const;

export const isSoleTrader=(c:RegistryConsentFields)=>c.complements?.est_entrepreneur_individuel===true||String(c.nature_juridique??'').startsWith('1');
export const isOpposed=(c:RegistryConsentFields)=>c.opposition_diffusion_commerciale===true||c.statut_diffusion==='P';

export function consentOf(c:RegistryConsentFields|null|undefined):ConsentVerdict{
 if(!c||typeof c!=='object')return 'UNKNOWN';
 if(isOpposed(c))return 'OPPOSED';
 // The register always answers this field: without it, nothing says the company accepts prospecting.
 if(typeof c.opposition_diffusion_commerciale!=='boolean')return 'UNKNOWN';
 if(c.statut_diffusion!=='O'||c.etat_administratif!=='A')return 'EXCLUDED';
 if(isSoleTrader(c)&&!SOLE_TRADERS_SHOWN)return 'EXCLUDED';
 return 'PROSPECTABLE';
}
export const isProspectable=(c:RegistryConsentFields|null|undefined)=>consentOf(c)==='PROSPECTABLE';

// The same verdict from a row of public.company_cache (migration 045). A missing row is UNKNOWN.
export type CachedCompany={active:boolean;individual:boolean;opposition:boolean}|null|undefined;
export function consentOfCached(c:CachedCompany):ConsentVerdict{
 if(!c)return 'UNKNOWN';
 if(c.opposition)return 'OPPOSED';
 if(!c.active||c.individual&&!SOLE_TRADERS_SHOWN)return 'EXCLUDED';
 return 'PROSPECTABLE';
}

// « N entreprises de votre zone ont refusé la prospection et ne sont pas affichées » — the discreet line under a list.
export function opposedHiddenLine(n:number,locale:'fr'|'en'):string|null{
 if(!Number.isInteger(n)||n<1)return null;
 if(locale==='en')return n===1?'1 company in your area has refused prospecting and is not shown.':`${n} companies in your area have refused prospecting and are not shown.`;
 return n===1?'1 entreprise de votre zone a refusé la prospection et n’est pas affichée.':`${n} entreprises de votre zone ont refusé la prospection et ne sont pas affichées.`;
}
