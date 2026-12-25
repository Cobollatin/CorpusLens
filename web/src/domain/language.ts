/** The two corpus languages, named as the API names them, and the path segment that selects each. */
export const languages = {
  en: { code: 'E', other: 'es' },
  es: { code: 'S', other: 'en' },
} as const;

export type Language = keyof typeof languages;
export type LanguageCode = (typeof languages)[Language]['code'];

export const languageList = Object.keys(languages) as Language[];

export function isLanguage(value: string): value is Language {
  return Object.hasOwn(languages, value);
}
