'use client';

import { useState, type ReactNode } from 'react';
import { QueryClient, QueryClientProvider } from '@tanstack/react-query';
import { ThemeProvider } from 'next-themes';

import { Toaster } from '@/components/ui/sonner';
import { TooltipProvider } from '@/components/ui/tooltip';
import type { Language } from '@/domain/language';
import type { CorpusReader } from '@/domain/search';
import { CorpusReaderProvider, queryDefaults } from '@/features/search/corpus-reader';
import { LanguageProvider } from '@/i18n/language-context';
import { createCorpusApi } from '@/infrastructure/api/corpus-api';

// Created with the first search, because the pages are also rendered at build time, with no browser.
let api: CorpusReader | undefined;
const corpusApi = () => (api ??= createCorpusApi({ baseUrl: process.env.CORPUSLENS_API_BASE_URL }));

export function Providers({
  language,
  children,
}: {
  readonly language: Language;
  readonly children: ReactNode;
}) {
  const [queryClient] = useState(() => new QueryClient({ defaultOptions: queryDefaults }));
  return (
    <ThemeProvider
      attribute="class"
      defaultTheme="system"
      enableSystem
      disableTransitionOnChange
      storageKey="corpuslens-theme"
    >
      <LanguageProvider language={language}>
        <QueryClientProvider client={queryClient}>
          <CorpusReaderProvider reader={corpusApi}>
            <TooltipProvider delayDuration={300}>{children}</TooltipProvider>
          </CorpusReaderProvider>
        </QueryClientProvider>
      </LanguageProvider>
      <Toaster position="bottom-center" />
    </ThemeProvider>
  );
}
