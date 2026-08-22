import { useCallback, useMemo, useState } from 'react';
import { Link } from 'react-router-dom';
import { useGround } from '../state/LocationContext';
import { useAsync } from '../lib/hooks/useAsync';
import { describeWeather, fetchGroundReading, type SoilLayer } from '../data/openMeteo';
import { computeConditions } from '../data/conditions';
import { Stratigraph } from '../components/stratigraph/Stratigraph';
import { ConditionsIndex } from '../components/ConditionsIndex';
import { RainfallChart } from '../components/RainfallChart';
import { Readout, Sparkline, Tag } from '../components/primitives/Readout';
import { ErrorBlock, LoadingBlock, SourceNote, Callout } from '../components/primitives/States';
import { Reveal, Section } from '../components/primitives/Section';
import { Icon } from '../components/Icon';
import { formatPair } from '../lib/geo';
import { celsius, decimal, integer, percent, volumetric, DASH } from '../lib/format';
import { cn } from '../lib/cn';
import { invalidate } from '../lib/cache';

/**
 * THE DESCENT
 *
 * The page is a journey downward, and the journey is the data: the surface at
 * the top, five measured strata beneath it, and the arithmetic that reads them.
 * Scrolling descends because the content descends — no parallax is doing the
 * work, and nothing moves that is not a measurement.
 */
