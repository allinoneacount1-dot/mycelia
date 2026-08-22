import { useCallback, useEffect, useState } from 'react';

export type MotionPreference = 'system' | 'on' | 'off';

const STORAGE_KEY = 'mycelia:motion';

function read(): MotionPreference {
  try {
    const stored = window.localStorage.getItem(STORAGE_KEY);
    return stored === 'on' || stored === 'off' ? stored : 'system';
  } catch {
    return 'system';
  }
}

/** Applies the preference to <html> so the CSS motion switch picks it up. */
function apply(preference: MotionPreference): void {
  const root = document.documentElement;
  if (preference === 'system') root.removeAttribute('data-motion');
  else root.setAttribute('data-motion', preference);
}

/**
 * The motion switch. `prefers-reduced-motion` is respected by default, and the
 * in-app toggle lets a visitor override it in either direction — some people
 * need reduced motion on a machine where the OS setting is not set, and some
 * want the full thing on a machine where it is.
 */
export function useMotionPreference() {
  const [preference, setPreference] = useState<MotionPreference>(() =>
    typeof window === 'undefined' ? 'system' : read(),
  );
  const [systemReduced, setSystemReduced] = useState(
    () => typeof window !== 'undefined' && window.matchMedia('(prefers-reduced-motion: reduce)').matches,
  );

  useEffect(() => {
    const media = window.matchMedia('(prefers-reduced-motion: reduce)');
    const onChange = () => setSystemReduced(media.matches);
    media.addEventListener('change', onChange);
    return () => media.removeEventListener('change', onChange);
  }, []);

  useEffect(() => {
    apply(preference);
    try {
      if (preference === 'system') window.localStorage.removeItem(STORAGE_KEY);
      else window.localStorage.setItem(STORAGE_KEY, preference);
    } catch {
      /* storage unavailable; the attribute is still applied for this visit */
    }
  }, [preference]);

  const reduced = preference === 'off' || (preference === 'system' && systemReduced);

  const cycle = useCallback(() => {
    setPreference((current) => (current === 'system' ? (systemReduced ? 'on' : 'off') : current === 'off' ? 'on' : 'system'));
  }, [systemReduced]);

  return { preference, setPreference, reduced, systemReduced, cycle };
}

/** Read-only variant for components that only need to branch on the result. */
export function useReducedMotion(): boolean {
  const [reduced, setReduced] = useState(() => {
    if (typeof window === 'undefined') return false;
    if (document.documentElement.dataset['motion'] === 'off') return true;
    if (document.documentElement.dataset['motion'] === 'on') return false;
    return window.matchMedia('(prefers-reduced-motion: reduce)').matches;
  });

  useEffect(() => {
    const media = window.matchMedia('(prefers-reduced-motion: reduce)');
    const evaluate = () => {
      const attribute = document.documentElement.dataset['motion'];
      if (attribute === 'off') return setReduced(true);
      if (attribute === 'on') return setReduced(false);
      setReduced(media.matches);
    };
    media.addEventListener('change', evaluate);
    const observer = new MutationObserver(evaluate);
    observer.observe(document.documentElement, { attributes: true, attributeFilter: ['data-motion'] });
    return () => {
      media.removeEventListener('change', evaluate);
      observer.disconnect();
    };
  }, []);

  return reduced;
}
