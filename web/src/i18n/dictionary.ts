import type { Language } from '@/domain/language';
import type { MatchReason, SearchMode } from '@/domain/search';

import { en } from './en';
import { es } from './es';

export interface ExampleGroup {
  readonly title: string;
  readonly hint: string;
  readonly mode: SearchMode;
  readonly queries: readonly string[];
}

/** Every text of the interface. Both languages have to fill in all of it. */
export interface Dictionary {
  readonly metadata: { readonly title: string; readonly description: string };
  readonly skipToContent: string;
  readonly home: string;
  readonly preview: (version: string) => string;
  readonly languageMenu: string;
  readonly languageNames: Readonly<Record<Language, string>>;
  readonly theme: {
    readonly label: string;
    readonly light: string;
    readonly dark: string;
    readonly system: string;
  };
  readonly hero: { readonly title: string; readonly subtitle: string };
  readonly search: {
    readonly label: string;
    readonly placeholder: string;
    readonly submit: string;
    readonly clear: string;
    readonly shortcut: string;
    readonly searching: string;
    readonly modeLabel: string;
    readonly modes: Readonly<Record<SearchMode, string>>;
    readonly modeHints: Readonly<Record<SearchMode, string>>;
  };
  readonly examples: {
    readonly label: string;
    readonly groups: readonly ExampleGroup[];
  };
  readonly results: {
    readonly title: string;
    readonly count: (count: number) => string;
    readonly reasons: Readonly<Record<MatchReason, string>>;
    readonly wordsOnlyTitle: string;
    readonly wordsOnlyText: string;
    readonly match: string;
    readonly copy: string;
    readonly copied: string;
    readonly copyFailed: string;
    readonly openJw: string;
    readonly openWol: string;
    readonly newTab: string;
    readonly emptyTitle: string;
    readonly emptyText: string;
    readonly tryBoth: string;
    readonly tryOtherLanguage: string;
  };
  readonly compare: {
    readonly all: string;
    readonly show: string;
    readonly hide: string;
    readonly loading: string;
    readonly missingVerse: string;
    readonly failed: string;
  };
  readonly errors: {
    readonly invalidQuery: string;
    readonly network: string;
    readonly unavailable: string;
    readonly rateLimit: string;
    readonly rateLimitSeconds: (seconds: number) => string;
    readonly retry: string;
  };
  readonly footer: string;
}

const dictionaries: Readonly<Record<Language, Dictionary>> = { en, es };

export function dictionaryFor(language: Language): Dictionary {
  return dictionaries[language];
}
