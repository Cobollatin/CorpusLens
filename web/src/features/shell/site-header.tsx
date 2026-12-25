'use client';

import { BrandMark } from './brand-mark';
import { LanguageSwitch } from './language-switch';
import { previewVersion } from './preview-version';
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
      <div className="relative -ml-1">
        <a
          href={`/${language}`}
          aria-label={t.home}
          className="flex items-center gap-2.5 rounded-md p-1 outline-none focus-visible:ring-[3px] focus-visible:ring-ring/50"
        >
          <BrandMark className="size-8" />
          <span className="mb-3.5 font-serif text-xl leading-5 font-semibold tracking-tight">
            CorpusLens
          </span>
        </a>
        {/* Beside the link and not in it, because the label of the link would hide it from a screen reader. */}
        <p className="pointer-events-none absolute bottom-1 left-11.5 text-xs leading-3.5 whitespace-nowrap text-muted-foreground">
          {t.preview(previewVersion)}
        </p>
      </div>
      <div className="flex items-center gap-2">
        <LanguageSwitch />
        <ThemeMenu />
      </div>
    </header>
  );
}
