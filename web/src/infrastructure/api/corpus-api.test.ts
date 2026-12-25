import { json, recorded } from '@testing/recorded';
import { describe, expect, it, vi } from 'vitest';

import { matchOf, SearchError, type SearchRequest } from '@/domain/search';

import type { SearchResponse } from './contract';
import { createCorpusApi } from './corpus-api';

const john: SearchRequest = { language: 'en', query: 'John 3:16', mode: 'both' };

function apiThatAnswers(answer: (request: Request) => Response | Promise<Response>) {
  const requests: Request[] = [];
  const api = createCorpusApi({
    baseUrl: 'https://api.example/api/v1',
    fetch: async (request) => {
      requests.push(request.clone());
      return answer(request);
    },
  });
  return { api, requests };
}

const failureOf = (work: Promise<unknown>) =>
  work.then(
    () => 'no failure',
    (error: unknown) => (error instanceof SearchError ? error.failure : error),
  );

/** A recorded answer with one thing changed. */
function changed(change: (response: Changeable<SearchResponse>) => void): Response {
  const response = recorded('search-keyword-en') as Changeable<SearchResponse>;
  change(response);
  return json(response);
}
type Changeable<T> = T extends object ? { -readonly [K in keyof T]: Changeable<T[K]> } : T;

describe('search', () => {
  it.each([
    [
      { language: 'en', query: 'x', mode: 'both' },
      { language: 'E', mode: 'Hybrid' },
    ],
    [
      { language: 'es', query: 'x', mode: 'meaning' },
      { language: 'S', mode: 'Semantic' },
    ],
    [
      { language: 'es', query: 'x', mode: 'words' },
      { language: 'S', mode: 'Lexical' },
    ],
  ] as const)('sends %j in the terms of the API', async (request, expected) => {
    const { api, requests } = apiThatAnswers(() => json(recorded('search-empty')));
    await api.search(request);
    expect(requests).toHaveLength(1);
    expect(requests[0]?.method).toBe('POST');
    expect(requests[0]?.url).toBe('https://api.example/api/v1/search');
    expect(requests[0]?.credentials).toBe('omit');
    await expect(requests[0]?.json()).resolves.toEqual({
      ...expected,
      query: 'x',
      edition: null,
      limit: 10,
    });
  });

  it('marks a verse that was asked for by reference', async () => {
    const { api } = apiThatAnswers(() => json(recorded('search-citation-en')));
    const { passages, wordsOnly } = await api.search(john);
    expect(passages).toHaveLength(1);
    expect(passages[0]).toMatchObject({ reference: 'John 3:16', reasons: ['reference'] });
    expect(wordsOnly).toBe(true);
  });

  it('says whether words or meaning found a passage', async () => {
    const { api } = apiThatAnswers(() =>
      changed(({ results }) => {
        if (results[0]) results[0].denseRrf = 0.01;
        if (results[1]) Object.assign(results[1], { denseRrf: 0.01, lexicalRrf: 0 });
      }),
    );
    const { passages } = await api.search({ ...john, query: 'love that never ends' });
    expect(passages.slice(0, 3).map(({ reasons }) => reasons)).toEqual([
      ['meaning', 'words'],
      ['meaning'],
      ['words'],
    ]);
  });

  it('keeps the text exactly as the API sent it', async () => {
    const text = '<b>Not markup</b> & corazo\u0301n \u{10400}';
    const { api } = apiThatAnswers(() =>
      changed(({ results }) => {
        const verse = results[0]?.verses[0];
        if (verse) verse.text = text;
      }),
    );
    const { passages } = await api.search(john);
    expect(passages[0]?.verses[0]?.text).toBe(text);
  });

  it('leads to the matching verse', async () => {
    const { api } = apiThatAnswers(() => json(recorded('search-keyword-en')));
    const { passages } = await api.search(john);
    const passage = passages[0];
    if (!passage) throw new Error('The recording has passages.');
    expect(matchOf(passage)).toMatchObject({ id: '46013008', isMatch: true });
  });
});