export default function Descent() {
  const { ground, isDefault } = useGround();
  const [activeLayer, setActiveLayer] = useState<string | null>(null);

  const { data, error, loading, stale, retrievedAt, reload } = useAsync(
    (signal) => fetchGroundReading(ground.latitude, ground.longitude, signal),
    [ground.latitude, ground.longitude],
  );

  const conditions = useMemo(() => computeConditions(data), [data]);
  const placeName = ground.label ?? formatPair(ground.latitude, ground.longitude);

  const hardRefresh = useCallback(() => {
    invalidate((key) => key.startsWith('open-meteo:ground'));
    reload();
  }, [reload]);

  return (
    <div className="flex flex-col">
      {/* ── Surface ────────────────────────────────────────────────────── */}
      <section className="relative mx-auto w-full max-w-[96rem] px-gutter pt-[clamp(2.5rem,7vw,5.5rem)] pb-0">
        {/* Two columns, not one. Set as a single left-aligned block the hero left
            half the screen empty on anything above a laptop, which reads as
            unfinished rather than generous. The right column is not filler: it
            is the surface reading, which the page needs anyway and which makes
            the composition an instrument panel instead of a poster. */}
        <div className="grid items-end gap-8 lg:grid-cols-[minmax(0,1fr)_minmax(19rem,25rem)] lg:gap-14">
          <Reveal className="flex flex-col gap-4">
            <p className="label flex flex-wrap items-center gap-x-2.5 gap-y-1">
              <span aria-hidden="true" className="inline-block h-px w-8 bg-lumin-dim" />
              <span className="text-lumin-deep">Reading</span>
              <span data-num className="text-ink-4">{formatPair(ground.latitude, ground.longitude)}</span>
              {isDefault ? <Tag>from your time zone</Tag> : null}
            </p>

            <h1 className="max-w-[15ch] font-display text-5xl font-medium leading-[0.94] tracking-[-0.02em] text-ink">
              The ground beneath{' '}
              <span className="text-lumin">{placeName}</span>
            </h1>

            <p className="max-w-[48ch] text-lg leading-relaxed text-ink-2">
              Five depths of soil, measured now. What has been found growing here. What moves below it.
            </p>
          </Reveal>

          <Reveal delay={90}>
            <div className="panel panel--raised">
              <div className="flex items-baseline justify-between gap-3 border-b border-line px-4 py-2.5">
                <h2 className="label">Surface</h2>
                <span data-num className="font-mono text-3xs text-ink-4">
                  {data ? `${data.observedAtLocal.slice(11) || DASH} ${data.timezoneAbbreviation}` : ''}
                </span>
              </div>

              {loading && !data ? (
                <SurfaceSkeleton />
              ) : error && !data ? (
                <div className="p-4">
                  <ErrorBlock error={error} onRetry={reload} />
                </div>
              ) : data ? (
                <>
                  <dl className="flex flex-col divide-y divide-line-faint px-4">
                    <SurfaceRow label="Air" value={celsius(data.surface.temperatureC)} note={data.surface.apparentTemperatureC === null ? undefined : `feels ${celsius(data.surface.apparentTemperatureC, 0)}`} />
                    <SurfaceRow label="Humidity" value={percent(data.surface.humidityPct)} />
                    <SurfaceRow label="Sky" value={describeWeather(data.surface.weatherCode)} note={data.surface.cloudCoverPct === null ? undefined : `${percent(data.surface.cloudCoverPct)} cloud`} />
                    <SurfaceRow label="Wind" value={decimal(data.surface.windSpeedKmh, 0, ' km/h')} />
                    <SurfaceRow label="Elevation" value={integer(data.elevationM, ' m')} />
                  </dl>

                  <div className="flex flex-wrap items-center justify-between gap-2 border-t border-line px-4 py-2.5">
                    <SourceNote source="open-meteo" retrievedAt={retrievedAt} stale={stale} compact />
                    <button type="button" onClick={hardRefresh} className="btn btn--sm btn--quiet -my-1">
                      <Icon name="refresh" size={12} />
                      Re-read
                    </button>
                  </div>
                </>
              ) : null}
            </div>
          </Reveal>
        </div>

        {/* The surface line. The column begins directly beneath it. */}
        <div className="relative mt-[clamp(2.5rem,6vw,4.5rem)]" aria-hidden="true">
          <div className="flex items-end justify-between border-b border-line-strong pb-1.5">
            <span className="font-mono text-3xs uppercase tracking-[0.14em] text-ink-4">Surface · 0 cm</span>
            <span className="flex items-center gap-1.5 font-mono text-3xs uppercase tracking-[0.14em] text-lumin-deep">
              Descend
              <Icon name="arrow-down" size={12} />
            </span>
          </div>
        </div>
      </section>

      {/* ── The column ─────────────────────────────────────────────────── */}
      <section id="column" className="mx-auto w-full max-w-[96rem] px-gutter py-[clamp(2rem,5vw,3.5rem)]">
        <div className="grid gap-8 lg:grid-cols-[minmax(0,1fr)_minmax(0,1.05fr)] lg:gap-12">
          {/* Drawing. Sticky on wide screens so the strata stay in view while
              the numbers beside them scroll past. */}
          <div className="order-1 min-w-0 lg:sticky lg:top-[calc(var(--topbar-h)+2rem)] lg:self-start">
            <div className="panel panel--registered panel--sunk p-3 sm:p-4">
              <div className="mb-3 flex items-baseline justify-between gap-3">
                <h2 className="label">Soil column</h2>
                <span className="font-mono text-3xs text-ink-4">0 → 81 cm</span>
              </div>
              <Stratigraph
                layers={data?.layers ?? []}
                latitude={ground.latitude}
                longitude={ground.longitude}
                activeLayerId={activeLayer}
                loading={loading && !data}
                className="h-[clamp(20rem,52svh,34rem)]"
              />
              <p className="mt-3 border-t border-line-faint pt-2.5 text-2xs leading-relaxed text-ink-4">
                Strata are placed on a compressed depth scale so the thin upper bands stay legible —
                graduations mark 1, 3, 9, 27 and 81 cm. Darker means wetter. The filaments are drawn
                from the measured moisture and temperature of each band, not sketched in.
              </p>
            </div>
          </div>

          {/* Numbers. The accessible, interactive surface. */}
          <div className="order-2 flex min-w-0 flex-col gap-6">
            <Section
              eyebrow="Five depths"
              heading="What the soil is doing, band by band"
              lede="Open-Meteo reports water content for five depth bands and temperature at four fixed depths. They do not line up, so each band is paired with its nearest measured depth — and that depth is named, rather than hidden inside an interpolation."
              headingLevel={2}
            />

            {loading && !data ? (
              <LoadingBlock rows={5} label="Reading the soil column" />
            ) : error && !data ? (
              <ErrorBlock error={error} onRetry={reload} />
            ) : data ? (
              <LayerTable layers={data.layers} onActive={setActiveLayer} activeId={activeLayer} />
            ) : null}

            {data ? <SourceNote source="open-meteo" retrievedAt={retrievedAt} stale={stale} /> : null}
          </div>
        </div>
      </section>

      {/* ── The reading ────────────────────────────────────────────────── */}
      <section className="mx-auto w-full max-w-[96rem] px-gutter py-[clamp(2rem,5vw,3.5rem)]">
        <div className="grid gap-8 lg:grid-cols-[minmax(0,1.1fr)_minmax(0,1fr)] lg:gap-12">
          <Section
            eyebrow="Reading the numbers"
            heading="Whether this ground currently suits fungi"
            lede={
              <>
                <p>
                  Four measured variables, each mapped to a score by a stated curve, then weighted and
                  summed. That is the whole of it — there is no model, and nothing was trained on
                  anything.
                </p>
              </>
            }
          >
            <Reveal delay={60}>
              <Callout tone="caution" title="What this cannot tell you">
                Fruiting depends on mycelial maturity, substrate, host trees and species-specific
                triggers that no weather model can see. A high score means the abiotic conditions sit
                in a favourable range — nothing more.{' '}
                <strong className="text-ink">It is never evidence that anything is safe to eat.</strong>
              </Callout>
            </Reveal>
          </Section>

          <Reveal delay={90}>
            {loading && !data ? (
              <LoadingBlock rows={6} label="Computing conditions" />
            ) : (
              <ConditionsIndex index={conditions} />
            )}
          </Reveal>
        </div>
      </section>

      {/* ── Rain behind it ─────────────────────────────────────────────── */}
      {data ? (
        <section className="mx-auto w-full max-w-[96rem] px-gutter py-[clamp(2rem,5vw,3.5rem)]">
          <div className="grid gap-8 lg:grid-cols-[minmax(0,1fr)_minmax(0,1.4fr)] lg:gap-12">
            <Section
              eyebrow="Memory"
              heading="The rain behind this reading"
              lede="Fruiting follows sustained wetting, not a single wet hour. This is the three weeks the soil has just been through, and the week it is heading into."
            />
            <Reveal delay={60} className="panel p-5 sm:p-6">
              <div className="mb-5 grid grid-cols-3 gap-4">
                <Readout label="Last 24 h" value={decimal(data.rainfall.last24hMm, 1)} unit="mm" tone="water" size="md" />
                <Readout label="Last 7 days" value={decimal(data.rainfall.last7dMm, 1)} unit="mm" tone="water" size="md" />
                <Readout label="Last 14 days" value={decimal(data.rainfall.last14dMm, 1)} unit="mm" tone="water" size="md" />
              </div>
              <RainfallChart rainfall={data.rainfall} />
              <div className="mt-5 flex flex-wrap items-end justify-between gap-4 border-t border-line-faint pt-4">
                <div className="flex flex-col gap-1.5">
                  <span className="label">Air temperature, last 24 h</span>
                  <Sparkline
                    values={data.recent.map((point) => point.temperatureC)}
                    description="Air temperature over the last 24 hours"
                    width={160}
                    height={30}
                    tone="var(--color-rust)"
                  />
                </div>
                <div className="flex flex-col gap-1.5">
                  <span className="label">Surface moisture, last 24 h</span>
                  <Sparkline
                    values={data.recent.map((point) => point.shallowMoisture)}
                    description="Soil moisture in the top centimetre over the last 24 hours"
                    width={160}
                    height={30}
                    tone="var(--color-water)"
                  />
                </div>
              </div>
              <SourceNote source="open-meteo" retrievedAt={retrievedAt} stale={stale} className="mt-4" />
            </Reveal>
          </div>
        </section>
      ) : null}

      {/* ── Onward ─────────────────────────────────────────────────────── */}
      <section className="mx-auto w-full max-w-[96rem] px-gutter pb-[clamp(3rem,8vw,6rem)] pt-[clamp(1rem,3vw,2rem)]">
        <div className="grid gap-px border border-line bg-line sm:grid-cols-2">
          <OnwardCard
            to="/record"
            icon="spore"
            eyebrow="Next"
            title="What has been found here"
            body="Occurrence records for kingdom Fungi within a radius of this point — species, date, collector, dataset and licence, straight from GBIF."
          />
          <OnwardCard
            to="/deep"
            icon="seismic"
            eyebrow="Below"
            title="Movement under the soil"
            body="The column stops at 81 cm. Seismic hypocentres near these coordinates run tens of kilometres deeper."
          />
        </div>
      </section>
    </div>
  );
}

