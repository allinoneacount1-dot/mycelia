import type { RainfallHistory } from '../data/openMeteo';
import { cn } from '../lib/cn';
import { decimal } from '../lib/format';

/**
 * Fourteen days behind, a week ahead.
 *
 * The split between what has already happened and what is only predicted is
 * drawn, not described: past days are solid, forecast days are outlined. A
 * reader can see at a glance which half of the chart is a claim about the world
 * and which half is a claim about a model.
 *
 * The SVG is hidden from assistive technology and the same numbers are exposed
 * as a real table, so nothing depends on being able to see the bars.
 */
export function RainfallChart({ rainfall, className }: { rainfall: RainfallHistory; className?: string }) {
  const days = rainfall.daily;
  if (days.length === 0) return null;

  const max = Math.max(1, ...days.map((day) => day.mm ?? 0));
  const width = 100;
  const height = 34;
  const gap = 0.6;
  const barWidth = width / days.length - gap;

  return (
    <div className={cn('flex flex-col gap-2', className)}>
      <svg
        viewBox={`0 0 ${width} ${height}`}
        className="h-[4.5rem] w-full"
        preserveAspectRatio="none"
        aria-hidden="true"
        focusable="false"
      >
        {/* baseline */}
        <line x1={0} x2={width} y1={height - 0.4} y2={height - 0.4} stroke="var(--color-line-strong)" strokeWidth={0.4} />
        {days.map((day, index) => {
          const value = day.mm ?? 0;
          const barHeight = value === 0 ? 0.5 : Math.max(0.8, (value / max) * (height - 3));
          const x = index * (barWidth + gap);
          return (
            <rect
              key={day.date}
              x={x}
              y={height - 0.6 - barHeight}
              width={barWidth}
              height={barHeight}
              fill={day.isPast ? 'var(--color-water)' : 'none'}
              stroke={day.isPast ? 'none' : 'var(--color-water-deep)'}
              strokeWidth={0.4}
              opacity={day.isPast ? 0.85 : 1}
            />
          );
        })}
      </svg>

      <div className="flex items-center justify-between font-mono text-3xs text-ink-4">
        <span>14 days back</span>
        <span className="flex items-center gap-3">
          <span className="flex items-center gap-1.5">
            <span aria-hidden="true" className="inline-block h-2 w-2 bg-water opacity-85" />
            past
          </span>
          <span className="flex items-center gap-1.5">
            <span aria-hidden="true" className="inline-block h-2 w-2 border border-water-deep" />
            forecast
          </span>
        </span>
        <span>7 ahead</span>
      </div>

      <table className="sr-only">
        <caption>Daily precipitation, millimetres</caption>
        <thead>
          <tr>
            <th scope="col">Date</th>
            <th scope="col">Precipitation (mm)</th>
            <th scope="col">Status</th>
          </tr>
        </thead>
        <tbody>
          {days.map((day) => (
            <tr key={day.date}>
              <th scope="row">{day.date}</th>
              <td>{decimal(day.mm, 1)}</td>
              <td>{day.isPast ? 'Past' : 'Forecast'}</td>
            </tr>
          ))}
        </tbody>
      </table>
    </div>
  );
}
