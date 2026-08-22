import { qs, requestJSON, type Fetched } from '../lib/http';

/**
 * Open-Meteo — the ground itself.
 *
 * One request per location returns everything the Descent needs: the surface
 * conditions now, the full soil column, and fourteen days of rainfall behind
 * it. Assembling a view never costs a second call.
 *
 * Two API facts shape this module:
 *  1. Soil variables are hourly-only — they are not accepted by `current=`.
 *     We therefore read the hourly series and select the hour containing "now".
 *  2. Moisture is reported for five depth *bands*, temperature for four
 *     discrete *depths*. They do not line up, so each band is paired with the
 *     nearest measured depth and that pairing is shown in the interface rather
 *     than hidden behind an interpolation nobody can check.
 */

const FORECAST_HOST = 'https://api.open-meteo.com/v1/forecast';
const GEOCODE_HOST = 'https://geocoding-api.open-meteo.com/v1/search';

/** Matches the model's own hourly resolution — a shorter TTL buys nothing. */
const FORECAST_TTL = 15 * 60 * 1000;
const GEOCODE_TTL = 24 * 60 * 60 * 1000;

const SOIL_TEMPERATURE_DEPTHS = [0, 6, 18, 54] as const;

const MOISTURE_BANDS = [
  { id: '0_to_1', topCm: 0, bottomCm: 1 },
  { id: '1_to_3', topCm: 1, bottomCm: 3 },
  { id: '3_to_9', topCm: 3, bottomCm: 9 },
  { id: '9_to_27', topCm: 9, bottomCm: 27 },
  { id: '27_to_81', topCm: 27, bottomCm: 81 },
] as const;

const HOURLY_VARIABLES = [
  ...SOIL_TEMPERATURE_DEPTHS.map((d) => `soil_temperature_${d}cm`),
  ...MOISTURE_BANDS.map((b) => `soil_moisture_${b.id}cm`),
  'temperature_2m',
  'relative_humidity_2m',
  'precipitation',
].join(',');

/** Only variables Open-Meteo documents for `current=`. Soil is not among them. */
const CURRENT_VARIABLES = [
  'temperature_2m',
  'apparent_temperature',
  'relative_humidity_2m',
  'precipitation',
  'weather_code',
  'cloud_cover',
  'wind_speed_10m',
  'pressure_msl',
  'is_day',
].join(',');

const DAILY_VARIABLES = ['precipitation_sum', 'temperature_2m_max', 'temperature_2m_min'].join(',');

// --- Domain model ----------------------------------------------------------

export interface SoilLayer {
  id: string;
  /** e.g. "3–9 cm" */
  label: string;
  topCm: number;
  bottomCm: number;
  /** Volumetric water content, m³/m³. Null where the model has no value. */
  moisture: number | null;
  /** °C at the nearest measured depth. */
  temperature: number | null;
  /** Which measured depth the temperature actually came from. */
  temperatureFromDepthCm: number;
}

export interface SurfaceReading {
  temperatureC: number | null;
  apparentTemperatureC: number | null;
  humidityPct: number | null;
  precipitationMm: number | null;
  weatherCode: number | null;
  cloudCoverPct: number | null;
  windSpeedKmh: number | null;
  pressureHpa: number | null;
  isDay: boolean;
}

export interface RainfallHistory {
  last24hMm: number | null;
  last7dMm: number | null;
  last14dMm: number | null;
  daily: Array<{ date: string; mm: number | null; isPast: boolean }>;
}

export interface GroundReading {
  latitude: number;
  longitude: number;
  elevationM: number | null;
  timezone: string;
  timezoneAbbreviation: string;
  utcOffsetSeconds: number;
  /** Local wall-clock stamp of the hour these soil values describe. */
  observedAtLocal: string;
  /** Epoch ms of that same hour. */
  observedAtUtcMs: number;
  surface: SurfaceReading;
  layers: SoilLayer[];
  rainfall: RainfallHistory;
  /** 24 hours of surface temperature and shallow moisture, for sparklines. */
  recent: Array<{ timeLocal: string; temperatureC: number | null; shallowMoisture: number | null }>;
}

// --- Wire types ------------------------------------------------------------

interface ForecastResponse {
  latitude: number;
  longitude: number;
  elevation?: number;
  timezone?: string;
  timezone_abbreviation?: string;
  utc_offset_seconds?: number;
  current?: Record<string, number | string>;
  hourly?: Record<string, Array<number | null> | string[]>;
  daily?: Record<string, Array<number | null> | string[]>;
}