/**
 * A skeleton with the same row count and the same paddings as the readout it
 * stands in for. A generic three-bar placeholder is shorter than the content it
 * precedes, so the panel grows underneath it when data lands and everything
 * below jumps.
 */
function SurfaceSkeleton() {
  return (
    <div role="status" aria-live="polite" className="flex flex-col divide-y divide-line-faint px-4">
      <span className="sr-only">Reading surface conditions</span>
      {Array.from({ length: 5 }, (_, index) => (
        <div key={index} className="flex items-center justify-between gap-3 py-3">
          <span className="h-3 w-14 bg-line-faint" />
          <span className="h-3.5 w-20 bg-line-faint opacity-60" />
        </div>
      ))}
      <div className="flex items-center justify-between gap-3 py-3">
        <span className="h-3 w-40 bg-line-faint opacity-40" />
      </div>
    </div>
  );
}

function SurfaceRow({ label, value, note }: { label: string; value: string; note?: string }) {
  return (
    <div className="flex items-baseline justify-between gap-4 py-2.5">
      <dt className="label shrink-0">{label}</dt>
      <dd className="flex min-w-0 items-baseline justify-end gap-2 text-right">
        <span data-num className={cn('font-mono text-sm', value === DASH ? 'text-ink-4' : 'text-ink')}>
          {value}
        </span>
        {note ? <span className="truncate font-mono text-3xs text-ink-4">{note}</span> : null}
      </dd>
    </div>
  );
}

