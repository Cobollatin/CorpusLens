'use client';

import { ArrowUpRightIcon, BookMarkedIcon, LightbulbIcon, TextQuoteIcon } from 'lucide-react';

import { Button } from '@/components/ui/button';
import { Card, CardContent, CardDescription, CardHeader } from '@/components/ui/card';
import { useLanguage } from '@/i18n/language-context';

import { useSearchState } from './use-search-state';

const icons = [LightbulbIcon, TextQuoteIcon, BookMarkedIcon];

export function Examples() {
  const { t } = useLanguage();
  const [search, setSearch] = useSearchState();
  return (
    <section aria-label={t.examples.label} className="mt-14 grid gap-4 md:grid-cols-3">
      {t.examples.groups.map(({ title, hint, mode, queries }, index) => {
        const Icon = icons[index] ?? LightbulbIcon;
        return (
          <Card key={title} className="gap-3 bg-card/70 pt-5 pb-3 shadow-none">
            <CardHeader className="grid-cols-[auto_1fr] items-center gap-x-3 gap-y-0 px-5">
              <span className="row-span-2 grid size-10 place-items-center rounded-lg bg-secondary text-primary">
                <Icon className="size-5" aria-hidden="true" />
              </span>
              <h2 className="font-serif text-lg/6 font-medium">{title}</h2>
              <CardDescription>{hint}</CardDescription>
            </CardHeader>
            <CardContent className="px-2">
              <ul className="flex flex-col">
                {queries.map((query) => (
                  <li key={query}>
                    <Button
                      variant="ghost"
                      onClick={() => setSearch({ ...search, query, mode })}
                      className="group h-auto min-h-11 w-full justify-between gap-3 px-3 text-left text-base font-normal whitespace-normal"
                    >
                      {query}
                      <ArrowUpRightIcon className="text-muted-foreground/70 transition-transform group-hover:translate-x-0.5 group-hover:-translate-y-0.5" />
                    </Button>
                  </li>
                ))}
              </ul>
            </CardContent>
          </Card>
        );
      })}
    </section>
  );
}
