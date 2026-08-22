/**
 * A two-tier TTL cache: an in-memory Map backed by sessionStorage.
 *
 * Why both: memory survives route changes within a visit and costs nothing to
 * read; sessionStorage survives a reload, which is the common case when someone
 * is iterating on a location. Neither survives a new tab, which is correct —
 * this is live environmental data, not a document.
 *
 * sessionStorage is wrapped in try/catch throughout: it throws in private
 * browsing on some engines, and when the origin quota is exhausted. A storage
 * failure must never take the app down, so every failure degrades to
 * memory-only.
 */

const PREFIX = 'mycelia:v1:';
/** Entries larger than this are kept in memory but never persisted. */
const MAX_PERSIST_BYTES = 256_000;

export interface CacheEntry<T> {
  value: T;
  /** Epoch ms at which this entry stops being fresh. */
  expires: number;
  /** Epoch ms the entry was written. */
  stored: number;
}

const memory = new Map<string, CacheEntry<unknown>>();

let storage: Storage | null = null;
try {
  const probe = '__mycelia_probe__';
  window.sessionStorage.setItem(probe, '1');
  window.sessionStorage.removeItem(probe);
  storage = window.sessionStorage;
} catch {
  storage = null;
}

export function readCache<T>(key: string): CacheEntry<T> | null {
  const hit = memory.get(key) as CacheEntry<T> | undefined;
  if (hit) return hit;

  if (!storage) return null;
  try {
    const raw = storage.getItem(PREFIX + key);
    if (!raw) return null;
    const parsed = JSON.parse(raw) as CacheEntry<T>;
    if (typeof parsed?.expires !== 'number') return null;
    memory.set(key, parsed);
    return parsed;
  } catch {
    return null;
  }
}

export function writeCache<T>(key: string, value: T, ttlMs: number): void {
  const now = Date.now();
  const entry: CacheEntry<T> = { value, expires: now + ttlMs, stored: now };
  memory.set(key, entry);

  if (!storage) return;
  try {
    const serialised = JSON.stringify(entry);
    if (serialised.length > MAX_PERSIST_BYTES) return;
    storage.setItem(PREFIX + key, serialised);
  } catch {
    // Quota exceeded is the usual cause. Drop the oldest persisted entries and
    // give up quietly rather than retrying into the same wall.
    evictPersisted();
  }
}

export function isFresh(entry: CacheEntry<unknown> | null): boolean {
  return entry !== null && entry.expires > Date.now();
}

/** Removes the oldest half of this origin's persisted entries. */
function evictPersisted(): void {
  if (!storage) return;
  try {
    const keys: Array<{ key: string; stored: number }> = [];
    for (let i = 0; i < storage.length; i += 1) {
      const key = storage.key(i);
      if (!key?.startsWith(PREFIX)) continue;
      try {
        const parsed = JSON.parse(storage.getItem(key) ?? '{}') as CacheEntry<unknown>;
        keys.push({ key, stored: parsed.stored ?? 0 });
      } catch {
        keys.push({ key, stored: 0 });
      }
    }
    keys.sort((a, b) => a.stored - b.stored);
    for (const { key } of keys.slice(0, Math.ceil(keys.length / 2))) {
      storage.removeItem(key);
    }
  } catch {
    /* nothing further to try */
  }
}

/** Used by the "refresh" affordance so a manual retry genuinely re-fetches. */
export function invalidate(predicate: (key: string) => boolean): void {
  for (const key of [...memory.keys()]) {
    if (predicate(key)) memory.delete(key);
  }
  if (!storage) return;
  try {
    const doomed: string[] = [];
    for (let i = 0; i < storage.length; i += 1) {
      const key = storage.key(i);
      if (key?.startsWith(PREFIX) && predicate(key.slice(PREFIX.length))) doomed.push(key);
    }
    doomed.forEach((key) => storage?.removeItem(key));
  } catch {
    /* memory tier already cleared */
  }
}
