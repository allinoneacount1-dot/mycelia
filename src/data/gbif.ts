import { qs, requestJSON, type Fetched } from '../lib/http';

/**
 * GBIF — what has actually been found in this ground.
 *
 * Every row is a record somebody filed: a specimen in a herbarium, a
 * photographed observation, a survey entry. Nothing here is generated. Where a
 * field is missing it is shown as missing, because "unknown collector" is a
 * real and common state in biodiversity data and papering over it would be a
 * lie about the archive.
 *
 * Two verified API constraints are enforced rather than discovered at runtime:
 *  • `limit` is silently clamped to 300 — we stay well under it.
 *  • `offset + limit` must stay below 100,000 — paging stops before that wall.
 */

const HOST = 'https://api.gbif.org/v1/occurrence/search';

/** Occurrence records are historical; six hours is already generous. */
const TTL = 6 * 60 * 60 * 1000;

/** GBIF's verified taxon key for kingdom Fungi. */
export const FUNGI_KINGDOM_KEY = 5;

export const PAGE_SIZE = 24;
/** The API 404s once offset + limit reaches 100,000. */
const MAX_OFFSET = 99_999 - PAGE_SIZE;

export interface OccurrenceMedia {
  type: string | null;
  format: string | null;
  identifier: string | null;
  references: string | null;
  license: string | null;
  rightsHolder: string | null;
  creator: string | null;
}

export interface Occurrence {
  key: number;
  scientificName: string | null;
  genus: string | null;
  family: string | null;
  order: string | null;
  taxonKey: number | null;
  eventDate: string | null;
  year: number | null;
  latitude: number | null;
  longitude: number | null;
  coordinateUncertaintyM: number | null;
  country: string | null;
  stateProvince: string | null;
  locality: string | null;
  recordedBy: string | null;
  basisOfRecord: string | null;
  datasetKey: string | null;
  /** Licence as GBIF reports it: a URL, not an SPDX identifier. */
  licence: string | null;
  media: OccurrenceMedia[];
  /** Distance from the query centre in km, computed locally. */
  distanceKm: number | null;
  gbifUrl: string;
}

export interface OccurrencePage {
  records: Occurrence[];
  /** Total matches upstream, which can far exceed what is reachable by paging. */
  total: number;
  offset: number;
  limit: number;
  endOfRecords: boolean;
  /** True when more matches exist but GBIF's offset ceiling blocks them. */
  cappedByApi: boolean;
}

export interface OccurrenceQuery {
  latitude: number;
  longitude: number;
  radiusKm: number;
  offset?: number;
  /** Free-text filter passed to GBIF's `q`. */
  search?: string;
  /** Restrict to records that carry a still image. */
  withImageOnly?: boolean;
  /** Inclusive lower bound on record year. */
  fromYear?: number;
}

interface WireResponse {
  offset: number;
  limit: number;
  endOfRecords: boolean;
  count: number;
  results?: Array<Record<string, unknown>>;
}

const str = (value: unknown): string | null =>
  typeof value === 'string' && value.trim() !== '' ? value : null;

const int = (value: unknown): number | null =>
  typeof value === 'number' && Number.isFinite(value) ? value : null;

/** Great-circle distance, km. */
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

function parseRecord(raw: Record<string, unknown>, centre: { lat: number; lon: number }): Occurrence {
  const latitude = int(raw['decimalLatitude']);
  const longitude = int(raw['decimalLongitude']);

  const mediaRaw = Array.isArray(raw['media']) ? (raw['media'] as Array<Record<string, unknown>>) : [];
  const media: OccurrenceMedia[] = mediaRaw
    .filter((item) => str(item['identifier']) !== null)
    .map((item) => ({
      type: str(item['type']),
      format: str(item['format']),
      identifier: str(item['identifier']),
      references: str(item['references']),
      license: str(item['license']),
      rightsHolder: str(item['rightsHolder']),
      creator: str(item['creator']),
    }));

  return {
    key: int(raw['key']) ?? 0,
    scientificName: str(raw['scientificName']),
    genus: str(raw['genus']),
    family: str(raw['family']),
    order: str(raw['order']),
    taxonKey: int(raw['taxonKey']),
    eventDate: str(raw['eventDate']),
    year: int(raw['year']),
    latitude,
    longitude,
    coordinateUncertaintyM: int(raw['coordinateUncertaintyInMeters']),
    country: str(raw['country']),
    stateProvince: str(raw['stateProvince']),
    locality: str(raw['locality']) ?? str(raw['verbatimLocality']),
    recordedBy: str(raw['recordedBy']),
    basisOfRecord: str(raw['basisOfRecord']),
    datasetKey: str(raw['datasetKey']),
    licence: str(raw['license']),
    media,
    distanceKm:
      latitude !== null && longitude !== null
        ? Math.round(haversineKm(centre.lat, centre.lon, latitude, longitude) * 10) / 10
        : null,
    gbifUrl: `https://www.gbif.org/occurrence/${int(raw['key']) ?? 0}`,
  };
}

export async function fetchOccurrences(
  query: OccurrenceQuery,
  signal?: AbortSignal,
): Promise<Fetched<OccurrencePage>> {
  const lat = Number(query.latitude.toFixed(3));
  const lon = Number(query.longitude.toFixed(3));
  const offset = Math.min(Math.max(0, query.offset ?? 0), MAX_OFFSET);

  const params = qs({
    kingdomKey: FUNGI_KINGDOM_KEY,
    hasCoordinate: true,
    hasGeospatialIssue: false,
    geoDistance: `${lat},${lon},${query.radiusKm}km`,
    limit: PAGE_SIZE,
    offset,
    q: query.search?.trim() || undefined,
    mediaType: query.withImageOnly ? 'StillImage' : undefined,
    year: query.fromYear ? `${query.fromYear},${new Date().getUTCFullYear()}` : undefined,
  });

  const key = `gbif:occ:${lat},${lon}:${query.radiusKm}:${offset}:${query.search?.trim().toLowerCase() ?? ''}:${query.withImageOnly ? 'img' : 'all'}:${query.fromYear ?? 'any'}`;

  const result = await requestJSON<WireResponse>({
    key,
    url: `${HOST}?${params}`,
    proxyUrl: `/api/gbif/v1/occurrence/search?${params}`,
    ttlMs: TTL,
    source: 'GBIF',
    signal,
  });

  const wire = result.data;
  const records = (wire.results ?? []).map((raw) => parseRecord(raw, { lat, lon }));

  return {
    ...result,
    data: {
      records,
      total: wire.count ?? records.length,
      offset: wire.offset ?? offset,
      limit: wire.limit ?? PAGE_SIZE,
      endOfRecords: wire.endOfRecords ?? true,
      cappedByApi: (wire.count ?? 0) > MAX_OFFSET,
    },
  };
}

export const canPageTo = (offset: number): boolean => offset >= 0 && offset <= MAX_OFFSET;

/** Human-readable licence label from GBIF's URL form. */
export function licenceLabel(url: string | null): string {
  if (!url) return 'Licence not stated';
  const match = /creativecommons\.org\/(?:licenses|publicdomain)\/([a-z-]+)/i.exec(url);
  if (!match) return 'See record';
  const slug = match[1]!.toLowerCase();
  if (slug === 'zero') return 'CC0';
  return `CC ${slug.toUpperCase()}`;
}

/** True for licences that forbid commercial reuse — surfaced next to the record. */
export const isNonCommercial = (url: string | null): boolean => /\/by-nc/i.test(url ?? '');
