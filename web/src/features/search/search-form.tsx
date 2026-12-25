'use client';

import { useEffect, useId, useRef, useState } from 'react';
import { SearchIcon, XIcon } from 'lucide-react';

import {
  InputGroup,
  InputGroupAddon,
  InputGroupButton,
  InputGroupInput,
} from '@/components/ui/input-group';
import { Kbd } from '@/components/ui/kbd';
import { ToggleGroup, ToggleGroupItem } from '@/components/ui/toggle-group';
import { isValidQuery, maxQueryLength, normalizeQuery } from '@/domain/query';
import { searchModes, type SearchMode } from '@/domain/search';
import { useLanguage } from '@/i18n/language-context';
import { cn } from '@/lib/utils';

import { useSearchState } from './use-search-state';

export function SearchForm({ compact }: { readonly compact: boolean }) {
  const { t } = useLanguage();
  const [search, setSearch] = useSearchState();
  const [draft, setDraft] = useState(search.query);
  const [shown, setShown] = useState(search.query);
  const input = useRef<HTMLInputElement>(null);
  const errorId = useId();
  const valid = isValidQuery(draft);

  // Back, Forward and an example change the search, so the field follows.
  if (shown !== search.query) {
    setShown(search.query);
    setDraft(search.query);
  }

  useEffect(() => {
    const focusOnSlash = (event: KeyboardEvent) => {
      if (event.key !== '/' || event.ctrlKey || event.metaKey || event.altKey) return;
      const target = event.target;
      if (target instanceof HTMLElement && target.closest('input, textarea, [contenteditable]'))
        return;
      event.preventDefault();
      input.current?.focus();
      input.current?.select();
    };
    window.addEventListener('keydown', focusOnSlash);
    return () => window.removeEventListener('keydown', focusOnSlash);
  }, []);

  return (
    <form
      role="search"
      className={cn(compact && 'flex flex-col gap-3 py-3 lg:flex-row lg:items-center')}
      onSubmit={(event) => {
        event.preventDefault();
        if (!normalizeQuery(draft)) input.current?.focus();
        else if (valid) setSearch({ ...search, query: draft });
      }}
    >
      <div className="flex-1">
        <InputGroup
          className={cn(
            'bg-card pr-1.5',
            compact ? 'h-12 rounded-xl' : 'h-14 rounded-2xl shadow-lg shadow-primary/5 sm:h-16',
          )}
        >
          <InputGroupAddon className={cn(!compact && 'sm:pl-5')}>
            <SearchIcon className="size-5" />
          </InputGroupAddon>
          <InputGroupInput
            ref={input}
            type="search"
            name="q"
            value={draft}
            onChange={(event) => setDraft(event.target.value)}
            onKeyDown={(event) => {
              if (event.key === 'Escape') setDraft('');
            }}
            placeholder={t.search.placeholder}
            aria-label={t.search.label}
            aria-keyshortcuts="/"
            aria-invalid={!valid}
            aria-describedby={valid ? undefined : errorId}
            maxLength={maxQueryLength}
            autoComplete="off"
            enterKeyHint="search"
            className={cn('h-full text-base md:text-base', !compact && 'sm:text-lg')}
          />
          <InputGroupAddon align="inline-end" className="gap-1.5 pr-0">
            {draft ? (
              <InputGroupButton
                size="icon"
                aria-label={t.search.clear}
                onClick={() => {
                  setDraft('');
                  input.current?.focus();
                }}
              >
                <XIcon />
              </InputGroupButton>
            ) : (
              <Kbd title={t.search.shortcut} className="mr-2 hidden sm:inline-flex">
                /
              </Kbd>
            )}
            <InputGroupButton
              type="submit"
              variant="default"
              aria-label={t.search.submit}
              className={cn(
                compact ? 'h-9' : 'h-11 rounded-xl sm:h-13 sm:text-base sm:has-[>svg]:px-7',
              )}
            >
              <SearchIcon className="sm:hidden" />
              <span className="hidden sm:inline">{t.search.submit}</span>
            </InputGroupButton>
          </InputGroupAddon>
        </InputGroup>
        {!valid && (
          <p id={errorId} role="alert" className="mt-2 px-1 text-sm text-destructive">
            {t.errors.invalidQuery}
          </p>
        )}
      </div>
      <div className={cn(!compact && 'mt-5 flex flex-col items-center gap-2.5')}>
        <ToggleGroup
          type="single"
          value={search.mode}
          aria-label={t.search.modeLabel}
          onValueChange={(mode: SearchMode | '') => {
            // An empty value means a press on the choice that is already on.
            if (mode) setSearch({ ...search, mode }, compact ? 'push' : 'replace');
          }}
          className={cn(
            'gap-0.5 rounded-lg bg-secondary p-1 dark:bg-card',
            compact && 'w-full lg:w-fit',
          )}
        >
          {searchModes.map((mode) => (
            <ToggleGroupItem
              key={mode}
              value={mode}
              className={cn(
                'h-9 min-w-16 text-muted-foreground hover:bg-transparent hover:text-foreground data-[state=on]:bg-card data-[state=on]:text-foreground data-[state=on]:shadow-xs sm:px-4 dark:data-[state=on]:bg-accent',
                compact && 'flex-auto',
              )}
            >
              {t.search.modes[mode]}
            </ToggleGroupItem>
          ))}
        </ToggleGroup>
        {!compact && (
          <p className="text-center text-sm text-balance text-muted-foreground">
            {t.search.modeHints[search.mode]}
          </p>
        )}
      </div>
    </form>
  );
}
