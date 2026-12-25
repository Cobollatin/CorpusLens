import type { Dictionary } from './dictionary';

export const en: Dictionary = {
  metadata: {
    title: 'CorpusLens: search the Bible in English and Spanish',
    description:
      'Find a passage by its meaning, its words or its reference, and read it in English and Spanish side by side.',
  },
  skipToContent: 'Skip to the content',
  home: 'CorpusLens home',
  preview: (version) => `Preview ${version}`,
  languageMenu: 'Language',
  languageNames: { en: 'English', es: 'Spanish' },
  theme: {
    label: 'Theme',
    light: 'Light',
    dark: 'Dark',
    system: 'Same as device',
  },
  hero: {
    title: 'Find the passage you have in mind',
    subtitle: 'Search the Bible by meaning, by words or by reference, in English and Spanish.',
  },
  search: {
    label: 'Search the Bible',
    placeholder: 'A thought, phrase or verse',
    submit: 'Search',
    clear: 'Clear the search',
    shortcut: 'Press / to search',
    searching: 'Searching',
    modeLabel: 'Search by',
    modes: { both: 'All', meaning: 'Meaning', words: 'Words' },
    modeHints: {
      both: 'Passages about the same idea and passages with the same words.',
      meaning: 'Passages about the same idea, even in other words.',
      words: 'Passages that use the words you type.',
    },
  },
  examples: {
    label: 'Example searches',
    groups: [
      {
        title: 'By meaning',
        hint: 'Ask in your own words',
        mode: 'both',
        queries: ['how to deal with anxiety about money', 'why does God allow suffering'],
      },
      {
        title: 'By words',
        hint: 'Use what you remember',
        mode: 'words',
        queries: ['love never fails', 'valley of the shadow'],
      },
      {
        title: 'By reference',
        hint: 'Go straight to a verse',
        mode: 'both',
        queries: ['John 3:16', 'Romans 8:31-39'],
      },
    ],
  },
  results: {
    title: 'Results',
    count: (count) => (count === 1 ? '1 passage' : `${count} passages`),
    reasons: {
      reference: 'Your reference',
      meaning: 'Similar meaning',
      words: 'Same words',
    },
    wordsOnlyTitle: 'Results by words only',
    wordsOnlyText: 'Search by meaning is not available right now.',
    match: 'Best match',
    copy: 'Copy',
    copied: 'Passage copied',
    copyFailed: 'The browser did not allow the copy.',
    openJw: 'JW.org',
    openWol: 'WOL',
    newTab: 'opens in a new tab',
    emptyTitle: 'No passage found',
    emptyText: 'Try fewer words, another phrase or a reference such as John 3:16.',
    tryBoth: 'Search by meaning and words',
    tryOtherLanguage: 'Search in Spanish',
  },
  compare: {
    all: 'Show Spanish side by side',
    show: 'Compare in Spanish',
    hide: 'Hide Spanish',
    loading: 'Loading the Spanish text',
    missingVerse: 'The Spanish edition does not have this verse.',
    failed: 'The Spanish text did not load.',
  },
  errors: {
    invalidQuery: 'Use at most 500 characters, without invisible control characters.',
    network: 'The search did not get an answer. Check your connection and try again.',
    unavailable: 'Search is not available right now. Try again in a moment.',
    rateLimit: 'Too many searches in a short time. Wait a moment and try again.',
    rateLimitSeconds: (seconds) =>
      `Too many searches in a short time. You can try again in ${seconds} ${seconds === 1 ? 'second' : 'seconds'}.`,
    retry: 'Try again',
  },
  footer: 'Each passage links to its place on JW.org and in the Watchtower Online Library.',
};
