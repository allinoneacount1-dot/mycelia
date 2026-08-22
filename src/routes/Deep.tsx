import { useMemo, useState } from 'react';
import { useGround } from '../state/LocationContext';
import { useAsync } from '../lib/hooks/useAsync';
import { fetchSeismicEvents, type SeismicEvent } from '../data/usgs';
import { Readout, Tag } from '../components/primitives/Readout';
import { EmptyBlock, ErrorBlock, LoadingBlock, SourceNote, Callout } from '../components/primitives/States';
import { Reveal, Section } from '../components/primitives/Section';
import { formatPair } from '../lib/geo';
import { absoluteTime, decimal, integer, relativeTime, DASH } from '../lib/format';
import { cn } from '../lib/cn';

/**
 * DEEP
 *
 * The soil column ends at 81 cm. This is what is underneath it — real
 * hypocentres, tens of kilometres down, beneath the same coordinates. It is the
 * honest way to render depth on this site: not an effect, an axis.
 *
 * Quiet ground is the expected result for most of the planet and is presented
 * as a finding rather than as an error.
 */

const RADII = [100, 250, 500, 1000] as const;
const WINDOWS = [
  { label: '7 days', value: 7 },
  { label: '30 days', value: 30 },
  { label: '90 days', value: 90 },
  { label: '1 year', value: 365 },
] as const;
const MAGNITUDES = [1, 2.5, 4, 5] as const;

