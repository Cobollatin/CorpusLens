'use client';

import { useEffect, useState } from 'react';
import { CircleAlertIcon, RotateCwIcon } from 'lucide-react';

import { Alert, AlertDescription, AlertTitle } from '@/components/ui/alert';
import { Button } from '@/components/ui/button';
import type { SearchFailure } from '@/domain/search';
import type { Dictionary } from '@/i18n/dictionary';
import { useLanguage } from '@/i18n/language-context';

export function SearchFailureAlert({
  failure,
  onRetry,
}: {
  readonly failure: SearchFailure;
  readonly onRetry?: () => void;
}) {
  const { t } = useLanguage();
  const wait = failure.kind === 'rate-limit' ? (failure.retryAfterSeconds ?? 0) : 0;
  const secondsLeft = useCountdown(wait);
  return (
    <Alert variant="destructive">
      <CircleAlertIcon />
      {/* The number is read out once. A new alert each second would talk over everything else. */}
      <AlertTitle className="line-clamp-none leading-relaxed">{messageFor(failure, t)}</AlertTitle>
      {onRetry && failure.kind !== 'invalid-query' && (
        <AlertDescription className="mt-2">
          <Button
            variant="outline"
            size="sm"
            className="text-foreground"
            disabled={secondsLeft > 0}
            onClick={onRetry}
          >
            <RotateCwIcon />
            {t.errors.retry}
            {secondsLeft > 0 && (
              <span aria-hidden="true" className="tabular-nums">
                ({secondsLeft})
              </span>
            )}
          </Button>
        </AlertDescription>
      )}
    </Alert>
  );
}

function messageFor(failure: SearchFailure, { errors }: Dictionary): string {
  switch (failure.kind) {
    case 'invalid-query':
      return errors.invalidQuery;
    case 'network':
      return errors.network;
    case 'rate-limit':
      return failure.retryAfterSeconds === null
        ? errors.rateLimit
        : errors.rateLimitSeconds(failure.retryAfterSeconds);
    case 'not-found':
    case 'unavailable':
      return errors.unavailable;
  }
}

function useCountdown(seconds: number): number {
  const [left, setLeft] = useState(seconds);
  useEffect(() => {
    const end = Date.now() + seconds * 1000;
    const timer = setInterval(() => {
      const next = Math.max(0, Math.ceil((end - Date.now()) / 1000));
      setLeft(next);
      if (next === 0) clearInterval(timer);
    }, 250);
    return () => clearInterval(timer);
  }, [seconds]);
  return left;
}
