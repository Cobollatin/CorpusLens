import { describe, expect, it } from 'vitest';

import { isValidQuery, normalizeQuery } from './query';

describe('isValidQuery', () => {
  it.each([
    ['plain text', 'love never fails'],
    ['Spanish accents', '¿por qué permite Dios el sufrimiento?'],
    ['letters with separate accents', 'corazo\u0301n'],
    ['letters outside the basic plane', '\u{10400}\u{1f54a}'],
    ['tabs and line breaks', 'one\ttwo\r\nthree'],
    ['500 characters', 'a'.repeat(500)],
  ])('accepts %s', (_, query) => {
    expect(isValidQuery(query)).toBe(true);
  });

  it.each([
    ['501 characters', 'a'.repeat(501)],
    ['501 UTF-16 units in fewer letters', '\u{10400}'.repeat(251)],
    ['a null character', 'a\0b'],
    ['a C1 control character', 'a\u0085b'],
    ['a direction override', 'a\u202eb'],
    ['a zero-width space', 'a\u200bb'],
    ['an invisible tag outside the basic plane', 'a\u{e0041}b'],
    ['half a surrogate pair', 'a\ud800b'],
  ])('refuses %s', (_, query) => {
    expect(isValidQuery(query)).toBe(false);
  });
});

describe('normalizeQuery', () => {
  it('gives one form to spellings that the API treats as one query', () => {
    expect(normalizeQuery('  Juan \n 3:16 ')).toBe('Juan 3:16');
    expect(normalizeQuery('corazo\u0301n')).toBe('coraz\u00f3n');
  });

  it('keeps the case, which the results page shows as it was typed', () => {
    expect(normalizeQuery('John 3:16')).toBe('John 3:16');
  });
});
