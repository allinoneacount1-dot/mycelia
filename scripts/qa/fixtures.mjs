/**
 * QA fixtures.
 *
 * Hand-built to match the API contracts exactly as verified against the live
 * services and their documentation — field names, units, array ordering, and
 * the awkward parts (Open-Meteo omits empty fields and drops `results`
 * entirely when nothing matches; GBIF reports licences as URLs; USGS puts
 * depth in the third GeoJSON coordinate).
 *
 * These exist so the interface can be exercised offline, including the states
 * that are hard to reach on demand: an empty archive, a rate-limited source, a
 * partial soil column. They are a test harness only — nothing here ships.
 */

const HOURS_PAST = 14 * 24;
const HOURS_AHEAD = 7 * 24;

function pad(value) {
  return String(value).padStart(2, '0');
}

/** Local wall-clock stamps, exactly as Open-Meteo emits with timezone=auto. */
function hourlyTimes(offsetSeconds) {
  const times = [];
  const nowLocal = new Date(Date.now() + offsetSeconds * 1000);
  const start = new Date(nowLocal);
  start.setUTCHours(0, 0, 0, 0);
  start.setUTCDate(start.getUTCDate() - 14);

  for (let i = 0; i < HOURS_PAST + HOURS_AHEAD + 24; i += 1) {
    const t = new Date(start.getTime() + i * 3_600_000);
    times.push(
      `${t.getUTCFullYear()}-${pad(t.getUTCMonth() + 1)}-${pad(t.getUTCDate())}T${pad(t.getUTCHours())}:00`,
    );
  }
  return times;
}

function dailyDates(offsetSeconds) {
  const dates = [];
  const nowLocal = new Date(Date.now() + offsetSeconds * 1000);
  const start = new Date(nowLocal);
  start.setUTCHours(0, 0, 0, 0);
  start.setUTCDate(start.getUTCDate() - 14);
  for (let i = 0; i < 21; i += 1) {
    const t = new Date(start.getTime() + i * 86_400_000);
    dates.push(`${t.getUTCFullYear()}-${pad(t.getUTCMonth() + 1)}-${pad(t.getUTCDate())}`);
  }
  return dates;
}

/**
 * @param {{ variant?: 'nominal' | 'dry' | 'partial' }} options
 */
