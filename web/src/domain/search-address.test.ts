import { describe, expect, it } from 'vitest';

import { emptySearch, type SearchState } from './search';
import { readSearch, writeSearch } from './search-address';

describe('the search in the address', () => {
  it.each<[SearchState, string]>([
    [emptySearch, ''],
    [{ ...emptySearch, query: 'John 3:16' }, '#q=John+3:16'],
    [
      { query: 'a & b = c #1', mode: 'words', sideBySide: true },
      '#q=a+%26+b+%3D+c+%231&mode=words&view=both',
    ],
    [{ query: '¿qué?', mode: 'meaning', sideBySide: false }, '#q=%C2%BFqu%C3%A9%3F&mode=meaning'],
  ])('writes and reads %j', (search, address) => {
    expect(writeSearch(search)).toBe(address);
    expect(readSearch(address)).toEqual(search);
  });

  it('ignores what it does not know', () => {
    expect(readSearch('#q=love&mode=magic&view=none&x=1')).toEqual({
      ...emptySearch,
      query: 'love',
    });
    expect(readSearch('#main')).toEqual(emptySearch);
    expect(readSearch('#q=%E0%A4%A')).toMatchObject({ mode: 'both' });
  });
});
