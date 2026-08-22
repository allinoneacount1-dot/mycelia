import { useEffect, useLayoutEffect, useRef, useState } from 'react';
import type { SoilLayer } from '../../data/openMeteo';
import { useReducedMotion } from '../../lib/hooks/useMotionPreference';
import { cn } from '../../lib/cn';
import { celsius, volumetric, DASH } from '../../lib/format';
import { growHyphae, type Filament } from './hyphae';
import { DEPTH_TICKS, depthToFraction, layerFill, MAX_DEPTH_CM } from './scale';

/**
 * THE STRATIGRAPH
 *
 * A cross-section of the ground beneath one coordinate. Strata are positioned
 * by real depth, coloured by real volumetric water content, and threaded with a
 * network whose density comes from the same measurements. There is no element
 * in this drawing that exists to fill space.
 *
 * Built as SVG for the strata, axis and type — crisp at any zoom, selectable,
 * inspectable — with a single canvas layer for the filaments, where hundreds of
 * strokes would make an SVG tree unreasonably heavy.
 *
 * It is exposed to assistive technology as one image with a written summary,
 * and the same numbers are always present as a real table beside it. Nobody has
 * to interpret a picture to get the data.
 */

export interface StratigraphProps {
  layers: SoilLayer[];
  latitude: number;
  longitude: number;
  /** Highlights one stratum; driven by hover/focus in the adjacent table. */
  activeLayerId?: string | null;
  loading?: boolean;
  className?: string;
}

const AXIS_W = 46;
const TEMP_AXIS_W = 40;