const num = (value: unknown): number | null =>
  typeof value === 'number' && Number.isFinite(value) ? value : null;

/** Index of the hourly sample covering "now" in the location's own timezone. */
function indexForNow(times: string[], utcOffsetSeconds: number): number {
  if (times.length === 0) return -1;
  // Hourly stamps are local wall-clock without an offset. Reading them as UTC
  // and comparing against a likewise-shifted "now" keeps the maths honest.
  const nowLocalMs = Date.now() + utcOffsetSeconds * 1000;
  let best = 0;
  let bestDelta = Number.POSITIVE_INFINITY;
  for (let i = 0; i < times.length; i += 1) {
    const parsed = Date.parse(`${times[i]}Z`);
    if (Number.isNaN(parsed)) continue;
    const delta = Math.abs(parsed - nowLocalMs);
    if (delta < bestDelta) {
      bestDelta = delta;
      best = i;
    }
  }
  return best;
}

function nearestTemperatureDepth(midpointCm: number): number {
  return SOIL_TEMPERATURE_DEPTHS.reduce((closest, depth) =>
    Math.abs(depth - midpointCm) < Math.abs(closest - midpointCm) ? depth : closest,
  );
}

function sumWindow(values: Array<number | null>, from: number, to: number): number | null {
  const slice = values.slice(Math.max(0, from), Math.max(0, to)).filter((v): v is number => typeof v === 'number');
  return slice.length === 0 ? null : Math.round(slice.reduce((a, b) => a + b, 0) * 10) / 10;
}

function parse(response: ForecastResponse): GroundReading {
  const utcOffsetSeconds = response.utc_offset_seconds ?? 0;
  const hourly = response.hourly ?? {};
  const times = (hourly['time'] as string[] | undefined) ?? [];
  const index = indexForNow(times, utcOffsetSeconds);

  const hourlyAt = (variable: string, at: number): number | null => {
    const series = hourly[variable] as Array<number | null> | undefined;
    if (!series || at < 0 || at >= series.length) return null;
    return num(series[at]);
  };

  const layers: SoilLayer[] = MOISTURE_BANDS.map((band) => {
    const midpoint = (band.topCm + band.bottomCm) / 2;
    const depth = nearestTemperatureDepth(midpoint);
    return {
      id: band.id,
      label: `${band.topCm}–${band.bottomCm} cm`,
      topCm: band.topCm,
      bottomCm: band.bottomCm,
      moisture: hourlyAt(`soil_moisture_${band.id}cm`, index),
      temperature: hourlyAt(`soil_temperature_${depth}cm`, index),
      temperatureFromDepthCm: depth,
    };
  });

  const current = response.current ?? {};
  const surface: SurfaceReading = {
    temperatureC: num(current['temperature_2m']),
    apparentTemperatureC: num(current['apparent_temperature']),
    humidityPct: num(current['relative_humidity_2m']),
    precipitationMm: num(current['precipitation']),
    weatherCode: num(current['weather_code']),
    cloudCoverPct: num(current['cloud_cover']),
    windSpeedKmh: num(current['wind_speed_10m']),
    pressureHpa: num(current['pressure_msl']),
    isDay: num(current['is_day']) !== 0,
  };

  // Daily arrays run past_days back then forecast_days forward; "today" sits at
  // index `past_days`, which we request as 14.
  const daily = response.daily ?? {};
  const dailyDates = (daily['time'] as string[] | undefined) ?? [];
  const dailyPrecip = (daily['precipitation_sum'] as Array<number | null> | undefined) ?? [];
  const todayIndex = 14;

  const rainfall: RainfallHistory = {
    last24hMm: sumWindow(dailyPrecip, todayIndex - 1, todayIndex + 1),
    last7dMm: sumWindow(dailyPrecip, todayIndex - 6, todayIndex + 1),
    last14dMm: sumWindow(dailyPrecip, todayIndex - 13, todayIndex + 1),
    daily: dailyDates.map((date, i) => ({
      date,
      mm: num(dailyPrecip[i]),
      isPast: i <= todayIndex,
    })),
  };

  const recentStart = Math.max(0, index - 23);
  const recent = times.slice(recentStart, index + 1).map((timeLocal, offset) => {
    const at = recentStart + offset;
    return {
      timeLocal,
      temperatureC: hourlyAt('temperature_2m', at),
      shallowMoisture: hourlyAt('soil_moisture_0_to_1cm', at),
    };
  });

  return {
    latitude: response.latitude,
    longitude: response.longitude,
    elevationM: num(response.elevation),
    timezone: response.timezone ?? 'UTC',
    timezoneAbbreviation: response.timezone_abbreviation ?? 'UTC',
    utcOffsetSeconds,
    observedAtLocal: times[index] ?? '',
    observedAtUtcMs: times[index] ? Date.parse(`${times[index]}Z`) - utcOffsetSeconds * 1000 : Date.now(),
    surface,
    layers,
    rainfall,
    recent,
  };
}

