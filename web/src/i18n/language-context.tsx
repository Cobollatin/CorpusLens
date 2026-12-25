'use client';

import { createContext, use, type ReactNode } from 'react';

import { languages, type Language } from '@/domain/language';

import { dictionaryFor, type Dictionary } from './dictionary';

const LanguageContext = createContext<Language | null>(null);

export function LanguageProvider({
  language,
  children,
}: {
  readonly language: Language;
  readonly children: ReactNode;
}) {
  return <LanguageContext value={language}>{children}</LanguageContext>;
}

/** The language of the page, the other one, and the texts of the interface. */
export function useLanguage(): {
  language: Language;
  other: Language;
  t: Dictionary;
} {
  const language = use(LanguageContext);
  if (!language) throw new Error('useLanguage needs a LanguageProvider.');
  return {
    language,
    other: languages[language].other,
    t: dictionaryFor(language),
  };
}