export default function Deep() {
  const { ground } = useGround();
  const [radiusKm, setRadiusKm] = useState<number>(500);
  const [days, setDays] = useState<number>(30);
  const [minMagnitude, setMinMagnitude] = useState<number>(2.5);

  const { data, error, loading, stale, retrievedAt, reload } = useAsync(
    (signal) =>
      fetchSeismicEvents({ latitude: ground.latitude, longitude: ground.longitude, radiusKm, days, minMagnitude }, signal),
    [ground.latitude, ground.longitude, radiusKm, days, minMagnitude],
  );

  const placeName = ground.label ?? formatPair(ground.latitude, ground.longitude);

  const stats = useMemo(() => {
    if (!data || data.length === 0) return null;
    const magnitudes = data.map((event) => event.magnitude).filter((value): value is number => value !== null);
    const depths = data.map((event) => event.depthKm).filter((value): value is number => value !== null);
    return {
      count: data.length,
      strongest: magnitudes.length ? Math.max(...magnitudes) : null,
      deepest: depths.length ? Math.max(...depths) : null,
      shallowest: depths.length ? Math.min(...depths) : null,
      latest: data[0]?.time ?? null,
    };
  }, [data]);

  return (
    <div className="mx-auto flex w-full max-w-[96rem] flex-col gap-8 px-gutter py-[clamp(2rem,6vw,4rem)]">
      <Section
        eyebrow="Deep"
        heading={`What moves beneath ${placeName}`}
        lede="The soil column reaches 81 centimetres. Seismic hypocentres sit thousands of times deeper. These are the events the USGS has located near this point, on the same vertical axis the Descent uses — just at a scale where centimetres become kilometres."
        headingLevel={1}
      />

      <Reveal delay={50}>
        <form className="panel flex flex-col gap-4 p-4 sm:p-5" onSubmit={(event) => event.preventDefault()}>
          <div className="grid gap-4 sm:grid-cols-3">
            <Control id="deep-radius" label="Radius" value={radiusKm} onChange={setRadiusKm} options={RADII.map((r) => ({ label: `${r} km`, value: r }))} />
            <Control id="deep-window" label="Window" value={days} onChange={setDays} options={WINDOWS.map((w) => ({ label: w.label, value: w.value }))} />
            <Control id="deep-mag" label="Minimum magnitude" value={minMagnitude} onChange={setMinMagnitude} options={MAGNITUDES.map((m) => ({ label: `M ${m.toFixed(1)}`, value: m }))} />
          </div>
        </form>
      </Reveal>

      {loading && !data ? (
        <LoadingBlock rows={5} label="Querying seismic catalogue" />
      ) : error && !data ? (
        <ErrorBlock error={error} onRetry={reload} />
      ) : data && data.length === 0 ? (
        <EmptyBlock
          title="Quiet ground"
          body={`No earthquake of magnitude ${minMagnitude.toFixed(1)} or greater was located within ${radiusKm} km of here in the last ${days} days. For most of the planet, most of the time, that is the normal reading — not a failure to find data. Widen the radius or the window to reach into a more active region.`}
          action={
            <button type="button" className="btn btn--sm" onClick={() => { setRadiusKm(1000); setDays(365); setMinMagnitude(1); }}>
              Widen to 1,000 km over a year
            </button>
          }
        />
      ) : data && stats ? (
        <>
          <Reveal delay={60}>
            <div className="grid grid-cols-2 gap-x-6 gap-y-5 border-y border-line py-5 lg:grid-cols-4">
              <Readout label="Events located" value={integer(stats.count)} size="md" />
              <Readout label="Strongest" value={stats.strongest === null ? DASH : `M ${stats.strongest.toFixed(1)}`} tone="rust" size="md" />
              <Readout label="Deepest hypocentre" value={decimal(stats.deepest, 0)} unit="km" size="md" />
              <Readout label="Most recent" value={relativeTime(stats.latest)} tone="quiet" size="md" />
            </div>
          </Reveal>

          <Reveal delay={80} className="panel panel--sunk p-4 sm:p-5">
            <div className="mb-4 flex flex-wrap items-baseline justify-between gap-2">
              <h2 className="label">Depth section</h2>
              <p className="font-mono text-3xs text-ink-4">distance from your ground → · depth ↓ · circle area ∝ magnitude</p>
            </div>
            <DepthSection events={data} radiusKm={radiusKm} />
          </Reveal>

          <Reveal delay={100} className="min-w-0">
            <div
              className="overflow-x-auto"
              role="region"
              aria-label="Seismic events, scrollable"
              tabIndex={0}
            >
            <table className="w-full min-w-[44rem] border-collapse">
              <caption className="sr-only">Seismic events near the selected ground</caption>
              <thead>
                <tr className="border-b border-line-strong">
                  <th scope="col" className="label py-2 pr-3 text-left">Magnitude</th>
                  <th scope="col" className="label py-2 pr-3 text-left">Place</th>
                  <th scope="col" className="label py-2 pr-3 text-right">Depth</th>
                  <th scope="col" className="label py-2 pr-3 text-right">Distance</th>
                  <th scope="col" className="label py-2 pr-3 text-right">When</th>
                  <th scope="col" className="label py-2 text-left">Status</th>
                </tr>
              </thead>
              <tbody>
                {data.slice(0, 40).map((event) => (
                  <tr key={event.id} className="border-b border-line-faint transition-colors hover:bg-ground-2">
                    <td className="py-2.5 pr-3">
                      <span data-num className={cn('font-mono text-sm', (event.magnitude ?? 0) >= 5 ? 'text-alert' : (event.magnitude ?? 0) >= 4 ? 'text-rust' : 'text-ink')}>
                        {event.magnitude === null ? DASH : event.magnitude.toFixed(1)}
                      </span>
                      {event.magnitudeType ? <span className="ml-1 font-mono text-3xs text-ink-4">{event.magnitudeType}</span> : null}
                    </td>
                    <td className="max-w-[22rem] truncate py-2.5 pr-3 text-sm text-ink-2">
                      {event.url ? (
                        <a href={event.url} target="_blank" rel="noopener noreferrer" className="underline decoration-line-strong underline-offset-4 hover:text-lumin hover:decoration-lumin">
                          {event.place ?? 'Unnamed location'}
                        </a>
                      ) : (
                        (event.place ?? 'Unnamed location')
                      )}
                    </td>
                    <td data-num className="py-2.5 pr-3 text-right font-mono text-sm text-ink-2">{decimal(event.depthKm, 1)} km</td>
                    <td data-num className="py-2.5 pr-3 text-right font-mono text-sm text-ink-3">{event.distanceKm === null ? DASH : `${integer(event.distanceKm)} km`}</td>
                    <td className="py-2.5 pr-3 text-right">
                      <span className="font-mono text-3xs text-ink-3" title={absoluteTime(event.time)}>{relativeTime(event.time)}</span>
                    </td>
                    <td className="py-2.5">
                      <Tag tone={event.status === 'reviewed' ? 'lumin' : 'neutral'}>{event.status ?? 'unknown'}</Tag>
                    </td>
                  </tr>
                ))}
              </tbody>
            </table>
            </div>
          </Reveal>

          {data.length > 40 ? (
            <p className="font-mono text-3xs text-ink-4">
              Showing the 40 most recent of {integer(data.length)} events returned. Narrow the window or
              raise the minimum magnitude to see fewer, larger events.
            </p>
          ) : null}

          <Callout>
            Magnitudes and depths for recent events are automatic solutions and get revised. The status
            column says which have been checked by a person. Depth is the hypocentre and is poorly
            constrained for small events far from a seismic station.
          </Callout>

          <SourceNote source="usgs" retrievedAt={retrievedAt} stale={stale} />
        </>
      ) : null}
    </div>
  );
}

