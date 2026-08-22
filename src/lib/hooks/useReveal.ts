import { useEffect, useRef, useState } from 'react';

/**
 * One-shot reveal driven by IntersectionObserver.
 *
 * Deliberately one-shot: elements that re-animate every time they scroll back
 * into view are the single most common tell of decoration-for-its-own-sake.
 * Content also starts visible when IntersectionObserver is unavailable, so a
 * failure mode can never leave the page blank.
 */
export function useReveal<T extends HTMLElement>(options: { threshold?: number; rootMargin?: string } = {}) {
  const ref = useRef<T | null>(null);
  const [shown, setShown] = useState(false);

  useEffect(() => {
    const node = ref.current;
    if (!node) return;

    if (typeof IntersectionObserver === 'undefined') {
      setShown(true);
      return;
    }

    const observer = new IntersectionObserver(
      (entries) => {
        for (const entry of entries) {
          if (entry.isIntersecting) {
            setShown(true);
            observer.disconnect();
          }
        }
      },
      { threshold: options.threshold ?? 0.15, rootMargin: options.rootMargin ?? '0px 0px -8% 0px' },
    );

    observer.observe(node);
    return () => observer.disconnect();
  }, [options.threshold, options.rootMargin]);

  return { ref, shown };
}
