import { describe, expect, it } from 'vitest';

import { languageList } from '@/domain/language';
import { isValidQuery } from '@/domain/query';
import { searchModes } from '@/domain/search';

import { dictionaryFor } from './dictionary';

function texts(value: unknown): string[] {
  if (typeof value === 'string') return [value];
  if (typeof value === 'function') return [String((value as (count: number) => unknown)(2))];
  return Object.values(value as object).flatMap(texts);
}

describe.each(languageList)('the %s texts', (language) => {
  const dictionary = dictionaryFor(language);

  it('are all filled in', () => {
    expect(texts(dictionary).filter((text) => !text.trim())).toEqual([]);
  });

  it('offer only searches that can run', () => {
    const queries = dictionary.examples.groups.flatMap(({ queries }) => queries);
    expect(queries.length).toBeGreaterThan(0);
    expect(queries.filter((query) => !isValidQuery(query))).toEqual([]);
  });

  it('count one and many', () => {
    expect(dictionary.results.count(1)).not.toMatch(/s$/);
    expect(dictionary.results.count(0)).toMatch(/^0 .*s$/);
    expect(dictionary.errors.rateLimitSeconds(1)).not.toBe(dictionary.errors.rateLimitSeconds(2));
  });
});

it('shares no sentence between the languages', () => {
  const english = new Set(texts(dictionaryFor('en')));
  const shared = texts(dictionaryFor('es')).filter((text) => english.has(text));
  const names: string[] = [...searchModes, 'JW.org', 'WOL'];
  expect(shared.filter((text) => !names.includes(text))).toEqual([]);
});