function Control<T extends number>({
  id,
  label,
  value,
  onChange,
  options,
}: {
  id: string;
  label: string;
  value: T;
  onChange: (value: T) => void;
  options: Array<{ label: string; value: T }>;
}) {
  return (
    <div className="flex flex-col gap-1.5">
      <label htmlFor={id} className="label">{label}</label>
      <select id={id} className="field" value={value} onChange={(event) => onChange(Number(event.target.value) as T)}>
        {options.map((option) => (
          <option key={option.value} value={option.value}>{option.label}</option>
        ))}
      </select>
    </div>
  );
}

/**
 * A depth section: horizontal distance from the chosen ground, vertical depth.
 * This is how seismologists actually draw a hypocentre distribution, and it
 * continues the Descent's vertical axis at a scale where 81 cm is a rounding
 * error. The equivalent table above carries the same numbers.
 */
function DepthSection({ events, radiusKm }: { events: SeismicEvent[]; radiusKm: number }) {
  const usable = events.filter((event) => event.depthKm !== null && event.distanceKm !== null);
  const maxDepth = Math.max(30, ...usable.map((event) => event.depthKm ?? 0));

  const width = 100;
  const height = 44;
  const padTop = 3;
  const plotHeight = height - padTop - 5;

  const depthTicks = [0, maxDepth / 2, maxDepth];

  return (
    <div>
      <svg viewBox={`0 0 ${width} ${height}`} className="h-[13rem] w-full" preserveAspectRatio="none" aria-hidden="true" focusable="false">
        {depthTicks.map((depth) => {
          const y = padTop + (depth / maxDepth) * plotHeight;
          return <line key={depth} x1={0} x2={width} y1={y} y2={y} stroke="var(--color-line-faint)" strokeWidth={0.25} />;
        })}
        {usable.map((event) => {
          const x = ((event.distanceKm ?? 0) / radiusKm) * width;
          const y = padTop + ((event.depthKm ?? 0) / maxDepth) * plotHeight;
          const magnitude = event.magnitude ?? 1;
          // Area proportional to magnitude keeps the visual weighting honest.
          const r = Math.max(0.5, Math.sqrt(Math.max(0.2, magnitude)) * 0.62);
          return (
            <circle
              key={event.id}
              cx={Math.min(width - 0.5, x)}
              cy={Math.min(height - 1, y)}
              r={r}
              fill={magnitude >= 5 ? 'var(--color-alert)' : magnitude >= 4 ? 'var(--color-rust)' : 'var(--color-lumin)'}
              fillOpacity={0.55}
              stroke={magnitude >= 5 ? 'var(--color-alert)' : 'var(--color-lumin-deep)'}
              strokeWidth={0.18}
              vectorEffect="non-scaling-stroke"
            />
          );
        })}
      </svg>
      <div className="mt-1 flex justify-between font-mono text-3xs text-ink-4">
        <span>0 km</span>
        <span>surface → {integer(maxDepth)} km depth</span>
        <span>{integer(radiusKm)} km</span>
      </div>
    </div>
  );
}
