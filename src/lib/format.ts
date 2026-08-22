/** Presentation helpers. Every one of them handles null, because the data does. */

export const DASH = '—';

export function decimal(value: number | null | undefined, places = 1, suffix = ''): string {
  if (value === null || value === undefined || !Number.isFinite(value)) return DASH;
  return `${value.toFixed(places)}${suffix}`;
}

export function integer(value: number | null | undefined, suffix = ''): string {
  if (value === null || value === undefined || !Number.isFinite(value)) return DASH;
  return `${Math.round(value).toLocaleString('en-GB')}${suffix}`;
}

export function percent(value: number | null | undefined, places = 0): string {
  if (value === null || value === undefined || !Number.isFinite(value)) return DASH;
  return `${value.toFixed(places)}%`;
}

/** Volumetric water content is easier to read as a percentage of volume. */
export function volumetric(value: number | null | undefined): string {
  if (value === null || value === undefined || !Number.isFinite(value)) return DASH;
  return `${(value * 100).toFixed(1)}%`;
}

export function celsius(value: number | null | undefined, places = 1): string {
  if (value === null || value === undefined || !Number.isFinite(value)) return DASH;
  return `${value.toFixed(places)}°C`;
}

/** "3 hours ago", "just now". Coarse on purpose — false precision is noise. */
export function relativeTime(epochMs: number | null | undefined): string {
  if (epochMs === null || epochMs === undefined || !Number.isFinite(epochMs)) return DASH;
  const seconds = Math.round((Date.now() - epochMs) / 1000);
  if (seconds < 45) return 'just now';

  const units: Array<[Intl.RelativeTimeFormatUnit, number]> = [
    ['year', 31_536_000],
    ['month', 2_592_000],
    ['week', 604_800],
    ['day', 86_400],
    ['hour', 3600],
    ['minute', 60],
  ];
  const formatter = new Intl.RelativeTimeFormat('en-GB', { numeric: 'auto' });
  for (const [unit, size] of units) {
    if (Math.abs(seconds) >= size) return formatter.format(-Math.round(seconds / size), unit);
  }
  return formatter.format(-seconds, 'second');
}

export function absoluteTime(epochMs: number | null | undefined, timeZone?: string): string {
  if (epochMs === null || epochMs === undefined || !Number.isFinite(epochMs)) return DASH;
  try {
    return new Intl.DateTimeFormat('en-GB', {
      dateStyle: 'medium',
      timeStyle: 'short',
      ...(timeZone ? { timeZone } : {}),
    }).format(new Date(epochMs));
  } catch {
    return new Date(epochMs).toISOString().replace('T', ' ').slice(0, 16);
  }
}

/** GBIF event dates arrive in many shapes, including ranges and bare years. */
export function eventDate(raw: string | null, fallbackYear: number | null): string {
  if (!raw) return fallbackYear ? String(fallbackYear) : DASH;
  const first = raw.split('/')[0]!;
  const parsed = Date.parse(first);
  if (Number.isNaN(parsed)) return fallbackYear ? String(fallbackYear) : raw;
  const hasTime = first.includes('T') && !first.endsWith('T00:00:00');
  try {
    return new Intl.DateTimeFormat('en-GB', {
      dateStyle: 'medium',
      ...(hasTime ? { timeStyle: 'short' } : {}),
      timeZone: 'UTC',
    }).format(new Date(parsed));
  } catch {
    return first;
  }
}

/** "SPECIMEN_PRESERVED" reads badly; "Preserved specimen" does not. */
export function humanise(value: string | null): string {
  if (!value) return DASH;
  const lower = value.replace(/_/g, ' ').toLowerCase();
  return lower.charAt(0).toUpperCase() + lower.slice(1);
}

export function truncate(value: string, max: number): string {
  return value.length <= max ? value : `${value.slice(0, max - 1).trimEnd()}…`;
}
