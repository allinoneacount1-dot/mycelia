import { useCallback, useEffect, useId, useRef, useState } from 'react';
import { searchPlaces, type Place } from '../data/openMeteo';
import {
  describeGeolocationFailure,
  formatPair,
  isValidLatitude,
  isValidLongitude,
  REFERENCE_GROUNDS,
  requestDeviceLocation,
  type GeolocationFailure,
  type GeoPoint,
} from '../lib/geo';
import { useGround } from '../state/LocationContext';
import { ApiError } from '../lib/http';
import { cn } from '../lib/cn';
import { Icon } from './Icon';
import { Modal } from './Modal';

/**
 * Choosing the ground.
 *
 * Three ways in, because each fails differently: search by name (needs the
 * network), ask the device (needs a permission the visitor may refuse), or pick
 * a reference ground (always works). Whichever path is taken, the interface
 * records where the coordinate came from and says so — a position from a time
 * zone is never presented as though someone chose it.
 *
 * The listbox follows the ARIA combobox pattern: arrow keys move a virtual
 * cursor via aria-activedescendant while focus stays in the text field, which
 * is what screen readers expect and what keyboard users can actually drive.
 */

type Status =
  | { kind: 'idle' }
  | { kind: 'searching' }
  | { kind: 'error'; message: string }
  | { kind: 'located' };

