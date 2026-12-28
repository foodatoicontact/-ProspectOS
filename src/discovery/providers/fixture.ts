// What the pages need of the TEST source (fixture-source.ts): its label and its addresses. Apart, so that the homepage does not
// download the source itself nor the validation library.
export const FIXTURE_LABEL='TEST — données synthétiques, aucune recherche Internet';
// All fixture hosts live under this suffix. It is the single source of truth for "is this URL a
// deterministic ProspectOS fixture" — used both by the discovery guard (FIXTURE_WEBSITE_MISMATCH)
// and by the fetcher below. No per-URL hack lives in the analysis business logic.
export const FIXTURE_HOST_SUFFIX='.fixture.example';
export function isFixtureUrl(url:string):boolean{try{return new URL(url).hostname.toLowerCase().endsWith(FIXTURE_HOST_SUFFIX)}catch{return false}}
export type PageFetch=(url:string)=>Promise<{url:string;html:string}>;
// Routes a fixture URL to the deterministic fixture fetcher and everything else to the real,
// policy-checked fetcher — the only place that decides "is this a fixture", so CompanyAnalysisService
// itself never needs to know about fixtures at all.
export function createCompositePageFetcher(real:PageFetch):PageFetch{return async url=>isFixtureUrl(url)?(await import('./fixture-source.ts')).createFixturePageFetcher()(url):real(url)}
