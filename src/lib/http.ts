import { isFresh, readCache, writeCache, type CacheEntry } from './cache';

/**
 * The single network path for the whole app.
 *
 * Design notes
 * ------------
 * • Direct-first. Every upstream used here is documented as keyless and
 *   browser-callable, so the fastest correct path is the browser talking to the
 *   API with no hop in between. That also means the app deploys as pure static
 *   files with no backend at all.
 *
 * • Proxy fallback. All three upstreams were verified to send
 *   `Access-Control-Allow-Origin: *`, but none of them documents that promise,
 *   and plenty of corporate networks block third-party API hosts outright.
 *   When a direct call fails at the transport layer — the failure mode both a
 *   CORS rejection and a blocked host produce — the same request is retried
 *   through the bundled proxy at `/api/*`. If no proxy is deployed that second
 *   attempt 404s quickly and the caller gets a real error state.
 *   Set VITE_FORCE_PROXY=true to reverse the order and always use the proxy.
 *
 * • One request per key. Concurrent callers asking for the same thing share a
 *   single in-flight promise, so mounting three components that need the same
 *   forecast costs one upstream call, not three.
 *
 * • Stale-while-error. If the network fails but a stale cached value exists,
 *   the stale value is returned and flagged, so the UI can show real data with
 *   an honest "last read at …" note instead of an empty error screen.
 */

export type ApiErrorKind =
  | 'network'
  | 'http'
  | 'rate-limit'
  | 'timeout'
  | 'parse'
  | 'aborted';

export class ApiError extends Error {
  readonly kind: ApiErrorKind;
  readonly status: number | undefined;
  readonly source: string;

  constructor(kind: ApiErrorKind, source: string, message: string, status?: number) {
    super(message);
    this.name = 'ApiError';
    this.kind = kind;
    this.source = source;
    this.status = status;
  }

  /** Copy written for a person, not a log file. */
  get humanMessage(): string {
    switch (this.kind) {
      case 'rate-limit':
        return `${this.source} is rate-limiting requests right now. It will recover on its own — try again shortly.`;
      case 'timeout':
        return `${this.source} did not answer in time.`;
      case 'network':
        return `Could not reach ${this.source}. This is usually a connection problem or a network that blocks the API host.`;
      case 'parse':
        return `${this.source} returned a response this app could not read.`;
      case 'http': {
        const status = this.status ?? 0;
        // 502/504 come from the bundled proxy when it cannot reach upstream —
        // the upstream did not reject anything, so do not say that it did.
        if (status === 502 || status === 504) {
          return `${this.source} could not be reached. Either the service is down or the network between here and it is.`;
        }
        if (status >= 500) return `${this.source} is having trouble on its side (HTTP ${status}).`;
        return `${this.source} rejected the request${status ? ` (HTTP ${status})` : ''}.`;
      }
      case 'aborted':
        return 'Request cancelled.';
    }
  }

  /** Whether a manual retry is worth offering. */
  get retryable(): boolean {
    return this.kind !== 'aborted' && !(this.kind === 'http' && (this.status ?? 0) < 500 && this.status !== 429);
  }
}

export interface Fetched<T> {
  data: T;
  /** True when the network failed and a previously cached value was used. */
  stale: boolean;
  /** Epoch ms this value was retrieved from the upstream. */
  retrievedAt: number;
}

export interface RequestSpec {
  /** Stable identity for caching and deduplication. */
  key: string;
  /** Absolute upstream URL. */
  url: string;
  /** Path on the bundled proxy, e.g. `/api/open-meteo/v1/forecast?…`. */
  proxyUrl?: string;
  /** How long the response stays fresh. */
  ttlMs: number;
  /** Label used in error copy. */
  source: string;
  signal?: AbortSignal;
  /** Total attempts per candidate URL. 1 disables retrying. */
  attempts?: number;
  timeoutMs?: number;
}

const FORCE_PROXY = import.meta.env.VITE_FORCE_PROXY === 'true';
const inFlight = new Map<string, Promise<Fetched<unknown>>>();

const sleep = (ms: number, signal?: AbortSignal) =>
  new Promise<void>((resolve, reject) => {
    if (signal?.aborted) return reject(new ApiError('aborted', '', 'aborted'));
    const id = setTimeout(resolve, ms);
    signal?.addEventListener('abort', () => { clearTimeout(id); reject(new ApiError('aborted', '', 'aborted')); }, { once: true });
  });

