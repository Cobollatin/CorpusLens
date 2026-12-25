'use client';

import { useLanguage } from '@/i18n/language-context';
import { cn } from '@/lib/utils';

import { Examples } from './examples';
import { SearchForm } from './search-form';
import { SearchResults } from './search-results';
import { useSearchState } from './use-search-state';

export function SearchPage() {
  const { t } = useLanguage();
  const [search] = useSearchState();
  const searching = search.query !== '';
  return (
    <main
      id="main"
      tabIndex={-1}
      className="relative mx-auto w-full max-w-5xl flex-1 px-4 outline-none sm:px-6"
    >
      {!searching && <LensRings />}
      <div className={cn(!searching && 'mx-auto max-w-3xl pt-10 sm:pt-[9vh]')}>
        <h1
          className={cn(
            searching
              ? 'sr-only'
              : 'text-center font-serif text-4xl/tight font-medium tracking-tight text-balance sm:text-5xl/tight',
          )}
        >
          {t.hero.title}
        </h1>
        {!searching && (
          <p className="mx-auto mt-4 mb-9 max-w-xl text-center text-lg/relaxed text-balance text-muted-foreground">
            {t.hero.subtitle}
          </p>
        )}
        {/* The form keeps its place in the tree, so the field keeps the focus and the text. */}
        <SearchForm compact={searching} />
      </div>
      {searching ? <SearchResults /> : <Examples />}
    </main>
  );
}

/** The rings of a lens around the search field. */
function LensRings() {
  return (
    <div aria-hidden="true" className="pointer-events-none fixed inset-0 -z-10 overflow-hidden">
      <svg
        viewBox="0 0 1200 1200"
        fill="none"
        className="absolute top-[-14.5rem] left-1/2 size-[75rem] max-w-none -translate-x-1/2 [mask-image:radial-gradient(circle,black_45%,transparent_72%)] stroke-primary/15"
      >
        {[425, 500, 590].map((radius) => (
          <circle key={radius} cx="600" cy="600" r={radius} />
        ))}
      </svg>
    </div>
  );
}
