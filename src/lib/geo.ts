/**
 * Coordinate handling and first-run location selection.
 *
 * Mycelia deliberately does not reverse-geocode. Open-Meteo offers no reverse
 * endpoint; Nominatim's policy caps an entire application at one request per
 * second and forbids client-side interactive use; the keyless alternatives
 * could not be verified. Rather than take a dependency we cannot stand behind,
 * a location that came from the device is shown as what it actually is — a
 * coordinate, with the elevation and time zone the forecast returns for it.
 * Named places come from forward geocoding, where the name is the input.
 */

export interface GeoPoint {
  latitude: number;
  longitude: number;
  /** Display name, or null for a bare coordinate. */
  label: string | null;
  /** Secondary line: region, country. */
  detail: string | null;
  /** How this location was chosen — surfaced in the interface. */
  origin: 'search' | 'device' | 'timezone' | 'url' | 'reference';
}

export const isValidLatitude = (value: number): boolean => Number.isFinite(value) && value >= -90 && value <= 90;
export const isValidLongitude = (value: number): boolean => Number.isFinite(value) && value >= -180 && value <= 180;

/** 46.8021°N is easier to trust than 46.802100000001. */
export function formatCoordinate(value: number, axis: 'lat' | 'lon'): string {
  const hemisphere = axis === 'lat' ? (value >= 0 ? 'N' : 'S') : value >= 0 ? 'E' : 'W';
  return `${Math.abs(value).toFixed(4)}°${hemisphere}`;
}

export function formatPair(latitude: number, longitude: number): string {
  return `${formatCoordinate(latitude, 'lat')} ${formatCoordinate(longitude, 'lon')}`;
}

/**
 * Reference grounds. Real places, each chosen because something about its
 * ground is worth looking at — not a list of the world's biggest cities.
 */
export const REFERENCE_GROUNDS: readonly GeoPoint[] = [
  { latitude: 51.4, longitude: -0.3, label: 'Kew', detail: 'London, United Kingdom', origin: 'reference' },
  { latitude: 47.37, longitude: 8.55, label: 'Zürich', detail: 'Switzerland', origin: 'reference' },
  { latitude: 45.52, longitude: -122.68, label: 'Portland', detail: 'Oregon, United States', origin: 'reference' },
  { latitude: -6.21, longitude: 106.85, label: 'Jakarta', detail: 'Indonesia', origin: 'reference' },
  { latitude: 35.01, longitude: 135.77, label: 'Kyoto', detail: 'Japan', origin: 'reference' },
  { latitude: -41.29, longitude: 174.78, label: 'Wellington', detail: 'New Zealand', origin: 'reference' },
  { latitude: 60.17, longitude: 24.94, label: 'Helsinki', detail: 'Finland', origin: 'reference' },
  { latitude: -3.12, longitude: -60.02, label: 'Manaus', detail: 'Amazonas, Brazil', origin: 'reference' },
] as const;

/**
 * Approximate coordinates for common IANA time zones. Used only to pick a
 * sensible opening location before anyone has chosen one, and always labelled
 * in the interface as coming from the time zone rather than from the visitor.
 * No permission prompt, no network call, no tracking.
 */