export async function fetchGroundReading(
  latitude: number,
  longitude: number,
  signal?: AbortSignal,
): Promise<Fetched<GroundReading>> {
  // Rounding the key to ~1 km means panning a map or nudging a pin reuses the
  // cached read instead of burning a fresh upstream call.
  const lat = Number(latitude.toFixed(3));
  const lon = Number(longitude.toFixed(3));

  const query = qs({
    latitude: lat,
    longitude: lon,
    current: CURRENT_VARIABLES,
    hourly: HOURLY_VARIABLES,
    daily: DAILY_VARIABLES,
    past_days: 14,
    forecast_days: 7,
    timezone: 'auto',
  });

  const result = await requestJSON<ForecastResponse>({
    key: `open-meteo:ground:${lat},${lon}`,
    url: `${FORECAST_HOST}?${query}`,
    proxyUrl: `/api/open-meteo/v1/forecast?${query}`,
    ttlMs: FORECAST_TTL,
    source: 'Open-Meteo',
    signal,
  });

  return { ...result, data: parse(result.data) };
}

// --- Geocoding -------------------------------------------------------------

export interface Place {
  id: number;
  name: string;
  latitude: number;
  longitude: number;
  elevationM: number | null;
  country: string | null;
  countryCode: string | null;
  admin1: string | null;
  timezone: string | null;
  population: number | null;
}

interface GeocodeResponse {
  results?: Array<{
    id: number;
    name: string;
    latitude: number;
    longitude: number;
    elevation?: number;
    country?: string;
    country_code?: string;
    admin1?: string;
    timezone?: string;
    population?: number;
  }>;
}

export async function searchPlaces(
  query: string,
  signal?: AbortSignal,
  count = 8,
): Promise<Fetched<Place[]>> {
  const trimmed = query.trim();
  const search = qs({ name: trimmed, count, language: 'en', format: 'json' });

  const result = await requestJSON<GeocodeResponse>({
    key: `open-meteo:geocode:${trimmed.toLowerCase()}:${count}`,
    url: `${GEOCODE_HOST}?${search}`,
    proxyUrl: `/api/open-meteo-geocoding/v1/search?${search}`,
    ttlMs: GEOCODE_TTL,
    source: 'Open-Meteo geocoding',
    signal,
    attempts: 2,
    timeoutMs: 8_000,
  });

  // The API omits `results` entirely when nothing matches, and omits any field
  // it has no value for — so every optional is treated as genuinely optional.
  const places: Place[] = (result.data.results ?? []).map((entry) => ({
    id: entry.id,
    name: entry.name,
    latitude: entry.latitude,
    longitude: entry.longitude,
    elevationM: num(entry.elevation),
    country: entry.country ?? null,
    countryCode: entry.country_code ?? null,
    admin1: entry.admin1 ?? null,
    timezone: entry.timezone ?? null,
    population: num(entry.population),
  }));

  return { ...result, data: places };
}

/** WMO 4677 present-weather codes, as documented by Open-Meteo. */
const WEATHER_CODES: Record<number, string> = {
  0: 'Clear', 1: 'Mainly clear', 2: 'Partly cloudy', 3: 'Overcast',
  45: 'Fog', 48: 'Rime fog',
  51: 'Light drizzle', 53: 'Drizzle', 55: 'Dense drizzle',
  56: 'Freezing drizzle', 57: 'Dense freezing drizzle',
  61: 'Light rain', 63: 'Rain', 65: 'Heavy rain',
  66: 'Freezing rain', 67: 'Heavy freezing rain',
  71: 'Light snow', 73: 'Snow', 75: 'Heavy snow', 77: 'Snow grains',
  80: 'Light showers', 81: 'Showers', 82: 'Violent showers',
  85: 'Snow showers', 86: 'Heavy snow showers',
  95: 'Thunderstorm', 96: 'Thunderstorm with hail', 99: 'Severe thunderstorm with hail',
};

export const describeWeather = (code: number | null): string =>
  code === null ? 'Unknown' : (WEATHER_CODES[code] ?? `WMO ${code}`);

export { MOISTURE_BANDS, SOIL_TEMPERATURE_DEPTHS };