export function GroundPicker({ open, onClose }: { open: boolean; onClose: () => void }) {
  const { setGround } = useGround();
  const [query, setQuery] = useState('');
  const [results, setResults] = useState<Place[] | null>(null);
  const [cursor, setCursor] = useState(-1);
  const [status, setStatus] = useState<Status>({ kind: 'idle' });
  const [locating, setLocating] = useState(false);

  const listId = useId();
  const inputRef = useRef<HTMLInputElement | null>(null);
  const abortRef = useRef<AbortController | null>(null);

  useEffect(() => {
    if (!open) return;
    // <dialog> focuses the first focusable child; we want the search field.
    const timer = window.setTimeout(() => inputRef.current?.focus(), 30);
    return () => window.clearTimeout(timer);
  }, [open]);

  useEffect(() => {
    if (!open) {
      setQuery('');
      setResults(null);
      setCursor(-1);
      setStatus({ kind: 'idle' });
    }
  }, [open]);

  // Debounced search. Two characters is the floor — one character matches
  // thousands of places and wastes an upstream call on noise.
  useEffect(() => {
    const trimmed = query.trim();
    abortRef.current?.abort();

    if (trimmed.length < 2) {
      setResults(null);
      setStatus({ kind: 'idle' });
      return;
    }

    const controller = new AbortController();
    abortRef.current = controller;
    setStatus({ kind: 'searching' });

    const timer = window.setTimeout(() => {
      searchPlaces(trimmed, controller.signal)
        .then((result) => {
          if (controller.signal.aborted) return;
          setResults(result.data);
          setCursor(result.data.length > 0 ? 0 : -1);
          setStatus({ kind: 'idle' });
        })
        .catch((error: unknown) => {
          if (controller.signal.aborted) return;
          const apiError = error as ApiError;
          if (apiError?.kind === 'aborted') return;
          setResults([]);
          setStatus({
            kind: 'error',
            message: apiError instanceof ApiError ? apiError.humanMessage : 'Search failed.',
          });
        });
    }, 280);

    return () => {
      window.clearTimeout(timer);
      controller.abort();
    };
  }, [query]);

  const choose = useCallback(
    (point: GeoPoint) => {
      setGround(point);
      onClose();
    },
    [setGround, onClose],
  );

  const choosePlace = useCallback(
    (place: Place) => {
      choose({
        latitude: place.latitude,
        longitude: place.longitude,
        label: place.name,
        detail: [place.admin1, place.country].filter(Boolean).join(', ') || null,
        origin: 'search',
      });
    },
    [choose],
  );

  const locate = useCallback(() => {
    setLocating(true);
    setStatus({ kind: 'idle' });
    requestDeviceLocation()
      .then((point) => {
        setStatus({ kind: 'located' });
        choose(point);
      })
      .catch((failure: GeolocationFailure) => {
        setStatus({ kind: 'error', message: describeGeolocationFailure(failure) });
      })
      .finally(() => setLocating(false));
  }, [choose]);

  /** Lets someone paste "51.4, -0.3" straight in. */
  const coordinateMatch = (() => {
    const match = /^\s*(-?\d{1,3}(?:\.\d+)?)\s*[, ]\s*(-?\d{1,3}(?:\.\d+)?)\s*$/.exec(query);
    if (!match) return null;
    const latitude = Number(match[1]);
    const longitude = Number(match[2]);
    if (!isValidLatitude(latitude) || !isValidLongitude(longitude)) return null;
    return { latitude, longitude };
  })();

  const onKeyDown = (event: React.KeyboardEvent<HTMLInputElement>) => {
    const list = results ?? [];
    if (event.key === 'ArrowDown') {
      event.preventDefault();
      setCursor((current) => (list.length === 0 ? -1 : (current + 1) % list.length));
    } else if (event.key === 'ArrowUp') {
      event.preventDefault();
      setCursor((current) => (list.length === 0 ? -1 : (current - 1 + list.length) % list.length));
    } else if (event.key === 'Enter') {
      event.preventDefault();
      if (coordinateMatch) {
        choose({ ...coordinateMatch, label: null, detail: null, origin: 'search' });
      } else if (cursor >= 0 && list[cursor]) {
        choosePlace(list[cursor]!);
      }
    }
  };

  return (
    <Modal open={open} onClose={onClose} title="Choose ground" description="Search for a place, use your device position, or pick a reference ground.">
      <div className="flex flex-col">
        <div className="border-b border-line p-4">
          <label htmlFor={`${listId}-input`} className="label mb-2 block">
            Search a place, or paste coordinates
          </label>
          <div className="relative">
            <Icon name="search" size={15} className="pointer-events-none absolute left-3 top-1/2 -translate-y-1/2 text-ink-4" />
            <input
              id={`${listId}-input`}
              ref={inputRef}
              type="text"
              className="field pl-9"
              placeholder="Kew, Kyoto, 51.4 -0.3…"
              value={query}
              onChange={(event) => setQuery(event.target.value)}
              onKeyDown={onKeyDown}
              role="combobox"
              aria-expanded={(results?.length ?? 0) > 0}
              aria-controls={listId}
              aria-autocomplete="list"
              aria-activedescendant={cursor >= 0 && results?.[cursor] ? `${listId}-${results[cursor]!.id}` : undefined}
              autoComplete="off"
              spellCheck={false}
            />
          </div>

          <div className="mt-3 flex flex-wrap items-center gap-2">
            <button type="button" className="btn btn--sm" onClick={locate} disabled={locating}>
              <Icon name="locate" size={13} />
              {locating ? 'Locating…' : 'Use my position'}
            </button>
            {coordinateMatch ? (
              <button
                type="button"
                className="btn btn--sm btn--primary"
                onClick={() => choose({ ...coordinateMatch, label: null, detail: null, origin: 'search' })}
              >
                Go to {formatPair(coordinateMatch.latitude, coordinateMatch.longitude)}
              </button>
            ) : null}
          </div>

          <p className="mt-2 text-2xs text-ink-4" role="status" aria-live="polite">
            {status.kind === 'error'
              ? status.message
              : status.kind === 'searching'
                ? 'Searching…'
                : results?.length === 0 && query.trim().length >= 2 && !coordinateMatch
                  ? `No place matches “${query.trim()}”.`
                  : 'Your position is used to look up ground data and is never sent anywhere but the weather API.'}
          </p>
        </div>

        <div className="max-h-[46vh] overflow-y-auto">
          {results && results.length > 0 ? (
            <ul id={listId} role="listbox" aria-label="Search results" className="divide-y divide-line-faint">
              {results.map((place, index) => (
                <li key={place.id} id={`${listId}-${place.id}`} role="option" aria-selected={cursor === index}>
                  <button
                    type="button"
                    onClick={() => choosePlace(place)}
                    onMouseEnter={() => setCursor(index)}
                    className={cn(
                      'flex w-full items-baseline justify-between gap-3 px-4 py-2.5 text-left transition-colors',
                      cursor === index ? 'bg-lumin/10' : 'hover:bg-ground-2',
                    )}
                  >
                    <span className="min-w-0">
                      <span className="block truncate text-sm text-ink">{place.name}</span>
                      <span className="block truncate text-2xs text-ink-4">
                        {[place.admin1, place.country].filter(Boolean).join(', ') || 'Location'}
                      </span>
                    </span>
                    <span data-num className="shrink-0 font-mono text-3xs text-ink-4">
                      {formatPair(place.latitude, place.longitude)}
                    </span>
                  </button>
                </li>
              ))}
            </ul>
          ) : (
            <div className="p-4">
              <p className="label mb-2.5">Reference grounds</p>
              <ul className="grid grid-cols-2 gap-1.5">
                {REFERENCE_GROUNDS.map((point) => (
                  <li key={`${point.latitude},${point.longitude}`}>
                    <button
                      type="button"
                      onClick={() => choose({ ...point })}
                      className="w-full border border-line px-2.5 py-2 text-left transition-colors hover:border-lumin-dim hover:bg-lumin/[0.06]"
                    >
                      <span className="block truncate text-sm text-ink">{point.label}</span>
                      <span className="block truncate text-2xs text-ink-4">{point.detail}</span>
                    </button>
                  </li>
                ))}
              </ul>
            </div>
          )}
        </div>
      </div>
    </Modal>
  );
}
