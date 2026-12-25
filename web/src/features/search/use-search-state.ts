'use client';

import { useMemo, useSyncExternalStore } from 'react';

import type { SearchState } from '@/domain/search';
import { readSearch, writeSearch } from '@/domain/search-address';

const changed = 'corpuslens:search';

function subscribe(notify: () => void) {
  const events = ['hashchange', 'popstate', changed];
  for (const event of events) window.addEventListener(event, notify);
  return () => {
    for (const event of events) window.removeEventListener(event, notify);
  };
}

const fragment = () => window.location.hash;
const fragmentAtBuild = () => '';

function setSearch(next: SearchState, history: 'push' | 'replace' = 'push') {
  const address = window.location.pathname + writeSearch(next);
  if (history === 'push') window.history.pushState(null, '', address);
  else window.history.replaceState(null, '', address);
  window.dispatchEvent(new Event(changed));
}

/** The search in the address bar, so that Back, a reload and a shared link all work. */
export function useSearchState(): [SearchState, typeof setSearch] {
  const text = useSyncExternalStore(subscribe, fragment, fragmentAtBuild);
  return [useMemo(() => readSearch(text), [text]), setSearch];
}