describe('an answer that breaks the contract is not shown', () => {
  it.each<[string, (response: Changeable<SearchResponse>) => void]>([
    ['more results than asked for', ({ results }) => results.push(...results, ...results)],
    ['a passage without verses', ({ results }) => results[0]?.verses.splice(0)],
    ['an empty reference', ({ results }) => Object.assign(results[0] ?? {}, { reference: '' })],
    [
      'a verse number of 0',
      ({ results }) => Object.assign(results[0]?.verses[0] ?? {}, { number: 0 }),
    ],
    [
      'a verse id with another shape',
      ({ results }) => Object.assign(results[0]?.verses[0] ?? {}, { id: 'x' }),
    ],
    [
      'a text that is not text',
      ({ results }) => Object.assign(results[0]?.verses[0] ?? {}, { text: 5 }),
    ],
    ['a missing field', (response) => Reflect.deleteProperty(response, 'degradedToLexicalOnly')],
    ...[
      'http://www.jw.org/finder',
      'https://jw.org.example/finder',
      'https://user@www.jw.org/finder',
      'https://www.jw.org:8443/finder',
      'javascript:alert(1)',
      'not a link',
    ].map((jwLink): [string, (response: Changeable<SearchResponse>) => void] => [
      `the link ${jwLink}`,
      ({ results }) => Object.assign(results[0]?.verses[0] ?? {}, { jwLink }),
    ]),
  ])('%s', async (_, change) => {
    const { api } = apiThatAnswers(() => changed(change));
    await expect(failureOf(api.search(john))).resolves.toEqual({ kind: 'unavailable' });
  });
});

describe('failures', () => {
  it.each([
    [429, { 'Retry-After': '7' }, { kind: 'rate-limit', retryAfterSeconds: 7 }],
    [429, {}, { kind: 'rate-limit', retryAfterSeconds: null }],
    [429, { 'Retry-After': 'soon' }, { kind: 'rate-limit', retryAfterSeconds: null }],
    [429, { 'Retry-After': '999999' }, { kind: 'rate-limit', retryAfterSeconds: null }],
    [400, {}, { kind: 'invalid-query' }],
    [404, {}, { kind: 'not-found' }],
    [500, {}, { kind: 'unavailable' }],
    [503, {}, { kind: 'network' }],
  ])('status %i with %j', async (status, headers, failure) => {
    const { api } = apiThatAnswers(() =>
      json(recorded('search-invalid'), { status, headers: headers as Record<string, string> }),
    );
    await expect(failureOf(api.search(john))).resolves.toEqual(failure);
  });

  it('an unreachable API', async () => {
    const { api } = apiThatAnswers(() => Promise.reject(new TypeError('Failed to fetch')));
    await expect(failureOf(api.search(john))).resolves.toEqual({ kind: 'network' });
  });

  it('an error page in place of JSON', async () => {
    const { api } = apiThatAnswers(() => new Response('<html>', { status: 200 }));
    await expect(failureOf(api.search(john))).resolves.toEqual({ kind: 'unavailable' });
  });

  it('no answer in time', async () => {
    const api = createCorpusApi({
      baseUrl: '/api/v1',
      timeoutMs: 5,
      fetch: ({ signal }) =>
        new Promise((_, reject) =>
          signal.addEventListener('abort', () => reject(signal.reason as Error)),
        ),
    });
    await expect(failureOf(api.search(john))).resolves.toEqual({ kind: 'network' });
  });

  it('a search that the reader replaced is not reported as a failure', async () => {
    const controller = new AbortController();
    const reason = new Error('replaced');
    const { api } = apiThatAnswers(() => {
      controller.abort(reason);
      return Promise.reject(reason);
    });
    await expect(failureOf(api.search(john, controller.signal))).resolves.toBe(reason);
  });
});

describe('chapter', () => {
  it('gives the text of each verse by its id', async () => {
    const { api, requests } = apiThatAnswers(() => json(recorded('chapter-S-43-3')));
    const verses = await api.chapter({ language: 'es', book: 43, chapter: 3 });
    expect(requests[0]?.url).toBe('https://api.example/api/v1/chapters/S/43/3');
    expect([...verses.keys()]).toContain('43003016');
    expect(verses.get('43003016')).toMatch(/^Dios/);
  });

  it('says when the other edition has no such chapter', async () => {
    const { api } = apiThatAnswers(() => json(recorded('chapter-missing'), { status: 404 }));
    await expect(failureOf(api.chapter({ language: 'en', book: 1, chapter: 1 }))).resolves.toEqual({
      kind: 'not-found',
    });
  });
});

it('uses the host of the page when the API shares it', async () => {
  const fetch = vi.fn<(request: Request) => Promise<Response>>(() =>
    Promise.resolve(json(recorded('search-empty'))),
  );
  await createCorpusApi({ baseUrl: '/api/v1', fetch }).search(john);
  expect(fetch.mock.calls[0]?.[0].url).toBe('https://corpuslens.example/api/v1/search');
});
