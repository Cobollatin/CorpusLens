'use client';

import { BrandMark } from './brand-mark';
import { LanguageSwitch } from './language-switch';
import { ThemeMenu } from './theme-menu';
import { useLanguage } from '@/i18n/language-context';

export function SiteHeader() {
  const { language, t } = useLanguage();
  return (
    <header className="mx-auto flex h-16 w-full max-w-5xl items-center justify-between gap-4 px-4 sm:px-6">
      {/* A plain link to #main would replace the search, which is in the fragment too. */}
      <a
        href="#main"
        onClick={(event) => {
          event.preventDefault();
          document.getElementById('main')?.focus();
        }}
        className="sr-only z-50 rounded-md bg-primary px-4 py-2 text-sm font-medium text-primary-foreground focus:not-sr-only focus:fixed focus:top-3 focus:left-3"
      >
        {t.skipToContent}
      </a>
      <a
        href={`/${language}`}
        aria-label={t.home}
        className="-ml-1 flex items-center gap-2.5 rounded-md p-1 outline-none focus-visible:ring-[3px] focus-visible:ring-ring/50"
      >
        <BrandMark className="size-8" />
        <span className="font-serif text-xl font-semibold tracking-tight">CorpusLens</span>
      </a>
      <div className="flex items-center gap-2">
        <LanguageSwitch />
        <ThemeMenu />
      </div>
    </header>
  );
}