export function openMeteoForecast(options = {}) {
  const variant = options.variant ?? 'nominal';
  const offsetSeconds = 3600;
  const times = hourlyTimes(offsetSeconds);
  const dates = dailyDates(offsetSeconds);

  const wave = (i, amp, mid, period = 24, phase = 0) =>
    Math.round((mid + amp * Math.sin(((i + phase) / period) * Math.PI * 2)) * 100) / 100;

  const moistureBase = variant === 'dry' ? 0.06 : 0.31;
  const tempBase = variant === 'dry' ? 29 : 13.5;

  const series = (fn) => times.map((_, i) => fn(i));

  const hourly = {
    time: times,
    soil_temperature_0cm: series((i) => wave(i, 4.5, tempBase, 24, -6)),
    soil_temperature_6cm: series((i) => wave(i, 2.4, tempBase - 0.4, 24, -9)),
    soil_temperature_18cm: series((i) => wave(i, 1.1, tempBase - 0.9, 24, -13)),
    soil_temperature_54cm: series((i) => wave(i, 0.4, tempBase - 1.6, 24, -18)),
    soil_moisture_0_to_1cm: series((i) => Math.max(0.01, wave(i, 0.05, moistureBase, 26, 3))),
    soil_moisture_1_to_3cm: series((i) => Math.max(0.01, wave(i, 0.04, moistureBase + 0.01, 30, 5))),
    soil_moisture_3_to_9cm: series((i) => Math.max(0.01, wave(i, 0.03, moistureBase + 0.02, 38, 7))),
    soil_moisture_9_to_27cm: series((i) => Math.max(0.01, wave(i, 0.02, moistureBase + 0.04, 60, 11))),
    soil_moisture_27_to_81cm: series((i) => Math.max(0.01, wave(i, 0.01, moistureBase + 0.06, 90, 17))),
    temperature_2m: series((i) => wave(i, 6, tempBase + 1.5, 24, -6)),
    relative_humidity_2m: series((i) => Math.round(wave(i, 14, variant === 'dry' ? 38 : 78, 24, 6))),
    precipitation: series((i) => (i % 37 === 0 ? 1.4 : 0)),
  };

  // "Partial" models a real and common failure: the deepest bands come back
  // null while the shallow ones are fine.
  if (variant === 'partial') {
    hourly.soil_moisture_9_to_27cm = times.map(() => null);
    hourly.soil_moisture_27_to_81cm = times.map(() => null);
    hourly.soil_temperature_54cm = times.map(() => null);
  }

  return {
    latitude: 51.4,
    longitude: -0.3,
    generationtime_ms: 0.62,
    utc_offset_seconds: offsetSeconds,
    timezone: 'Europe/London',
    timezone_abbreviation: 'BST',
    elevation: 12,
    current_units: { temperature_2m: '°C', relative_humidity_2m: '%', precipitation: 'mm' },
    current: {
      time: times[HOURS_PAST],
      interval: 900,
      temperature_2m: variant === 'dry' ? 31.2 : 15.4,
      apparent_temperature: variant === 'dry' ? 33.8 : 14.1,
      relative_humidity_2m: variant === 'dry' ? 31 : 84,
      precipitation: 0,
      weather_code: variant === 'dry' ? 0 : 61,
      cloud_cover: variant === 'dry' ? 4 : 88,
      wind_speed_10m: 11.3,
      pressure_msl: 1008.4,
      is_day: 1,
    },
    hourly_units: {
      soil_temperature_0cm: '°C',
      soil_moisture_0_to_1cm: 'm³/m³',
    },
    hourly,
    daily_units: { precipitation_sum: 'mm' },
    daily: {
      time: dates,
      precipitation_sum: dates.map((_, i) =>
        variant === 'dry' ? (i === 3 ? 0.4 : 0) : Math.round(Math.max(0, Math.sin(i / 2.2) * 7 + (i % 5 === 0 ? 5 : 0)) * 10) / 10,
      ),
      temperature_2m_max: dates.map((_, i) => wave(i, 3, tempBase + 6, 7)),
      temperature_2m_min: dates.map((_, i) => wave(i, 3, tempBase - 2, 7)),
    },
  };
}

export function openMeteoGeocoding(query = 'kew') {
  if (query.toLowerCase().includes('zzz')) return { generationtime_ms: 0.2 }; // no `results` key at all
  return {
    results: [
      // Note: no `admin2`, no `population` — Open-Meteo omits empty fields.
      { id: 2647893, name: 'Kew', latitude: 51.48, longitude: -0.29, elevation: 8, feature_code: 'PPL', country_code: 'GB', timezone: 'Europe/London', country: 'United Kingdom', admin1: 'England' },
      { id: 6619470, name: 'Kew Gardens', latitude: 51.47, longitude: -0.295, elevation: 6, feature_code: 'PRK', country_code: 'GB', timezone: 'Europe/London', country: 'United Kingdom', admin1: 'England', population: 0 },
      { id: 5126821, name: 'Kew Gardens', latitude: 40.71, longitude: -73.83, elevation: 25, feature_code: 'PPLX', country_code: 'US', timezone: 'America/New_York', country: 'United States', admin1: 'New York' },
    ],
    generationtime_ms: 0.41,
  };
}

const GENERA = ['Amanita', 'Russula', 'Mycena', 'Pleurotus', 'Trametes', 'Xylaria', 'Ganoderma', 'Hygrocybe'];
const SPECIES = ['muscaria', 'ochroleuca', 'galericulata', 'ostreatus', 'versicolor', 'hypoxylon', 'applanatum', 'conica'];
const FAMILIES = ['Amanitaceae', 'Russulaceae', 'Mycenaceae', 'Pleurotaceae', 'Polyporaceae', 'Xylariaceae', 'Ganodermataceae', 'Hygrophoraceae'];
const LICENCES = [
  'http://creativecommons.org/publicdomain/zero/1.0/legalcode',
  'http://creativecommons.org/licenses/by/4.0/legalcode',
  'http://creativecommons.org/licenses/by-nc/4.0/legalcode',
];

