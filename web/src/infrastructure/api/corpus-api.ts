import createClient from 'openapi-fetch';
import type { z } from 'zod';

import { languages } from '@/domain/language';
import {
  SearchError,
  searchLimit,
  type CorpusReader,
  type MatchReason,
  type Passage,
  type SearchFailure,
  type SearchMode,
} from '@/domain/search';

import { chapterResponse, searchResponse, type SearchResponse } from './contract';
import type { paths } from './schema';

const apiModes = {
  both: 'Hybrid',
  meaning: 'Semantic',
  words: 'Lexical',
} satisfies Record<SearchMode, string>;

interface Options {
  /** Ends in /api/v1, which the paths of the contract start with. */
  readonly baseUrl: string;
  readonly timeoutMs?: number;
  readonly fetch?: (request: Request) => Promise<Response>;
}

export function createCorpusApi({ baseUrl, timeoutMs = 15_000, fetch }: Options): CorpusReader {
  const client = createClient<paths>({
    baseUrl: new URL(baseUrl.replace(/\/api\/v1$/, '/'), globalThis.location.href).href,
    // Looked up for each request, so that a test can replace it.
    fetch: fetch ?? ((request) => globalThis.fetch(request)),
    credentials: 'omit',
    referrerPolicy: 'no-referrer',
  });
  const deadline = (signal?: AbortSignal) =>
    AbortSignal.any([AbortSignal.timeout(timeoutMs), ...(signal ? [signal] : [])]);

  return {
    async search({ language, query, mode }, signal) {
      const answer = await send(signal, () =>
        client.POST('/api/v1/search', {
          body: {
            query,
            language: languages[language].code,
            edition: null,
            limit: searchLimit,
            mode: apiModes[mode],
          },
          signal: deadline(signal),
        }),
      );
      const response = check(searchResponse(searchLimit), answer);
      return {
        passages: response.results.map((result) => toPassage(result, response.citation)),
        wordsOnly: response.degradedToLexicalOnly,
      };
    },

    async chapter({ language, book, chapter }, signal) {
      const answer = await send(signal, () =>
        client.GET('/api/v1/chapters/{lang}/{book}/{chapter}', {
          params: { path: { lang: languages[language].code, book, chapter } },
          signal: deadline(signal),
        }),
      );
      const { verses } = check(chapterResponse, answer);
      return new Map(verses.map(({ id, text }) => [id, text]));
    },
  };
}

/** Returns the unchecked body of a good answer and turns everything else into a SearchError. */
async function send(
  signal: AbortSignal | undefined,
  request: () => Promise<{
    readonly data?: unknown;
    readonly response: Response;
  }>,
): Promise<unknown> {
  let answer;
  try {
    answer = await request();
  } catch (error) {
    // A search that the reader replaced is not a failure. The caller already ignores it.
    if (signal?.aborted) throw error;
    // The body was not JSON, which a proxy's error page is not either.
    throw new SearchError({
      kind: error instanceof SyntaxError ? 'unavailable' : 'network',
    });
  }
  if (!answer.response.ok) throw new SearchError(failureOf(answer.response));
  return answer.data;
}

function failureOf(response: Response): SearchFailure {
  switch (response.status) {
    case 429: {
      const seconds = Number(response.headers.get('Retry-After') ?? Number.NaN);
      const known = Number.isInteger(seconds) && seconds > 0 && seconds <= 3600;
      return { kind: 'rate-limit', retryAfterSeconds: known ? seconds : null };
    }
    case 400:
      return { kind: 'invalid-query' };
    case 404:
      return { kind: 'not-found' };
    case 502:
    case 503:
    case 504:
      return { kind: 'network' };
    default:
      return { kind: 'unavailable' };
  }
}

function check<T>(schema: z.ZodType<T>, value: unknown): T {
  const checked = schema.safeParse(value);
  if (!checked.success) throw new SearchError({ kind: 'unavailable' });
  return checked.data;
}

function toPassage(
  result: SearchResponse['results'][number],
  citation: SearchResponse['citation'],
): Passage {
  const cited = new Set(citation?.verseIds);
  const reasons: MatchReason[] = [];
  if (result.verses.some(({ id }) => cited.has(id))) reasons.push('reference');
  else {
    if (result.denseRrf > 0) reasons.push('meaning');
    if (result.lexicalRrf > 0) reasons.push('words');
  }
  return {
    reference: result.reference,
    section: result.section,
    reasons,
    verses: result.verses.map(({ id, number, text, isPrimaryHighlight, jwLink, wolLink }) => ({
      id,
      number,
      text,
      isMatch: isPrimaryHighlight,
      jwLink,
      wolLink,
    })),
  };
}