const TIMEZONE_ANCHORS: Record<string, GeoPoint> = {
  'Asia/Jakarta': { latitude: -6.21, longitude: 106.85, label: 'Jakarta', detail: 'Indonesia', origin: 'timezone' },
  'Asia/Makassar': { latitude: -5.15, longitude: 119.43, label: 'Makassar', detail: 'Indonesia', origin: 'timezone' },
  'Asia/Singapore': { latitude: 1.35, longitude: 103.82, label: 'Singapore', detail: 'Singapore', origin: 'timezone' },
  'Asia/Kuala_Lumpur': { latitude: 3.14, longitude: 101.69, label: 'Kuala Lumpur', detail: 'Malaysia', origin: 'timezone' },
  'Asia/Bangkok': { latitude: 13.76, longitude: 100.5, label: 'Bangkok', detail: 'Thailand', origin: 'timezone' },
  'Asia/Manila': { latitude: 14.6, longitude: 120.98, label: 'Manila', detail: 'Philippines', origin: 'timezone' },
  'Asia/Tokyo': { latitude: 35.68, longitude: 139.69, label: 'Tokyo', detail: 'Japan', origin: 'timezone' },
  'Asia/Seoul': { latitude: 37.57, longitude: 126.98, label: 'Seoul', detail: 'South Korea', origin: 'timezone' },
  'Asia/Shanghai': { latitude: 31.23, longitude: 121.47, label: 'Shanghai', detail: 'China', origin: 'timezone' },
  'Asia/Hong_Kong': { latitude: 22.32, longitude: 114.17, label: 'Hong Kong', detail: 'Hong Kong SAR', origin: 'timezone' },
  'Asia/Kolkata': { latitude: 19.08, longitude: 72.88, label: 'Mumbai', detail: 'India', origin: 'timezone' },
  'Asia/Dubai': { latitude: 25.2, longitude: 55.27, label: 'Dubai', detail: 'United Arab Emirates', origin: 'timezone' },
  'Asia/Jerusalem': { latitude: 31.78, longitude: 35.22, label: 'Jerusalem', detail: 'Israel', origin: 'timezone' },
  'Europe/London': { latitude: 51.51, longitude: -0.13, label: 'London', detail: 'United Kingdom', origin: 'timezone' },
  'Europe/Dublin': { latitude: 53.35, longitude: -6.26, label: 'Dublin', detail: 'Ireland', origin: 'timezone' },
  'Europe/Paris': { latitude: 48.86, longitude: 2.35, label: 'Paris', detail: 'France', origin: 'timezone' },
  'Europe/Berlin': { latitude: 52.52, longitude: 13.41, label: 'Berlin', detail: 'Germany', origin: 'timezone' },
  'Europe/Madrid': { latitude: 40.42, longitude: -3.7, label: 'Madrid', detail: 'Spain', origin: 'timezone' },
  'Europe/Rome': { latitude: 41.9, longitude: 12.5, label: 'Rome', detail: 'Italy', origin: 'timezone' },
  'Europe/Amsterdam': { latitude: 52.37, longitude: 4.9, label: 'Amsterdam', detail: 'Netherlands', origin: 'timezone' },
  'Europe/Zurich': { latitude: 47.37, longitude: 8.55, label: 'Zürich', detail: 'Switzerland', origin: 'timezone' },
  'Europe/Stockholm': { latitude: 59.33, longitude: 18.07, label: 'Stockholm', detail: 'Sweden', origin: 'timezone' },
  'Europe/Oslo': { latitude: 59.91, longitude: 10.75, label: 'Oslo', detail: 'Norway', origin: 'timezone' },
  'Europe/Helsinki': { latitude: 60.17, longitude: 24.94, label: 'Helsinki', detail: 'Finland', origin: 'timezone' },
  'Europe/Warsaw': { latitude: 52.23, longitude: 21.01, label: 'Warsaw', detail: 'Poland', origin: 'timezone' },
  'Europe/Lisbon': { latitude: 38.72, longitude: -9.14, label: 'Lisbon', detail: 'Portugal', origin: 'timezone' },
  'Europe/Moscow': { latitude: 55.76, longitude: 37.62, label: 'Moscow', detail: 'Russia', origin: 'timezone' },
  'Europe/Istanbul': { latitude: 41.01, longitude: 28.98, label: 'Istanbul', detail: 'Türkiye', origin: 'timezone' },
  'America/New_York': { latitude: 40.71, longitude: -74.01, label: 'New York', detail: 'United States', origin: 'timezone' },
  'America/Toronto': { latitude: 43.65, longitude: -79.38, label: 'Toronto', detail: 'Canada', origin: 'timezone' },
  'America/Chicago': { latitude: 41.88, longitude: -87.63, label: 'Chicago', detail: 'United States', origin: 'timezone' },
  'America/Denver': { latitude: 39.74, longitude: -104.99, label: 'Denver', detail: 'United States', origin: 'timezone' },
  'America/Los_Angeles': { latitude: 34.05, longitude: -118.24, label: 'Los Angeles', detail: 'United States', origin: 'timezone' },
  'America/Vancouver': { latitude: 49.28, longitude: -123.12, label: 'Vancouver', detail: 'Canada', origin: 'timezone' },
  'America/Mexico_City': { latitude: 19.43, longitude: -99.13, label: 'Mexico City', detail: 'Mexico', origin: 'timezone' },
  'America/Bogota': { latitude: 4.71, longitude: -74.07, label: 'Bogotá', detail: 'Colombia', origin: 'timezone' },
  'America/Lima': { latitude: -12.05, longitude: -77.04, label: 'Lima', detail: 'Peru', origin: 'timezone' },
  'America/Sao_Paulo': { latitude: -23.55, longitude: -46.63, label: 'São Paulo', detail: 'Brazil', origin: 'timezone' },
  'America/Argentina/Buenos_Aires': { latitude: -34.6, longitude: -58.38, label: 'Buenos Aires', detail: 'Argentina', origin: 'timezone' },
  'America/Santiago': { latitude: -33.45, longitude: -70.67, label: 'Santiago', detail: 'Chile', origin: 'timezone' },
  'Africa/Lagos': { latitude: 6.52, longitude: 3.38, label: 'Lagos', detail: 'Nigeria', origin: 'timezone' },
  'Africa/Nairobi': { latitude: -1.29, longitude: 36.82, label: 'Nairobi', detail: 'Kenya', origin: 'timezone' },
  'Africa/Cairo': { latitude: 30.04, longitude: 31.24, label: 'Cairo', detail: 'Egypt', origin: 'timezone' },
  'Africa/Johannesburg': { latitude: -26.2, longitude: 28.05, label: 'Johannesburg', detail: 'South Africa', origin: 'timezone' },
  'Australia/Sydney': { latitude: -33.87, longitude: 151.21, label: 'Sydney', detail: 'Australia', origin: 'timezone' },
  'Australia/Melbourne': { latitude: -37.81, longitude: 144.96, label: 'Melbourne', detail: 'Australia', origin: 'timezone' },
  'Australia/Perth': { latitude: -31.95, longitude: 115.86, label: 'Perth', detail: 'Australia', origin: 'timezone' },
  'Pacific/Auckland': { latitude: -36.85, longitude: 174.76, label: 'Auckland', detail: 'New Zealand', origin: 'timezone' },
};

