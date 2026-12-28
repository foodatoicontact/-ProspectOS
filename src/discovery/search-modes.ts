// The closed lists and limits of Search-Until-New (search-until-new.ts), apart: the screens read them without carrying the
// query planner to the browser.
export const SEARCH_MODES = ['all', 'new_first', 'search_new'] as const;
export type SearchMode = typeof SEARCH_MODES[number];
// Hard cap — never configurable above it in V1 (the existing per-run ceiling of the multi-query plan).
export const MAX_PROVIDER_CALLS = 3;
// A Brave request times out after 12 s (providers/brave.ts): a new pass starts only if it can end before
// the budget, which leaves the rest of the 60 s function (memory, save, novelty) untouched.
export const PASS_TIMEOUT_MS = 12_000;
export const TIME_BUDGET_MS = 40_000;

export type StopReason = 'TARGET_REACHED' | 'MAX_PROVIDER_CALLS' | 'NO_MORE_VARIANTS' | 'NO_NEW_RESULTS' | 'PROVIDER_ERROR' | 'TIME_BUDGET';
export const STOP_REASONS: readonly StopReason[] = ['TARGET_REACHED', 'MAX_PROVIDER_CALLS', 'NO_MORE_VARIANTS', 'NO_NEW_RESULTS', 'PROVIDER_ERROR', 'TIME_BUDGET'];
