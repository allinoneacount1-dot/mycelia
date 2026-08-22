/**
 * The attribution registry.
 *
 * Every number Mycelia shows comes from one of these. This file is the single
 * place that records what each upstream is, what it costs, what it demands in
 * return, and where its limits are — so the Method page, the footer credits and
 * the README can never drift apart from each other.
 *
 * Terms below were verified against the linked pages. Where a fact could not be
 * confirmed it is marked as such rather than guessed.
 */

export interface DataSource {
  id: 'open-meteo' | 'gbif' | 'usgs';
  name: string;
  /** What we actually take from it. */
  provides: string;
  home: string;
  docs: string;
  /** Exact attribution string the licence requires, if any. */
  attribution: string;
  attributionUrl: string;
  licence: string;
  licenceUrl: string;
  keyRequired: false;
  /** Published limits, verbatim where they exist. */
  limits: string[];
  /** How this app stays well inside those limits. */
  restraint: string[];
  /** Honest caveats a maintainer needs to know. */
  caveats: string[];
}

export const SOURCES: readonly DataSource[] = [
  {
    id: 'open-meteo',
    name: 'Open-Meteo',
    provides:
      'Soil temperature at 0, 6, 18 and 54 cm; volumetric soil moisture across five depth bands; surface conditions; 14 days of rainfall history.',
    home: 'https://open-meteo.com/',
    docs: 'https://open-meteo.com/en/docs',
    attribution: 'Weather data by Open-Meteo.com',
    attributionUrl: 'https://open-meteo.com/',
    licence: 'CC BY 4.0',
    licenceUrl: 'https://open-meteo.com/en/licence',
    keyRequired: false,
    limits: [
      '600 calls per minute',
      '5,000 calls per hour',
      '10,000 calls per day',
      '300,000 calls per month',
    ],
    restraint: [
      'One request per location returns the entire soil column, the surface reading and the rainfall history together — there is no second call to assemble a view.',
      'Responses are cached for 15 minutes, which matches the model’s own hourly resolution. Re-reading the same place inside that window costs nothing.',
      'Concurrent components asking for the same location share one in-flight request.',
    ],
    caveats: [
      'The free tier is for non-commercial use and carries no uptime guarantee. Commercial deployment requires a paid plan and an API key.',
      'Soil variables are hourly-only. They are not available on the `current=` parameter, so Mycelia reads the hourly series and selects the hour containing "now".',
      'Values are model output — a reanalysis and forecast blend — not readings from a sensor buried at that spot.',
    ],
  },
  {
    id: 'gbif',
    name: 'GBIF',
    provides:
      'Occurrence records for kingdom Fungi: what was found near a location, when, by whom, and under which dataset and licence.',
    home: 'https://www.gbif.org/',
    docs: 'https://techdocs.gbif.org/en/openapi/',
    attribution: 'Occurrence data from GBIF and its publishing institutions',
    attributionUrl: 'https://www.gbif.org/citation-guidelines',
    licence: 'Per record — CC0, CC BY or CC BY-NC',
    licenceUrl: 'https://www.gbif.org/terms',
    keyRequired: false,
    limits: [
      'No published numeric quota. Requests may be rate-limited by server load, answered with HTTP 429.',
      'Page size is silently clamped to 300 records.',
      'offset + limit must stay below 100,000.',
    ],
    restraint: [
      'Results are cached for six hours. Occurrence records are historical, so a shorter window would buy nothing.',
      'Page size is pinned to a value the API will honour, so paging never silently returns fewer records than the interface promises.',
      'Paging beyond the offset ceiling is disabled in the interface rather than left to fail.',
    ],
    caveats: [
      'Licences vary per record, and CC BY-NC material appears in ordinary search results. Mycelia shows each record’s licence next to it and never re-hosts images.',
      'GBIF asks integrators to identify themselves via the User-Agent header. A browser cannot set that header, so this is only satisfiable through the bundled proxy.',
      'Records are observations people filed. Absence of records means nobody reported anything — not that nothing grows there.',
    ],
  },
  {
    id: 'usgs',
    name: 'USGS Earthquake Hazards Program',
    provides: 'Seismic events near a location: magnitude, hypocentre depth, time and review status.',
    home: 'https://earthquake.usgs.gov/',
    docs: 'https://earthquake.usgs.gov/fdsnws/event/1/',
    attribution: 'U.S. Geological Survey, Department of the Interior',
    attributionUrl: 'https://www.usgs.gov/information-policies-and-instructions/copyrights-and-credits',
    licence: 'U.S. Public Domain',
    licenceUrl: 'https://www.usgs.gov/information-policies-and-instructions/copyrights-and-credits',
    keyRequired: false,
    limits: [
      'A single query may return at most 20,000 events; exceeding that returns HTTP 400.',
      'Rate limits exist but are not published. Exceeding them returns HTTP 429.',
      'Responses are cached upstream for 60 seconds.',
    ],
    restraint: [
      'Cached for five minutes — well past the upstream’s own 60-second cache, so polling faster could not surface anything newer.',
      'Queries are bounded by radius, magnitude and an explicit result limit, so a request can never approach the 20,000 ceiling.',
    ],
    caveats: [
      'Recent events are automatic solutions and get revised. Mycelia shows the review status so an unreviewed magnitude is never presented as settled.',
      'Depth is the hypocentre in kilometres and is poorly constrained for small events far from stations.',
    ],
  },
] as const;

export const sourceById = (id: DataSource['id']): DataSource =>
  SOURCES.find((source) => source.id === id)!;