export function Stratigraph({
  layers,
  latitude,
  longitude,
  activeLayerId = null,
  loading = false,
  className,
}: StratigraphProps) {
  const hostRef = useRef<HTMLDivElement | null>(null);
  const canvasRef = useRef<HTMLCanvasElement | null>(null);
  const frameRef = useRef<number>(0);
  const [size, setSize] = useState({ width: 0, height: 0 });
  const reducedMotion = useReducedMotion();

  // --- Measure ------------------------------------------------------------
  useLayoutEffect(() => {
    const host = hostRef.current;
    if (!host) return;

    const measure = () => {
      const rect = host.getBoundingClientRect();
      setSize((prev) =>
        Math.abs(prev.width - rect.width) < 1 && Math.abs(prev.height - rect.height) < 1
          ? prev
          : { width: rect.width, height: rect.height },
      );
    };

    measure();
    if (typeof ResizeObserver === 'undefined') {
      window.addEventListener('resize', measure);
      return () => window.removeEventListener('resize', measure);
    }
    const observer = new ResizeObserver(measure);
    observer.observe(host);
    return () => observer.disconnect();
  }, []);

  const plotWidth = Math.max(0, size.width - AXIS_W - TEMP_AXIS_W);
  const plotHeight = Math.max(0, size.height);

  // --- Draw the network ---------------------------------------------------
  useEffect(() => {
    const canvas = canvasRef.current;
    if (!canvas || plotWidth <= 0 || plotHeight <= 0 || layers.length === 0 || loading) return;

    const dpr = Math.min(window.devicePixelRatio || 1, 2);
    canvas.width = Math.round(plotWidth * dpr);
    canvas.height = Math.round(plotHeight * dpr);
    canvas.style.width = `${plotWidth}px`;
    canvas.style.height = `${plotHeight}px`;

    const context = canvas.getContext('2d');
    if (!context) return;
    context.setTransform(dpr, 0, 0, dpr, 0, 0);

    // Narrow columns get fewer strands: the drawing must stay readable, and a
    // phone should not spend its battery on filaments nobody can resolve.
    const budget = plotWidth < 320 ? 90 : plotWidth < 560 ? 150 : 220;
    const filaments = growHyphae({
      width: plotWidth,
      height: plotHeight,
      layers,
      latitude,
      longitude,
      budget,
    });

    const paint = (progress: number) => {
      context.clearRect(0, 0, plotWidth, plotHeight);
      context.lineCap = 'round';
      context.lineJoin = 'round';

      const visible = Math.ceil(filaments.length * progress);
      for (let index = 0; index < visible; index += 1) {
        const filament = filaments[index] as Filament;
        // The last strand in view draws partially, so growth reads as growth.
        const isEdge = index === visible - 1 && progress < 1;
        const count = isEdge
          ? Math.max(2, Math.ceil(filament.points.length * ((filaments.length * progress) % 1)))
          : filament.points.length;

        context.beginPath();
        context.moveTo(filament.points[0]!.x, filament.points[0]!.y);
        for (let p = 1; p < count; p += 1) {
          context.lineTo(filament.points[p]!.x, filament.points[p]!.y);
        }
        context.strokeStyle = `rgb(191 224 138 / ${filament.alpha})`;
        context.lineWidth = filament.width;
        context.stroke();
      }
    };

    if (reducedMotion) {
      paint(1);
      return;
    }

    const started = performance.now();
    const duration = 1400;
    const tick = (now: number) => {
      const elapsed = Math.min(1, (now - started) / duration);
      // Ease-out: fast establishment, slow settle.
      paint(1 - (1 - elapsed) ** 3);
      if (elapsed < 1) frameRef.current = requestAnimationFrame(tick);
    };
    frameRef.current = requestAnimationFrame(tick);
    return () => cancelAnimationFrame(frameRef.current);
  }, [plotWidth, plotHeight, layers, latitude, longitude, reducedMotion, loading]);

  // --- Written equivalent -------------------------------------------------
  const summary =
    layers.length === 0
      ? 'Soil column: no reading available.'
      : `Soil column to ${MAX_DEPTH_CM} centimetres. ` +
        layers
          .map(
            (layer) =>
              `${layer.label}: water content ${layer.moisture === null ? 'not reported' : volumetric(layer.moisture)}, temperature ${
                layer.temperature === null ? 'not reported' : celsius(layer.temperature)
              } measured at ${layer.temperatureFromDepthCm} centimetres.`,
          )
          .join(' ');

  return (
    <div
      ref={hostRef}
      className={cn('relative w-full select-none', className)}
      role="img"
      aria-label={summary}
    >
      {size.width > 0 && size.height > 0 ? (
        <>
          <svg
            width={size.width}
            height={size.height}
            className="absolute inset-0"
            aria-hidden="true"
            focusable="false"
          >
            <defs>
              <clipPath id="stratigraph-plot">
                <rect x={AXIS_W} y={0} width={plotWidth} height={plotHeight} />
              </clipPath>
            </defs>

            {/* Strata, positioned and coloured by measurement. */}
            <g clipPath="url(#stratigraph-plot)">
              {layers.map((layer) => {
                const top = depthToFraction(layer.topCm) * plotHeight;
                const bottom = depthToFraction(layer.bottomCm) * plotHeight;
                const active = activeLayerId === layer.id;
                return (
                  <g key={layer.id}>
                    <rect
                      x={AXIS_W}
                      y={top}
                      width={plotWidth}
                      height={Math.max(0, bottom - top)}
                      fill={layerFill((layer.topCm + layer.bottomCm) / 2, layer.moisture)}
                      style={{
                        transition: 'fill calc(var(--dur-3) * var(--motion)) var(--ease-out)',
                      }}
                    />
                    {layer.moisture === null ? (
                      <rect
                        x={AXIS_W}
                        y={top}
                        width={plotWidth}
                        height={Math.max(0, bottom - top)}
                        fill="url(#stratigraph-void)"
                        opacity={0.75}
                      />
                    ) : null}
                    {active ? (
                      <rect
                        x={AXIS_W}
                        y={top}
                        width={plotWidth}
                        height={Math.max(0, bottom - top)}
                        fill="none"
                        stroke="var(--color-lumin)"
                        strokeWidth={1}
                      />
                    ) : null}
                  </g>
                );
              })}
            </g>

            {/* Hatch used for strata the model had no value for. */}
            <defs>
              <pattern id="stratigraph-void" width="8" height="8" patternTransform="rotate(45)" patternUnits="userSpaceOnUse">
                <line x1="0" y1="0" x2="0" y2="8" stroke="var(--color-line-strong)" strokeWidth="1" />
              </pattern>
            </defs>

            {/* Boundaries between strata. */}
            {layers.map((layer) => {
              const y = depthToFraction(layer.bottomCm) * plotHeight;
              return (
                <line
                  key={`edge-${layer.id}`}
                  x1={AXIS_W}
                  x2={AXIS_W + plotWidth}
                  y1={y}
                  y2={y}
                  stroke="var(--color-line-strong)"
                  strokeWidth={0.75}
                  opacity={0.8}
                />
              );
            })}

            {/* Depth axis. The graduations make the compressed scale visible. */}
            <line x1={AXIS_W - 0.5} x2={AXIS_W - 0.5} y1={0} y2={plotHeight} stroke="var(--color-line-strong)" strokeWidth={1} />
            {DEPTH_TICKS.map((depth) => {
              const y = depthToFraction(depth) * plotHeight;
              return (
                <g key={`tick-${depth}`}>
                  <line x1={AXIS_W - 5} x2={AXIS_W - 0.5} y1={y} y2={y} stroke="var(--color-line-strong)" strokeWidth={1} />
                  <text
                    x={AXIS_W - 9}
                    y={Math.min(plotHeight - 2, Math.max(9, y + 3))}
                    textAnchor="end"
                    className="fill-[var(--color-ink-4)] font-mono"
                    style={{ fontSize: 9.5, letterSpacing: '0.04em' }}
                  >
                    {depth}
                  </text>
                </g>
              );
            })}
            {/* Temperature axis: only the four depths actually measured. */}
            {layers.map((layer) => {
              const mid = (depthToFraction(layer.topCm) + depthToFraction(layer.bottomCm)) / 2 * plotHeight;
              return (
                <text
                  key={`temp-${layer.id}`}
                  x={AXIS_W + plotWidth + 7}
                  y={mid + 3}
                  className={cn(
                    'font-mono',
                    activeLayerId === layer.id ? 'fill-[var(--color-lumin)]' : 'fill-[var(--color-ink-3)]',
                  )}
                  style={{ fontSize: 9.5 }}
                >
                  {layer.temperature === null ? DASH : `${layer.temperature.toFixed(1)}°`}
                </text>
              );
            })}
          </svg>

          <canvas
            ref={canvasRef}
            className="pointer-events-none absolute top-0"
            style={{ left: AXIS_W }}
            aria-hidden="true"
          />

          {loading ? (
            <div className="absolute inset-0 flex items-end" aria-hidden="true">
              <div className="hatch h-full w-full opacity-30" />
            </div>
          ) : null}
        </>
      ) : null}
    </div>
  );
}
