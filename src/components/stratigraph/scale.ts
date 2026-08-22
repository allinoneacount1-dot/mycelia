/**
 * The depth scale.
 *
 * Open-Meteo's moisture bands are 1, 2, 6, 18 and 54 cm thick. On a linear axis
 * the top band — the one that matters most for fruiting — would be a hairline
 * and the bottom band would swallow the drawing. A power scale gives every band
 * a legible share while keeping depth monotonic.
 *
 * The compression is not hidden: graduations are drawn at 0, 1, 3, 9, 27 and
 * 81 cm, so the non-linearity is visible on the axis rather than being a trick
 * played on the reader.
 */

export const MAX_DEPTH_CM = 81;
const EXPONENT = 0.45;

/** Depth in cm → fraction of the drawing height, 0–1. */
export function depthToFraction(depthCm: number): number {
  if (depthCm <= 0) return 0;
  return Math.min(1, (depthCm / MAX_DEPTH_CM) ** EXPONENT);
}

/** Graduations drawn on the depth axis. */
export const DEPTH_TICKS = [0, 1, 3, 9, 27, 81] as const;

// --- Colour ---------------------------------------------------------------

export interface Rgb { r: number; g: number; b: number }

export function hexToRgb(hex: string): Rgb {
  const clean = hex.replace('#', '');
  return {
    r: parseInt(clean.slice(0, 2), 16),
    g: parseInt(clean.slice(2, 4), 16),
    b: parseInt(clean.slice(4, 6), 16),
  };
}

export const mix = (a: Rgb, b: Rgb, t: number): Rgb => ({
  r: Math.round(a.r + (b.r - a.r) * t),
  g: Math.round(a.g + (b.g - a.g) * t),
  b: Math.round(a.b + (b.b - a.b) * t),
});

export const css = (c: Rgb, alpha = 1): string =>
  alpha >= 1 ? `rgb(${c.r} ${c.g} ${c.b})` : `rgb(${c.r} ${c.g} ${c.b} / ${alpha})`;

/** Soil horizons, shallow to deep. Mirrors the palette in tokens.css. */
const HORIZONS = ['#4a3826', '#6b4e31', '#8c5c2e', '#a08a6b', '#57534c'].map(hexToRgb);
/** Saturated ground, for the wet end of the mix. */
const SATURATED = hexToRgb('#1c2a30');

/**
 * Fill for a layer.
 *
 * Wet soil really is darker and colder-looking than dry soil, so moisture is
 * mapped onto exactly that: the base horizon colour is mixed toward a dark,
 * cool tone in proportion to the measured volumetric water content. Nothing is
 * tinted for effect — the picture darkens because the ground is wet.
 */
export function layerFill(depthMidCm: number, moisture: number | null): string {
  const position = Math.min(1, depthToFraction(depthMidCm));
  const scaled = position * (HORIZONS.length - 1);
  const lower = Math.floor(scaled);
  const upper = Math.min(HORIZONS.length - 1, lower + 1);
  const base = mix(HORIZONS[lower]!, HORIZONS[upper]!, scaled - lower);

  if (moisture === null) return css(base, 0.42);

  // 0.45 m³/m³ is about as saturated as these models report. The mix is capped
  // at 0.55 rather than run to the top: past that, every wet band converges on
  // the same slate and the horizon hues — the other half of the reading — stop
  // being distinguishable.
  const wetness = Math.min(1, Math.max(0, moisture / 0.45));
  return css(mix(base, SATURATED, wetness * 0.55), 0.92);
}
