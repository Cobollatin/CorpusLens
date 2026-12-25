'use client';

import { languageList } from '@/domain/language';
import { writeSearch } from '@/domain/search-address';
import { useSearchState } from '@/features/search/use-search-state';
import { useLanguage } from '@/i18n/language-context';
import { cn } from '@/lib/utils';

const ownNames = { en: 'English', es: 'Español' };

/** Two links, because each language has its own page. The current search goes along. */
export function LanguageSwitch() {
  const { language, t } = useLanguage();
  const [search] = useSearchState();
  return (
    <nav aria-label={t.languageMenu} className="flex rounded-lg bg-secondary p-1 dark:bg-card">
      {languageList.map((option) => (
        <a
          key={option}
          href={`/${option}${writeSearch(search)}`}
          hrefLang={option}
          lang={option}
          aria-current={option === language ? 'page' : undefined}
          className={cn(
            'rounded-md px-3 py-1.5 text-sm font-medium outline-none focus-visible:ring-[3px] focus-visible:ring-ring/50',
            option === language
              ? 'bg-card text-foreground shadow-xs dark:bg-accent'
              : 'text-muted-foreground hover:text-foreground',
          )}
        >
          <span aria-hidden="true" className="sm:hidden">
            {option.toUpperCase()}
          </span>
          <span className="sr-only sm:not-sr-only">{ownNames[option]}</span>
        </a>
      ))}
    </nav>
  );
}