async function attemptOnce(url: string, source: string, timeoutMs: number, signal?: AbortSignal): Promise<unknown> {
  const controller = new AbortController();
  const timer = setTimeout(() => controller.abort(new DOMException('timeout', 'TimeoutError')), timeoutMs);
  const onOuterAbort = () => controller.abort(new DOMException('aborted', 'AbortError'));
  signal?.addEventListener('abort', onOuterAbort, { once: true });

  try {
    const response = await fetch(url, {
      signal: controller.signal,
      headers: { Accept: 'application/json' },
      // These upstreams are public and unauthenticated; never attach credentials.
      credentials: 'omit',
      referrerPolicy: 'strict-origin-when-cross-origin',
    });

    if (response.status === 429) {
      throw new ApiError('rate-limit', source, 'rate limited', 429);
    }
    if (!response.ok) {
      throw new ApiError('http', source, `HTTP ${response.status}`, response.status);
    }

    try {
      return await response.json();
    } catch {
      throw new ApiError('parse', source, 'invalid JSON');
    }
  } catch (error) {
    if (error instanceof ApiError) throw error;
    if (signal?.aborted) throw new ApiError('aborted', source, 'aborted');
    if (error instanceof DOMException && error.name === 'TimeoutError') {
      throw new ApiError('timeout', source, 'timed out');
    }
    if (error instanceof DOMException && error.name === 'AbortError') {
      throw new ApiError('aborted', source, 'aborted');
    }
    // A cross-origin rejection surfaces here as an opaque TypeError.
    throw new ApiError('network', source, error instanceof Error ? error.message : 'network error');
  } finally {
    clearTimeout(timer);
    signal?.removeEventListener('abort', onOuterAbort);
  }
}

async function attemptWithRetry(
  url: string,
  spec: Required<Pick<RequestSpec, 'source' | 'attempts' | 'timeoutMs'>> & { signal?: AbortSignal },
): Promise<unknown> {
  let lastError: ApiError | null = null;

  for (let attempt = 0; attempt < spec.attempts; attempt += 1) {
    try {
      return await attemptOnce(url, spec.source, spec.timeoutMs, spec.signal);
    } catch (error) {
      const apiError = error as ApiError;
      lastError = apiError;

      const worthRetrying =
        apiError.kind === 'timeout' ||
        apiError.kind === 'network' ||
        apiError.kind === 'rate-limit' ||
        (apiError.kind === 'http' && (apiError.status ?? 0) >= 500);

      if (!worthRetrying || attempt === spec.attempts - 1) break;

      // 400ms, 1200ms — with jitter so concurrent clients do not resynchronise.
      const backoff = 400 * 3 ** attempt + Math.random() * 250;
      await sleep(apiError.kind === 'rate-limit' ? backoff * 2 : backoff, spec.signal);
    }
  }

  throw lastError ?? new ApiError('network', spec.source, 'request failed');
}

export async function requestJSON<T>(spec: RequestSpec): Promise<Fetched<T>> {
  const cached = readCache<T>(spec.key);
  if (isFresh(cached)) {
    return { data: (cached as CacheEntry<T>).value, stale: false, retrievedAt: cached!.stored };
  }

  const existing = inFlight.get(spec.key);
  if (existing) return existing as Promise<Fetched<T>>;

  const attempts = spec.attempts ?? 3;
  const timeoutMs = spec.timeoutMs ?? 12_000;

  const candidates = (() => {
    const direct = spec.url;
    const proxy = spec.proxyUrl;
    if (!proxy) return [direct];
    return FORCE_PROXY ? [proxy, direct] : [direct, proxy];
  })();

  const run = (async (): Promise<Fetched<T>> => {
    let lastError: ApiError | null = null;

    for (let index = 0; index < candidates.length; index += 1) {
      const url = candidates[index]!;
      // Only the first candidate gets the full retry budget; the fallback is a
      // single quick attempt so a missing proxy does not stall the UI.
      const budget = index === 0 ? attempts : 1;
      try {
        const json = (await attemptWithRetry(url, {
          source: spec.source,
          attempts: budget,
          timeoutMs: index === 0 ? timeoutMs : 6_000,
          signal: spec.signal,
        })) as T;

        writeCache(spec.key, json, spec.ttlMs);
        return { data: json, stale: false, retrievedAt: Date.now() };
      } catch (error) {
        lastError = error as ApiError;
        if (lastError.kind === 'aborted') throw lastError;
        // Only a transport-level failure justifies trying the other route.
        if (lastError.kind !== 'network' && lastError.kind !== 'timeout') break;
      }
    }

    if (cached) {
      return { data: cached.value, stale: true, retrievedAt: cached.stored };
    }
    throw lastError ?? new ApiError('network', spec.source, 'request failed');
  })();

  inFlight.set(spec.key, run as Promise<Fetched<unknown>>);
  try {
    return await run;
  } finally {
    inFlight.delete(spec.key);
  }
}

/** Builds a query string, dropping undefined values. */
export function qs(params: Record<string, string | number | boolean | undefined>): string {
  const search = new URLSearchParams();
  for (const [key, value] of Object.entries(params)) {
    if (value === undefined) continue;
    search.set(key, String(value));
  }
  return search.toString();
}
