import { qs, requestJSON, type Fetched } from '../lib/http';

/**
 * USGS — the floor beneath the soil.
 *
 * The Descent runs from the litter layer down through 81 cm of soil. This is
 * where it keeps going: real hypocentres, tens of kilometres down, under the
 * same coordinates. It is the only honest way to render "deep" on this page.
 *
 * The FDSN event service caps a query at 20,000 events and answers 429 when
 * rate-limited. Every query here is bounded by radius, magnitude and an
 * explicit limit, so the ceiling is never approached.
 */

const HOST = 'https://earthquake.usgs.gov/fdsnws/event/1/query';

/** USGS caches its own responses for 60 seconds; five minutes is unarguable. */
const TTL = 5 * 60 * 1000;

export interface SeismicEvent {
  id: string;
  magnitude: number | null;
  magnitudeType: string | null;
  place: string | null;
  time: number | null;
  /** Hypocentre depth in kilometres. */
  depthKm: number | null;
  latitude: number | null;
  longitude: number | null;
  /** "reviewed" once a person has checked it; "automatic" until then. */
  status: string | null;
  tsunami: boolean;
  significance: number | null;
  url: string | null;
  distanceKm: number | null;
}

export interface SeismicQuery {
  latitude: number;
  longitude: number;
  radiusKm: number;
  /** How far back to look. */
  days: number;
  minMagnitude: number;
  limit?: number;
}

interface WireFeature {
  id?: string;
  properties?: Record<string, unknown>;
  geometry?: { coordinates?: Array<number | null> };
}

interface WireResponse {
  metadata?: { count?: number };
  features?: WireFeature[];
}

const num = (value: unknown): number | null =>
  typeof value === 'number' && Number.isFinite(value) ? value : null;
const str = (value: unknown): string | null =>
  typeof value === 'string' && value.trim() !== '' ? value : null;

function haversineKm(aLat: number, aLon: number, bLat: number, bLon: number): number {
  const R = 6371;
  const toRad = (d: number) => (d * Math.PI) / 180;
  const dLat = toRad(bLat - aLat);
  const dLon = toRad(bLon - aLon);
  const h =
    Math.sin(dLat / 2) ** 2 +
    Math.cos(toRad(aLat)) * Math.cos(toRad(bLat)) * Math.sin(dLon / 2) ** 2;
  return 2 * R * Math.asin(Math.min(1, Math.sqrt(h)));
}

export async function fetchSeismicEvents(
  query: SeismicQuery,
  signal?: AbortSignal,
): Promise<Fetched<SeismicEvent[]>> {
  const lat = Number(query.latitude.toFixed(3));
  const lon = Number(query.longitude.toFixed(3));
  const limit = Math.min(query.limit ?? 60, 500);

  // Day-granular start time keeps the cache key stable across a session rather
  // than changing on every render.
  const start = new Date(Date.now() - query.days * 86_400_000).toISOString().slice(0, 10);

  const params = qs({
    format: 'geojson',
    latitude: lat,
    longitude: lon,
    maxradiuskm: query.radiusKm,
    starttime: start,
    minmagnitude: query.minMagnitude,
    orderby: 'time',
    limit,
  });

  const result = await requestJSON<WireResponse>({
    key: `usgs:events:${lat},${lon}:${query.radiusKm}:${query.days}:${query.minMagnitude}:${limit}`,
    url: `${HOST}?${params}`,
    proxyUrl: `/api/usgs/fdsnws/event/1/query?${params}`,
    ttlMs: TTL,
    source: 'USGS',
    signal,
  });

  const events: SeismicEvent[] = (result.data.features ?? []).map((feature) => {
    const props = feature.properties ?? {};
    // GeoJSON order is [longitude, latitude, depth_km].
    const coords = feature.geometry?.coordinates ?? [];
    const longitude = num(coords[0]);
    const latitude = num(coords[1]);

    return {
      id: feature.id ?? `${props['code'] ?? Math.random()}`,
      magnitude: num(props['mag']),
      magnitudeType: str(props['magType']),
      place: str(props['place']),
      time: num(props['time']),
      depthKm: num(coords[2]),
      latitude,
      longitude,
      status: str(props['status']),
      tsunami: num(props['tsunami']) === 1,
      significance: num(props['sig']),
      url: str(props['url']),
      distanceKm:
        latitude !== null && longitude !== null
          ? Math.round(haversineKm(lat, lon, latitude, longitude))
          : null,
    };
  });

  return { ...result, data: events };
}
