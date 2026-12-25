'use client';

import { useLanguage } from '@/i18n/language-context';

export function SiteFooter() {
  const { t } = useLanguage();
  return (
    <footer className="mx-auto mt-auto w-full max-w-5xl px-4 pt-16 pb-8 text-center text-sm text-balance text-muted-foreground sm:px-6">
      {t.footer}
    </footer>
  );
}
