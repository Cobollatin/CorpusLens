'use client';

import { useEffect, useState, type RefObject } from 'react';

/** Becomes true once the element is close to the visible part of the page, and stays true. */
export function useInView(element: RefObject<Element | null>, enabled: boolean): boolean {
  const [seen, setSeen] = useState(false);
  useEffect(() => {
    if (!enabled || seen || !element.current) return;
    const observer = new IntersectionObserver(
      ([entry]) => {
        if (entry?.isIntersecting) setSeen(true);
      },
      { rootMargin: '300px' },
    );
    observer.observe(element.current);
    return () => observer.disconnect();
  }, [element, enabled, seen]);
  return seen;
}
