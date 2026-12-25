'use client';

import { useId } from 'react';
import { InfoIcon, SearchXIcon } from 'lucide-react';

import { Alert, AlertDescription, AlertTitle } from '@/components/ui/alert';
import { Button } from '@/components/ui/button';
import {
  Empty,
  EmptyContent,
  EmptyDescription,
  EmptyHeader,
  EmptyMedia,
} from '@/components/ui/empty';
import { Label } from '@/components/ui/label';
import { Skeleton } from '@/components/ui/skeleton';
import { Switch } from '@/components/ui/switch';
import { isValidQuery } from '@/domain/query';
import type { Passage } from '@/domain/search';
import { writeSearch } from '@/domain/search-address';
import { useLanguage } from '@/i18n/language-context';

import { useSearchResults } from './corpus-reader';
import { PassageCard } from './passage-card';
import { SearchFailureAlert } from './search-failure-alert';
import { useSearchState } from './use-search-state';

export function SearchResults() {
  const { language, t } = useLanguage();
  const [search, setSearch] = useSearchState();
  const { query, mode, sideBySide } = search;
  // A shared address can hold anything, so it is checked like typed text.
  const valid = isValidQuery(query);
  const { data, error, isFetching, refetch } = useSearchResults({ language, query, mode }, valid);
  const switchId = useId();
  const count = data?.passages.length ?? 0;

  return (
    <section aria-label={t.results.title} aria-busy={isFetching} className="pt-3">
      <div className="mb-4 flex min-h-9 flex-wrap items-center justify-between gap-x-6 gap-y-3">
        <p role="status" className="text-sm text-muted-foreground">
          {isFetching ? t.search.searching : data && t.results.count(count)}
        </p>
        {count > 0 && (
          <div className="flex items-center gap-2.5">
            <Switch
              id={switchId}
              checked={sideBySide}
              onCheckedChange={(checked) =>
                setSearch({ ...search, sideBySide: checked }, 'replace')
              }
            />
            <Label htmlFor={switchId} className="py-2">
              {t.compare.all}
            </Label>
          </div>
        )}
      </div>

      {!valid && <SearchFailureAlert failure={{ kind: 'invalid-query' }} />}
      {isFetching && <LoadingPassages />}
      {error && !isFetching && (
        <SearchFailureAlert failure={error.failure} onRetry={() => void refetch()} />
      )}
      {data && !isFetching && (
        <div className="flex flex-col gap-4">
          {data.wordsOnly && mode !== 'words' && !onlyReferences(data.passages) && (
            <Alert role="status">
              <InfoIcon />
              <AlertTitle>{t.results.wordsOnlyTitle}</AlertTitle>
              <AlertDescription>{t.results.wordsOnlyText}</AlertDescription>
            </Alert>
          )}
          {data.passages.map((passage) => (
            <PassageCard
              // A new search or a changed switch starts each card from the switch again.
              key={`${query} ${mode} ${sideBySide} ${passage.verses[0]?.id}`}
              passage={passage}
              startSideBySide={sideBySide}
            />
          ))}
          {count === 0 && <NoPassages />}
        </div>
      )}
    </section>
  );
}

/** A verse that was found by its reference would be the same with the search by meaning. */
function onlyReferences(passages: readonly Passage[]): boolean {
  return passages.length > 0 && passages.every(({ reasons }) => reasons.includes('reference'));
}

function NoPassages() {
  const { other, t } = useLanguage();
  const [search, setSearch] = useSearchState();
  return (
    <Empty className="border">
      <EmptyHeader>
        <EmptyMedia variant="icon">
          <SearchXIcon />
        </EmptyMedia>
        <h2 className="font-serif text-xl font-medium">{t.results.emptyTitle}</h2>
        <EmptyDescription>{t.results.emptyText}</EmptyDescription>
      </EmptyHeader>
      <EmptyContent>
        {search.mode !== 'both' && (
          <Button onClick={() => setSearch({ ...search, mode: 'both' })}>
            {t.results.tryBoth}
          </Button>
        )}
        <Button asChild variant="outline">
          <a href={`/${other}${writeSearch(search)}`}>{t.results.tryOtherLanguage}</a>
        </Button>
      </EmptyContent>
    </Empty>
  );
}

function LoadingPassages() {
  return (
    <div aria-hidden="true" className="flex flex-col gap-4">
      {[3, 4, 2].map((lines, index) => (
        <div key={index} className="flex flex-col gap-4 rounded-xl border bg-card p-6">
          <Skeleton className="h-7 w-44" />
          <Skeleton className="h-4 w-64 max-w-full" />
          <div className="mt-2 flex flex-col gap-3">
            {Array.from({ length: lines }, (_, line) => (
              <Skeleton key={line} className="h-5 w-full last:w-2/3" />
            ))}
          </div>
        </div>
      ))}
    </div>
  );
}
