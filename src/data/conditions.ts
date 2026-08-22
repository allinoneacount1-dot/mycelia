import type { GroundReading } from './openMeteo';

/**
 * THE CONDITIONS INDEX
 *
 * What this is: a weighted sum of four measured environmental variables, each
 * mapped to 0–1 by an explicit curve. Nothing is trained, fitted or learned.
 * Every constant used is exported from this file and rendered onto the Method
 * page directly from these values, so the published formula cannot drift away
 * from the running code.
 *
 * What this is not: a forecast, a prediction, or an assessment of any
 * particular species. Fungal fruiting depends on mycelial maturity, substrate,
 * host trees, day length and species-specific triggers that no weather model
 * can see. The index describes whether the *abiotic conditions* at a point sit
 * in the range that suits many temperate saprotrophs — that is all it can
 * honestly claim, and the interface says so wherever the number appears.
 *
 * The curves are shaped from general mycological guidance, not calibrated
 * against fruiting records. Treat the output as a way of reading the soil
 * numbers at a glance, not as advice — and never as a basis for foraging,
 * where misidentification, not timing, is what actually hurts people.
 */

export type FactorId = 'moisture' | 'temperature' | 'rainfall' | 'humidity';

export interface FactorSpec {
  id: FactorId;
  label: string;
  /** One line on what the factor represents. */
  meaning: string;
  /** Why it is shaped the way it is. */
  rationale: string;
  weight: number;
  unit: string;
  /** Human-readable statement of the curve, e.g. "rises 0.10 → 0.25 m³/m³". */
  curve: string;
  source: 'Open-Meteo';
}

export interface FactorResult extends FactorSpec {
  /** Measured input, in `unit`. Null when the model had no value. */
  raw: number | null;
  /** Normalised contribution, 0–1. */
  score: number | null;
  /** score × weight. */
  contribution: number;
}

export interface ConditionsIndex {
  /** 0–100, or null when too much input is missing to be meaningful. */
  score: number | null;
  band: 'unknown' | 'dormant' | 'stirring' | 'active' | 'peak';
  bandLabel: string;
  /** A plain sentence describing what the number means. */
  reading: string;
  factors: FactorResult[];
  /** Number of factors that had usable input. */
  available: number;
}

// --- Curve primitives -------------------------------------------------------

const clamp01 = (value: number): number => Math.min(1, Math.max(0, value));

/** Linear rise from `a` (0) to `b` (1), flat outside. */
const ramp = (value: number, a: number, b: number): number => clamp01((value - a) / (b - a));

/**
 * Trapezoid: rises a→b, holds b→c, falls c→d. Used where both too little and
 * too much are unfavourable — which is true of water and of warmth.
 */
const plateau = (value: number, a: number, b: number, c: number, d: number): number =>
  value <= b ? ramp(value, a, b) : value >= c ? 1 - ramp(value, c, d) : 1;

// --- Calibration constants (rendered onto the Method page verbatim) ---------

export const CURVES = {
  moisture: { a: 0.10, b: 0.25, c: 0.40, d: 0.55 },
  temperature: { a: 2, b: 10, c: 18, d: 28 },
  rainfall: { a: 0, b: 40 },
  humidity: { a: 55, b: 90 },
} as const;

export const FACTORS: readonly FactorSpec[] = [
  {
    id: 'moisture',
    label: 'Shallow moisture',
    meaning: 'Mean volumetric water content across the top 9 cm of soil.',
    rationale:
      'Fruiting bodies are mostly water and are pushed up from the shallow mycelium, so the top few centimetres matter far more than the deep column. Saturated ground is as unfavourable as dry ground: it starves the mycelium of oxygen.',
    weight: 0.35,
    unit: 'm³/m³',
    curve: `rises ${CURVES.moisture.a} → ${CURVES.moisture.b}, holds to ${CURVES.moisture.c}, falls to ${CURVES.moisture.d}`,
    source: 'Open-Meteo',
  },
  {
    id: 'temperature',
    label: 'Soil temperature',
    meaning: 'Soil temperature at 6 cm — the depth the shallow mycelium occupies.',
    rationale:
      'Most temperate saprotrophs fruit in a moderate band. Near freezing, metabolism stalls; well above it, the substrate dries and competing organisms take over.',
    weight: 0.30,
    unit: '°C',
    curve: `rises ${CURVES.temperature.a} → ${CURVES.temperature.b}, holds to ${CURVES.temperature.c}, falls to ${CURVES.temperature.d}`,
    source: 'Open-Meteo',
  },
  {
    id: 'rainfall',
    label: 'Rain behind it',
    meaning: 'Total precipitation over the previous 14 days.',
    rationale:
      'A single wet hour means little. Fruiting typically follows sustained wetting of the substrate over one to three weeks, which is why the window is long and the curve simply saturates.',
    weight: 0.20,
    unit: 'mm',
    curve: `rises ${CURVES.rainfall.a} → ${CURVES.rainfall.b}, then holds`,
    source: 'Open-Meteo',
  },
  {
    id: 'humidity',
    label: 'Air humidity',
    meaning: 'Relative humidity at 2 m, right now.',
    rationale:
      'Humid air slows evaporation from exposed caps and gills. It is the weakest of the four because it changes hour to hour while the others carry memory.',
    weight: 0.15,
    unit: '%',
    curve: `rises ${CURVES.humidity.a} → ${CURVES.humidity.b}, then holds`,
    source: 'Open-Meteo',
  },
] as const;

