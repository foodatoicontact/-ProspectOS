import type {Locale} from './locale.ts';
import {fr} from './fr.ts';
import {en} from './en.ts';
import type {TKey} from './useLocale.ts';
// A plain dictionary lookup that SERVER code may call (route handlers, the public demo link /d/<token>, the morning
// recap). useLocale.ts is a 'use client' module: in a Next.js server bundle every export of it becomes a client
// reference, and calling its translate() throws « Attempted to call translate() from the server » (prod incident of
// 14 Dec. 2026, /d/<token> blank for every visitor). Same dictionaries, same result as useLocale's translate.
const DICTS:Record<Locale,Record<TKey,string>>={fr,en};
export function translateServer(locale:Locale,key:TKey):string{return DICTS[locale][key]}
