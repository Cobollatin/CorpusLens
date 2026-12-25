'use client';

import { useId, useRef, useState } from 'react';
import { ColumnsIcon, CopyIcon, ExternalLinkIcon, RotateCwIcon } from 'lucide-react';
import { toast } from 'sonner';

import { Badge } from '@/components/ui/badge';
import { Button } from '@/components/ui/button';
import {
  Card,
  CardAction,
  CardContent,
  CardDescription,
  CardFooter,
  CardHeader,
} from '@/components/ui/card';
import { Skeleton } from '@/components/ui/skeleton';
import { chapterOf, matchOf, type Passage, type Verse } from '@/domain/search';
import { useLanguage } from '@/i18n/language-context';
import { cn } from '@/lib/utils';

import { useChapter } from './corpus-reader';
import { useInView } from './use-in-view';

export function PassageCard({
  passage,
  startSideBySide,
}: {
  readonly passage: Passage;
  readonly startSideBySide: boolean;
}) {
  const { language, other, t } = useLanguage();
  const [sideBySide, setSideBySide] = useState(startSideBySide);
  const card = useRef<HTMLDivElement>(null);
  const titleId = useId();
  const match = matchOf(passage);
  // Then there is nothing to pick out, as in a passage that was asked for by its reference.
  const allMatch = passage.verses.every(({ isMatch }) => isMatch);
  // With the switch on, each card asks for its chapter only when the reader gets near it.
  const inView = useInView(card, sideBySide);
  const chapter = useChapter(chapterOf(match, other), sideBySide && inView);

  return (
    <Card
      ref={card}
      role="article"
      aria-labelledby={titleId}
      className="gap-4 shadow-xs motion-safe:animate-in motion-safe:duration-300 motion-safe:fade-in-0"
    >
      <CardHeader className="gap-1 px-4 sm:px-6">
        <h2 id={titleId} className="font-serif text-2xl font-medium tracking-tight">
          {passage.reference}
        </h2>
        {passage.section && <CardDescription>{passage.section}</CardDescription>}
        {passage.reasons.length > 0 && (
          <CardAction className="flex flex-wrap justify-end gap-1.5 pt-1.5">
            {passage.reasons.map((reason) => (
              <Badge key={reason} variant={reason === 'reference' ? 'default' : 'secondary'}>
                {t.results.reasons[reason]}
              </Badge>
            ))}
          </CardAction>
        )}
      </CardHeader>

      <CardContent className="px-2 sm:px-4">
        {sideBySide && (
          <div
            aria-hidden="true"
            className="hidden grid-cols-2 gap-x-8 pr-2 pb-1 pl-11 text-xs font-medium tracking-wide text-muted-foreground uppercase md:grid"
          >
            <span>{t.languageNames[language]}</span>
            <span>{t.languageNames[other]}</span>
          </div>
        )}
        <ol className="flex flex-col">
          {passage.verses.map((verse) => (
            <VerseRow
              key={verse.id}
              verse={verse}
              marked={verse.isMatch && !allMatch}
              other={
                sideBySide && (
                  <OtherText
                    text={chapter.data?.get(verse.id)}
                    state={
                      chapter.data
                        ? 'loaded'
                        : chapter.error?.failure.kind === 'not-found'
                          ? 'loaded'
                          : chapter.error
                            ? 'failed'
                            : 'loading'
                    }
                  />
                )
              }
            />
          ))}
        </ol>
        {sideBySide && !chapter.data && (
          <div role="status" className="px-2 pt-2 text-sm text-muted-foreground">
            {chapter.isFetching && <span className="sr-only">{t.compare.loading}</span>}
            {chapter.error && !chapter.isFetching && chapter.error.failure.kind !== 'not-found' && (
              <span className="flex flex-wrap items-center gap-3">
                {t.compare.failed}
                <Button variant="outline" size="sm" onClick={() => void chapter.refetch()}>
                  <RotateCwIcon />
                  {t.errors.retry}
                </Button>
              </span>
            )}
          </div>
        )}
      </CardContent>

      <CardFooter className="flex-wrap gap-x-1 gap-y-1 px-2 sm:px-4">
        <Button
          variant="ghost"
          size="sm"
          aria-pressed={sideBySide}
          onClick={() => setSideBySide(!sideBySide)}
          className="h-9"
        >
          <ColumnsIcon />
          {sideBySide ? t.compare.hide : t.compare.show}
        </Button>
        <Button variant="ghost" size="sm" className="h-9" onClick={() => void copy()}>
          <CopyIcon />
          {t.results.copy}
        </Button>
        <span className="flex flex-wrap gap-1 sm:ml-auto">
          <SourceLink href={match.jwLink} name={t.results.openJw} reference={passage.reference} />
          <SourceLink href={match.wolLink} name={t.results.openWol} reference={passage.reference} />
        </span>
      </CardFooter>
    </Card>
  );

  async function copy() {
    const text = passage.verses.map((verse) => verse.text).join(' ');
    const source = match.jwLink ? `\n${match.jwLink}` : '';
    try {
      await navigator.clipboard.writeText(`${text}\n(${passage.reference})${source}`);
      toast.success(t.results.copied);
    } catch {
      toast.error(t.results.copyFailed);
    }
  }
}

function VerseRow({
  verse,
  marked,
  other,
}: {
  readonly verse: Verse;
  readonly marked: boolean;
  readonly other: React.ReactNode;
}) {
  const { t } = useLanguage();
  return (
    <li
      className={cn(
        'grid grid-cols-[1.75rem_minmax(0,1fr)] gap-x-2 rounded-lg px-2 py-1.5',
        marked &&
          "relative bg-highlight before:absolute before:inset-y-2 before:left-1 before:w-1 before:rounded-full before:bg-highlight-line before:content-['']",
      )}
    >
      <span className="pt-0.5 text-right font-sans text-xs/7 font-semibold text-verse-number tabular-nums select-none">
        {verse.number}
      </span>
      <div className={cn('grid gap-x-8 gap-y-1', other && 'md:grid-cols-2')}>
        <p className="max-w-[72ch] font-serif text-lg/8 wrap-anywhere">
          {marked && <span className="sr-only">{t.results.match}: </span>}
          {verse.text}
        </p>
        {other}
      </div>
    </li>
  );
}

function OtherText({
  text,
  state,
}: {
  readonly text: string | undefined;
  readonly state: 'loading' | 'loaded' | 'failed';
}) {
  const { other, t } = useLanguage();
  if (state === 'failed') return <span />;
  if (state === 'loading')
    return (
      <span aria-hidden="true" className="flex flex-col gap-2 py-1.5">
        <Skeleton className="h-4 w-full" />
        <Skeleton className="h-4 w-3/5" />
      </span>
    );
  if (text === undefined)
    return <p className="text-sm/8 text-muted-foreground italic">{t.compare.missingVerse}</p>;
  return (
    <p
      lang={other}
      className="max-w-[72ch] border-l-2 pl-3 font-serif text-lg/8 wrap-anywhere text-muted-foreground md:border-0 md:pl-0 md:text-foreground"
    >
      {text}
    </p>
  );
}

function SourceLink({
  href,
  name,
  reference,
}: {
  readonly href: string | null;
  readonly name: string;
  readonly reference: string;
}) {
  const { t } = useLanguage();
  if (!href) return null;
  return (
    <Button asChild variant="ghost" size="sm" className="h-9">
      <a
        href={href}
        target="_blank"
        rel="noopener noreferrer"
        aria-label={`${name}: ${reference} (${t.results.newTab})`}
      >
        {name}
        <ExternalLinkIcon className="text-muted-foreground" />
      </a>
    </Button>
  );
}
