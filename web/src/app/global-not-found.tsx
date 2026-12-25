import type { Metadata } from 'next';

import './globals.css';
import { fontVariables } from './fonts';
import { Button } from '@/components/ui/button';
import { BrandMark } from '@/features/shell/brand-mark';

export const metadata: Metadata = {
  title: 'CorpusLens: page not found, página no encontrada',
};

/** A wrong address says nothing about the reader's language, so this page speaks both. */
export default function GlobalNotFound() {
  return (
    <html lang="en" className={fontVariables}>
      <body className="grid min-h-dvh place-items-center p-6 font-sans antialiased">
        <main className="flex max-w-md flex-col items-center gap-10 text-center">
          <BrandMark className="size-14" />
          <section className="flex flex-col items-center gap-4">
            <h1 className="font-serif text-3xl font-medium text-balance">
              This page does not exist
            </h1>
            <Button asChild size="lg">
              <a href="/en">Search in English</a>
            </Button>
          </section>
          <section lang="es" className="flex flex-col items-center gap-4">
            <h2 className="font-serif text-3xl font-medium text-balance">Esta página no existe</h2>
            <Button asChild size="lg" variant="outline">
              <a href="/es">Buscar en español</a>
            </Button>
          </section>
        </main>
      </body>
    </html>
  );
}