/**
 * The layer table.
 *
 * A real <table> because this is tabular data: it can be read linearly by a
 * screen reader, copied into a spreadsheet, and navigated with a keyboard.
 * Pointing at or focusing a row highlights the matching stratum in the drawing,
 * which is the only interaction the picture needs.
 */
function LayerTable({
  layers,
  activeId,
  onActive,
}: {
  layers: SoilLayer[];
  activeId: string | null;
  onActive: (id: string | null) => void;
}) {
  return (
    /* A horizontally scrolling region has to be reachable by keyboard, or a
       keyboard-only visitor cannot scroll it at all. */
    <div
      className="overflow-x-auto"
      role="region"
      aria-label="Soil column readings, scrollable"
      tabIndex={0}
    >
      <table className="w-full min-w-[30rem] border-collapse">
        <caption className="sr-only">
          Soil moisture and temperature by depth band
        </caption>
        <thead>
          <tr className="border-b border-line-strong">
            <th scope="col" className="label py-2 pr-3 text-left">Band</th>
            <th scope="col" className="label py-2 pr-3 text-right">Water</th>
            <th scope="col" className="label py-2 pr-3 text-right">Temp</th>
            <th scope="col" className="label py-2 text-right">Measured at</th>
          </tr>
        </thead>
        <tbody>
          {layers.map((layer) => {
            const active = activeId === layer.id;
            return (
              <tr
                key={layer.id}
                onMouseEnter={() => onActive(layer.id)}
                onMouseLeave={() => onActive(null)}
                onFocus={() => onActive(layer.id)}
                onBlur={() => onActive(null)}
                tabIndex={0}
                className={cn(
                  'border-b border-line-faint outline-none transition-colors',
                  active ? 'bg-lumin/[0.07]' : 'hover:bg-ground-2',
                  'focus-visible:bg-lumin/[0.07]',
                )}
              >
                <th scope="row" className="py-3 pr-3 text-left">
                  <span className="flex items-center gap-2">
                    <span
                      aria-hidden="true"
                      className={cn('inline-block h-3 w-1 transition-colors', active ? 'bg-lumin' : 'bg-line-strong')}
                    />
                    <span data-num className="font-mono text-sm text-ink">{layer.label}</span>
                  </span>
                </th>
                <td className="py-3 pr-3 text-right">
                  <span data-num className={cn('font-mono text-sm', layer.moisture === null ? 'text-ink-4' : 'text-water')}>
                    {volumetric(layer.moisture)}
                  </span>
                  <span className="ml-1 font-mono text-3xs text-ink-4">vol</span>
                </td>
                <td className="py-3 pr-3 text-right">
                  <span data-num className={cn('font-mono text-sm', layer.temperature === null ? 'text-ink-4' : 'text-rust')}>
                    {celsius(layer.temperature)}
                  </span>
                </td>
                <td data-num className="py-3 text-right font-mono text-3xs text-ink-4">
                  {layer.temperatureFromDepthCm} cm
                </td>
              </tr>
            );
          })}
        </tbody>
      </table>
    </div>
  );
}

function OnwardCard({
  to,
  icon,
  eyebrow,
  title,
  body,
}: {
  to: string;
  icon: 'spore' | 'seismic';
  eyebrow: string;
  title: string;
  body: string;
}) {
  return (
    <Link
      to={to}
      className="group flex flex-col gap-3 bg-ground-1 p-6 transition-colors hover:bg-ground-2 sm:p-8"
    >
      <span className="label flex items-center gap-2 text-lumin-deep">
        <Icon name={icon} size={14} />
        {eyebrow}
      </span>
      <span className="font-display text-xl font-medium text-ink transition-colors group-hover:text-lumin">
        {title}
      </span>
      <span className="max-w-[46ch] text-sm leading-relaxed text-ink-3">{body}</span>
      <span className="mt-1 flex items-center gap-1.5 font-mono text-3xs uppercase tracking-[0.12em] text-ink-4 transition-colors group-hover:text-lumin">
        Open
        <Icon name="chevron-right" size={12} />
      </span>
    </Link>
  );
}

