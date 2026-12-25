'use client';

import { createContext, use, type ReactNode } from 'react';
import { useQuery, type DefaultOptions } from '@tanstack/react-query';

import type { ChapterAddress, CorpusReader, SearchError, SearchRequest } from '@/domain/search';

type ReaderSource = () => CorpusReader;

const ReaderContext = createContext<ReaderSource | null>(null);

export function CorpusReaderProvider({
  reader,
  children,
}: {
  readonly reader: ReaderSource;
  readonly children: ReactNode;
}) {
  return <ReaderContext value={reader}>{children}</ReaderContext>;
}

function useReader(): ReaderSource {
  const reader = use(ReaderContext);
  if (!reader) throw new Error('This needs a CorpusReaderProvider.');
  return reader;
}

/** The corpus does not change while somebody reads, and the API counts requests. So: ask once. */
export const queryDefaults: DefaultOptions = {
  queries: {
    staleTime: Infinity,
    gcTime: 10 * 60_000,
    retry: false,
    refetchOnWindowFocus: false,
    refetchOnReconnect: false,
    networkMode: 'always',
  },
};

export function useSearchResults(request: SearchRequest, enabled: boolean) {
  const reader = useReader();
  const { language, mode, query } = request;
  return useQuery<Awaited<ReturnType<CorpusReader['search']>>, SearchError>({
    queryKey: ['search', language, mode, query],
    queryFn: ({ signal }) => reader().search({ language, mode, query }, signal),
    enabled,
  });
}

export function useChapter(address: ChapterAddress, enabled: boolean) {
  const reader = useReader();
  const { language, book, chapter } = address;
  return useQuery<ReadonlyMap<string, string>, SearchError>({
    queryKey: ['chapter', language, book, chapter],
    queryFn: ({ signal }) => reader().chapter({ language, book, chapter }, signal),
    enabled,
  });
}
