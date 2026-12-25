import type { Metadata, Viewport } from 'next';
import { notFound } from 'next/navigation';

import '../globals.css';
import { fontVariables } from '../fonts';
import { Providers } from '../providers';
import { isLanguage, languageList } from '@/domain/language';
import { SiteFooter } from '@/features/shell/site-footer';
import { SiteHeader } from '@/features/shell/site-header';
import { dictionaryFor } from '@/i18n/dictionary';

export const dynamicParams = false;

export function generateStaticParams() {
  return languageList.map((lang) => ({ lang }));
}

export const viewport: Viewport = {
  themeColor: [
    { media: '(prefers-color-scheme: light)', color: '#f8f6f0' },
    { media: '(prefers-color-scheme: dark)', color: '#0f1817' },
  ],
};

export async function generateMetadata({ params }: LayoutProps<'/[lang]'>): Promise<Metadata> {
  const { lang } = await params;
  if (!isLanguage(lang)) notFound();
  return { ...dictionaryFor(lang).metadata, applicationName: 'CorpusLens' };
}

export default async function LanguageLayout({ children, params }: LayoutProps<'/[lang]'>) {
  const { lang } = await params;
  if (!isLanguage(lang)) notFound();
  const api = process.env.CORPUSLENS_API_BASE_URL;
  return (
    // The theme class is set before React starts, so the server's markup cannot have it.
    <html lang={lang} className={fontVariables} suppressHydrationWarning>
      <head>
        {api.startsWith('https:') && <link rel="preconnect" href={new URL(api).origin} />}
      </head>
      <body className="flex min-h-dvh flex-col font-sans antialiased">
        <Providers language={lang}>
          <SiteHeader />
          {children}
          <SiteFooter />
        </Providers>
      </body>
    </html>
  );
}