export function gbifOccurrences({ offset = 0, limit = 24, empty = false, total = 1483 } = {}) {
  if (empty) return { offset, limit, endOfRecords: true, count: 0, results: [] };

  const results = Array.from({ length: limit }, (_, i) => {
    const n = offset + i;
    const g = n % GENERA.length;
    const hasMedia = n % 3 !== 1;
    const hasCollector = n % 5 !== 2;
    return {
      key: 4000000000 + n,
      datasetKey: '50c9509d-22c7-4a22-a47d-8c48425ef4a7',
      basisOfRecord: n % 4 === 0 ? 'PRESERVED_SPECIMEN' : 'HUMAN_OBSERVATION',
      scientificName: `${GENERA[g]} ${SPECIES[g]} (L.) Pers.`,
      genus: GENERA[g],
      family: FAMILIES[g],
      order: 'Agaricales',
      kingdom: 'Fungi',
      taxonKey: 2526059 + n,
      decimalLatitude: 51.4 + (((n * 37) % 100) - 50) / 900,
      decimalLongitude: -0.3 + (((n * 53) % 100) - 50) / 900,
      coordinateUncertaintyInMeters: n % 7 === 0 ? 12000 : 30,
      year: 2026 - (n % 12),
      month: 1 + (n % 12),
      day: 1 + (n % 27),
      eventDate: `${2026 - (n % 12)}-${pad(1 + (n % 12))}-${pad(1 + (n % 27))}T09:14:00`,
      country: 'United Kingdom',
      stateProvince: 'England',
      verbatimLocality: n % 4 === 0 ? 'Royal Botanic Gardens, Kew — Conservation Area, on fallen Fagus' : 'Richmond Park',
      license: LICENCES[n % LICENCES.length],
      ...(hasCollector ? { recordedBy: ['J. Hargreaves', 'M. Okonkwo', 'S. Lindqvist', 'A. Ferreira'][n % 4] } : {}),
      ...(hasMedia
        ? {
            media: [
              {
                type: 'StillImage',
                format: 'image/jpeg',
                // Deliberately unreachable: exercises the broken-image handler.
                identifier: `https://qa.invalid/photo-${n}.jpg`,
                references: `https://www.inaturalist.org/observations/${100000 + n}`,
                created: '2026-05-02T11:02:00',
                creator: 'observer',
                license: LICENCES[(n + 1) % LICENCES.length],
                rightsHolder: ['J. Hargreaves', 'M. Okonkwo'][n % 2],
              },
            ],
          }
        : {}),
    };
  });

  return { offset, limit, endOfRecords: offset + limit >= total, count: total, results };
}

export function usgsEvents({ empty = false, count = 26 } = {}) {
  if (empty) return { type: 'FeatureCollection', metadata: { count: 0, status: 200 }, features: [] };

  const features = Array.from({ length: count }, (_, i) => {
    const magnitude = Math.round((1.2 + ((i * 17) % 45) / 10) * 10) / 10;
    return {
      type: 'Feature',
      id: `qa${100000 + i}`,
      properties: {
        mag: magnitude,
        place: `${8 + ((i * 13) % 140)} km ${['NNE', 'SW', 'ESE', 'NW'][i % 4]} of Somewhere`,
        time: Date.now() - i * 5_400_000,
        updated: Date.now() - i * 5_300_000,
        url: 'https://earthquake.usgs.gov/earthquakes/eventpage/qa',
        felt: null,
        alert: null,
        status: i % 3 === 0 ? 'reviewed' : 'automatic',
        tsunami: 0,
        sig: Math.round(magnitude * 40),
        net: 'us',
        magType: magnitude > 4 ? 'mww' : 'ml',
        type: 'earthquake',
        title: 'M 3.0 - Somewhere',
      },
      geometry: {
        type: 'Point',
        // [longitude, latitude, depth_km]
        coordinates: [-0.3 + ((i % 17) - 8) / 3, 51.4 + ((i % 13) - 6) / 3, Math.round((2 + ((i * 23) % 180)) * 10) / 10],
      },
    };
  });

  return { type: 'FeatureCollection', metadata: { count, status: 200, api: '2.7.0' }, features };
}
