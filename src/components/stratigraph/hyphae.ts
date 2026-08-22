import type { SoilLayer } from '../../data/openMeteo';
import { layerSuitability } from '../../data/conditions';
import { depthToFraction, MAX_DEPTH_CM } from './scale';

/**
 * The hyphal network.
 *
 * This is the one drawn element on the page that could be mistaken for
 * decoration, so it is the one held to the strictest rule: every filament is
 * generated from the measured column. Where the soil is favourable the network
 * is dense and reaches; where it is not, growth stalls and the strand dies out.
 * A dry, frozen column genuinely renders nearly bare — the drawing is a reading,
 * not a mood.
 *
 * Growth is seeded from the coordinates, so the same ground always draws the
 * same network and a re-render never reshuffles it.
 */

export interface Filament {
  points: Array<{ x: number; y: number }>;
  width: number;
  alpha: number;
}

/** mulberry32 — small, fast, and deterministic across engines. */
function makeRandom(seed: number): () => number {
  let a = seed >>> 0;
  return () => {
    a = (a + 0x6d2b79f5) >>> 0;
    let t = Math.imul(a ^ (a >>> 15), 1 | a);
    t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t;
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  };
}

function seedFrom(latitude: number, longitude: number): number {
  // Two decimals ≈ 1 km: nudging a pin should not redraw the whole network.
  const a = Math.round((latitude + 90) * 100);
  const b = Math.round((longitude + 180) * 100);
  return (a * 73856093) ^ (b * 19349663);
}

/** Suitability at an arbitrary depth, from the band that contains it. */
function suitabilityAtDepth(layers: SoilLayer[], depthCm: number): number {
  const layer =
    layers.find((entry) => depthCm >= entry.topCm && depthCm < entry.bottomCm) ?? layers[layers.length - 1];
  if (!layer) return 0;
  return layerSuitability(layer.moisture, layer.temperature);
}

export interface GrowOptions {
  width: number;
  height: number;
  layers: SoilLayer[];
  latitude: number;
  longitude: number;
  /** Caps total filaments on small screens and low-power devices. */
  budget?: number;
}

export function growHyphae({ width, height, layers, latitude, longitude, budget = 220 }: GrowOptions): Filament[] {
  if (width <= 0 || height <= 0 || layers.length === 0) return [];

  const random = makeRandom(seedFrom(latitude, longitude));
  const filaments: Filament[] = [];

  // Overall vigour decides how many strands even start. A hostile column gets a
  // sparse drawing because that is what the numbers say. Seed count also scales
  // with the drawing's width, so a narrow phone column is not asked to resolve
  // thirty strands across two hundred pixels.
  const shallow = suitabilityAtDepth(layers, 2);
  const density = Math.min(1, width / 560);
  const seeds = Math.max(4, Math.round((6 + shallow * 26) * Math.max(0.45, density)));

  // Each seed gets an equal share of the filament budget. Without this the
  // leftmost seeds spend the whole allowance on their own branches before the
  // rightmost ones run at all, and the network bunches into the left third of
  // the drawing — which would misrepresent the data as well as look wrong.
  const perSeed = Math.max(3, Math.floor(budget / seeds));

  const grow = (
    startX: number,
    startY: number,
    angle: number,
    generation: number,
    energy: number,
    cap: number,
  ): void => {
    if (filaments.length >= cap || filaments.length >= budget || generation > 4 || energy <= 0.04) return;

    const points: Array<{ x: number; y: number }> = [{ x: startX, y: startY }];
    let x = startX;
    let y = startY;
    let heading = angle;
    const steps = Math.round(8 + energy * 26);

    for (let step = 0; step < steps; step += 1) {
      const depthCm = (y / height) ** (1 / 0.45) * MAX_DEPTH_CM;
      const suitability = suitabilityAtDepth(layers, depthCm);

      // Poor ground shortens the stride; good ground lets it run.
      const stride = 2.2 + suitability * 7.5;
      // Filaments wander more where they are thriving. Mycelium spreads
      // laterally as much as it descends, so the wander is generous — held too
      // tight, the drawing reads as parallel grass rather than a network.
      heading += (random() - 0.5) * (0.5 + suitability * 0.75);
      // A light downward bias keeps the column reading as a descent without
      // flattening every strand into a vertical.
      heading = heading * 0.91 + (Math.PI / 2) * 0.09;

      x += Math.cos(heading) * stride;
      y += Math.sin(heading) * stride;

      if (y > height || y < 0 || x < -20 || x > width + 20) break;
      points.push({ x, y });

      // Branching is the clearest signal of a healthy column.
      if (random() < 0.06 + suitability * 0.14 && generation < 4) {
        grow(x, y, heading + (random() < 0.5 ? -1 : 1) * (0.6 + random() * 0.7), generation + 1, energy * 0.58, cap);
      }
      if (suitability < 0.06 && random() < 0.3) break;
    }

    if (points.length > 2) {
      filaments.push({
        points,
        width: Math.max(0.35, 1.5 - generation * 0.32),
        alpha: Math.max(0.08, 0.5 - generation * 0.09) * (0.35 + energy * 0.65),
      });
    }
  };

  for (let i = 0; i < seeds; i += 1) {
    const startX = (i + 0.5 + (random() - 0.5) * 0.8) * (width / seeds);
    // Strands begin in the litter layer, not at a mathematical zero.
    const startY = depthToFraction(0.3) * height + random() * 6;
    grow(startX, startY, Math.PI / 2 + (random() - 0.5) * 1.1, 0, 0.5 + shallow * 0.5, filaments.length + perSeed);
  }

  return filaments;
}
