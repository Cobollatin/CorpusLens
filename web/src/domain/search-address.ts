import { normalizeQuery } from './query';
import { emptySearch, searchModes, type SearchMode, type SearchState } from './search';

// A search lives in the fragment, as in /en#q=John+3:16. A browser never sends the fragment, so a
// shared link works and no server log holds what somebody looked for.

function isMode(value: string | null): value is SearchMode {
  return searchModes.some((mode) => mode === value);
}

export function readSearch(fragment: string): SearchState {
  const values = new URLSearchParams(fragment.replace(/^#/, ''));
  const mode = values.get('mode');
  return {
    query: normalizeQuery(values.get('q') ?? ''),
    mode: isMode(mode) ? mode : emptySearch.mode,
    sideBySide: values.get('view') === 'both',
  };
}

/** Leaves out what is at its default, so the usual address stays short. */
export function writeSearch({ query, mode, sideBySide }: SearchState): string {
  const values = new URLSearchParams();
  const normalized = normalizeQuery(query);
  if (normalized) values.set('q', normalized);
  if (mode !== emptySearch.mode) values.set('mode', mode);
  if (sideBySide) values.set('view', 'both');
  const text = values.toString().replaceAll('%3A', ':');
  return text ? `#${text}` : '';
}