/** Opening location when nothing has been chosen yet. Never a network call. */
export function inferOpeningGround(): GeoPoint {
  try {
    const zone = Intl.DateTimeFormat().resolvedOptions().timeZone;
    const anchor = zone ? TIMEZONE_ANCHORS[zone] : undefined;
    if (anchor) return { ...anchor };
  } catch {
    /* fall through to the reference ground */
  }
  return { ...REFERENCE_GROUNDS[0]!, origin: 'reference' };
}

export type GeolocationFailure =
  | { kind: 'unsupported' }
  | { kind: 'denied' }
  | { kind: 'unavailable' }
  | { kind: 'timeout' };

export function describeGeolocationFailure(failure: GeolocationFailure): string {
  switch (failure.kind) {
    case 'unsupported':
      return 'This browser does not offer location access.';
    case 'denied':
      return 'Location access was declined. Search for a place instead — the result is identical.';
    case 'unavailable':
      return 'Your device could not determine a position right now.';
    case 'timeout':
      return 'Locating took too long. Search for a place instead.';
  }
}

/** Wraps the callback geolocation API, and never resolves to a fabricated value. */
export function requestDeviceLocation(): Promise<GeoPoint> {
  return new Promise((resolve, reject) => {
    if (typeof navigator === 'undefined' || !navigator.geolocation) {
      reject({ kind: 'unsupported' } satisfies GeolocationFailure);
      return;
    }

    navigator.geolocation.getCurrentPosition(
      (position) => {
        resolve({
          latitude: Number(position.coords.latitude.toFixed(4)),
          longitude: Number(position.coords.longitude.toFixed(4)),
          label: null,
          detail: null,
          origin: 'device',
        });
      },
      (error) => {
        if (error.code === error.PERMISSION_DENIED) reject({ kind: 'denied' } satisfies GeolocationFailure);
        else if (error.code === error.TIMEOUT) reject({ kind: 'timeout' } satisfies GeolocationFailure);
        else reject({ kind: 'unavailable' } satisfies GeolocationFailure);
      },
      { enableHighAccuracy: false, timeout: 10_000, maximumAge: 5 * 60 * 1000 },
    );
  });
}
