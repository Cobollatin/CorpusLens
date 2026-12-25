import type { Language } from './language';

export const searchModes = ['both', 'meaning', 'words'] as const;
export type SearchMode = (typeof searchModes)[number];

export const searchLimit = 10;

export interface Verse {
  /** Book, chapter and verse as BBCCCVVV. It is the same in both languages. */
  readonly id: string;
  readonly number: number;
  readonly text: string;
  readonly isMatch: boolean;
  readonly jwLink: string | null;
  readonly wolLink: string | null;
}

/** Why a passage is in the list. */
export type MatchReason = 'reference' | 'meaning' | 'words';

export interface Passage {
  readonly reference: string;
  readonly section: string | null;
  readonly reasons: readonly MatchReason[];
  readonly verses: readonly Verse[];
}

export interface SearchOutcome {
  readonly passages: readonly Passage[];
  /** The API could not compare meanings and answered with keyword matches. */
  readonly wordsOnly: boolean;
}

/** A search as the address holds it. */
export interface SearchState {
  readonly query: string;
  readonly mode: SearchMode;
  /** Shows every passage in both languages. */
  readonly sideBySide: boolean;
}

export const emptySearch: SearchState = {
  query: '',
  mode: 'both',
  sideBySide: false,
};

export interface SearchRequest {
  readonly language: Language;
  readonly query: string;
  readonly mode: SearchMode;
}

/** A chapter, which is the smallest piece of text that the API serves by address. */
export interface ChapterAddress {
  readonly language: Language;
  readonly book: number;
  readonly chapter: number;
}

export interface CorpusReader {
  search(request: SearchRequest, signal?: AbortSignal): Promise<SearchOutcome>;
  /** The text of each verse by its id. */
  chapter(address: ChapterAddress, signal?: AbortSignal): Promise<ReadonlyMap<string, string>>;
}

export type SearchFailure =
  | { readonly kind: 'rate-limit'; readonly retryAfterSeconds: number | null }
  | { readonly kind: 'network' }
  | { readonly kind: 'invalid-query' }
  | { readonly kind: 'not-found' }
  | { readonly kind: 'unavailable' };

export class SearchError extends Error {
  constructor(readonly failure: SearchFailure) {
    super(failure.kind);
    this.name = 'SearchError';
  }
}

export function chapterOf(verse: Verse, language: Language): ChapterAddress {
  return {
    language,
    book: Number(verse.id.slice(0, 2)),
    chapter: Number(verse.id.slice(2, 5)),
  };
}

/** The verse that a passage was found for, which is where its links lead. */
export function matchOf(passage: Passage): Verse {
  const verse = passage.verses.find(({ isMatch }) => isMatch) ?? passage.verses[0];
  if (!verse) throw new RangeError('A passage has at least one verse.');
  return verse;
}