const BANDS = [
  { min: 75, band: 'peak', label: 'Peak', reading: 'Conditions sit squarely in the range that suits many fungi.' },
  { min: 50, band: 'active', label: 'Active', reading: 'Broadly favourable, with at least one factor holding it back.' },
  { min: 25, band: 'stirring', label: 'Stirring', reading: 'Marginal. Some inputs are in range; others are not.' },
  { min: 0, band: 'dormant', label: 'Dormant', reading: 'Well outside the favourable range on most inputs.' },
] as const;

export function computeConditions(reading: GroundReading | null): ConditionsIndex {
  const empty: ConditionsIndex = {
    score: null,
    band: 'unknown',
    bandLabel: 'No reading',
    reading: 'Not enough of the soil column came back to compute this.',
    factors: FACTORS.map((spec) => ({ ...spec, raw: null, score: null, contribution: 0 })),
    available: 0,
  };
  if (!reading) return empty;

  // Mean of the three shallowest bands; whichever of them actually returned.
  const shallow = reading.layers
    .filter((layer) => layer.bottomCm <= 9)
    .map((layer) => layer.moisture)
    .filter((value): value is number => value !== null);
  const meanShallowMoisture = shallow.length > 0 ? shallow.reduce((a, b) => a + b, 0) / shallow.length : null;

  const soilTemp6cm = reading.layers.find((layer) => layer.id === '3_to_9')?.temperature ?? null;
  const rain14d = reading.rainfall.last14dMm;
  const humidity = reading.surface.humidityPct;

  const rawById: Record<FactorId, number | null> = {
    moisture: meanShallowMoisture,
    temperature: soilTemp6cm,
    rainfall: rain14d,
    humidity,
  };

  const scoreById: Record<FactorId, number | null> = {
    moisture:
      meanShallowMoisture === null
        ? null
        : plateau(meanShallowMoisture, CURVES.moisture.a, CURVES.moisture.b, CURVES.moisture.c, CURVES.moisture.d),
    temperature:
      soilTemp6cm === null
        ? null
        : plateau(soilTemp6cm, CURVES.temperature.a, CURVES.temperature.b, CURVES.temperature.c, CURVES.temperature.d),
    rainfall: rain14d === null ? null : ramp(rain14d, CURVES.rainfall.a, CURVES.rainfall.b),
    humidity: humidity === null ? null : ramp(humidity, CURVES.humidity.a, CURVES.humidity.b),
  };

  const factors: FactorResult[] = FACTORS.map((spec) => {
    const score = scoreById[spec.id];
    return {
      ...spec,
      raw: rawById[spec.id],
      score,
      contribution: score === null ? 0 : score * spec.weight,
    };
  });

  const usable = factors.filter((factor) => factor.score !== null);
  // Below three usable inputs the weighted sum is more noise than signal.
  if (usable.length < 3) return { ...empty, factors, available: usable.length };

  // Re-normalise across the factors that returned, so a missing input lowers
  // confidence rather than silently dragging the score toward zero.
  const weightPresent = usable.reduce((total, factor) => total + factor.weight, 0);
  const raw = usable.reduce((total, factor) => total + factor.contribution, 0) / weightPresent;
  const score = Math.round(raw * 100);

  const band = BANDS.find((entry) => score >= entry.min)!;

  return {
    score,
    band: band.band,
    bandLabel: band.label,
    reading: band.reading,
    factors,
    available: usable.length,
  };
}

/** The disclaimer shown wherever the index appears. Single source of truth. */
export const INDEX_DISCLAIMER =
  'A transparent weighted sum of four measured variables — not a forecast, and not specific to any species. It says nothing about whether anything is edible.';

/**
 * Per-layer suitability, 0–1, from that layer's own moisture and temperature.
 * Shares the curves above so the drawing and the index can never disagree.
 * Used by the stratigraph to decide how dense the hyphal network is at depth.
 */
export function layerSuitability(moisture: number | null, temperature: number | null): number {
  if (moisture === null && temperature === null) return 0;
  const m =
    moisture === null
      ? 0.5
      : plateau(moisture, CURVES.moisture.a, CURVES.moisture.b, CURVES.moisture.c, CURVES.moisture.d);
  const t =
    temperature === null
      ? 0.5
      : plateau(temperature, CURVES.temperature.a, CURVES.temperature.b, CURVES.temperature.c, CURVES.temperature.d);
  return m * t;
}
