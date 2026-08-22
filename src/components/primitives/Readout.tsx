import { cn } from '../../lib/cn';
import { DASH } from '../../lib/format';

/**
 * Readouts: the small vocabulary every measured value on the site is drawn
 * from. Keeping them here is what stops a "0.34 m³/m³" on one page looking
 * unrelated to a "0.34 m³/m³" on another.
 */

export function Readout({
  label,
  value,
  unit,
  note,
  tone = 'default',
  size = 'md',
  className,
}: {
  label: string;
  value: string;
  unit?: string;
  note?: string;
  tone?: 'default' | 'lumin' | 'water' | 'rust' | 'quiet';
  size?: 'sm' | 'md' | 'lg';
  className?: string;
}) {
  const toneClass = {
    default: 'text-ink',
    lumin: 'text-lumin',
    water: 'text-water',
    rust: 'text-rust',
    quiet: 'text-ink-3',
  }[tone];

  const sizeClass = { sm: 'text-md', md: 'text-xl', lg: 'text-3xl' }[size];
  const missing = value === DASH;

  return (
    <div className={cn('flex flex-col gap-1', className)}>
      <span className="label">{label}</span>
      <span className="flex items-baseline gap-1.5">
        <span
          data-num
          className={cn(
            'font-mono leading-none',
            sizeClass,
            missing ? 'text-ink-4' : toneClass,
            size === 'lg' && 'font-display font-medium tracking-tight',
          )}
        >
          {value}
        </span>
        {unit && !missing ? <span className="font-mono text-2xs text-ink-4">{unit}</span> : null}
      </span>
      {note ? <span className="text-2xs text-ink-4 leading-snug">{note}</span> : null}
    </div>
  );
}

/**
 * A horizontal bar. `value` is 0–1. Always paired with the real number beside
 * it — the bar is a comparison aid, never the only way to read the figure.
 */
export function Meter({
  value,
  tone = 'lumin',
  label,
  className,
  height = 4,
}: {
  value: number | null;
  tone?: 'lumin' | 'water' | 'rust' | 'horizon';
  label: string;
  className?: string;
  height?: number;
}) {
  const clamped = value === null ? null : Math.min(1, Math.max(0, value));
  const toneVar = {
    lumin: 'var(--color-lumin)',
    water: 'var(--color-water)',
    rust: 'var(--color-rust)',
    horizon: 'var(--color-horizon-b)',
  }[tone];

  return (
    <div
      className={cn('relative w-full overflow-hidden bg-line-faint', className)}
      style={{ height }}
      role="meter"
      aria-valuenow={clamped === null ? undefined : Math.round(clamped * 100)}
      aria-valuemin={0}
      aria-valuemax={100}
      aria-label={label}
      aria-valuetext={clamped === null ? 'No reading' : `${Math.round(clamped * 100)} per cent`}
    >
      {clamped === null ? (
        <div className="hatch absolute inset-0 opacity-60" />
      ) : (
        <div
          className="h-full origin-left"
          style={{
            width: `${clamped * 100}%`,
            background: toneVar,
            transition: 'width calc(var(--dur-3) * var(--motion)) var(--ease-out)',
          }}
        />
      )}
    </div>
  );
}

export function Tag({
  children,
  tone = 'neutral',
  className,
}: {
  children: React.ReactNode;
  tone?: 'neutral' | 'lumin' | 'water' | 'rust' | 'alert';
  className?: string;
}) {
  const toneClass = {
    neutral: 'border-line text-ink-3',
    lumin: 'border-lumin-dim text-lumin',
    water: 'border-water-dim text-water',
    rust: 'border-rust/40 text-rust',
    alert: 'border-alert/50 text-alert',
  }[tone];

  return (
    <span
      className={cn(
        'inline-flex items-center gap-1 border px-1.5 py-0.5 font-mono text-3xs uppercase tracking-[0.12em] whitespace-nowrap',
        toneClass,
        className,
      )}
    >
      {children}
    </span>
  );
}

/**
 * A sparkline over a real series. Nulls break the line rather than being
 * interpolated across, because a gap in the data is information.
 */
export function Sparkline({
  values,
  width = 120,
  height = 28,
  tone = 'var(--color-lumin)',
  description,
  className,
}: {
  values: Array<number | null>;
  width?: number;
  height?: number;
  tone?: string;
  description: string;
  className?: string;
}) {
  const present = values.filter((v): v is number => v !== null);
  if (present.length < 2) {
    return (
      <div
        className={cn('hatch border border-line-faint', className)}
        style={{ width, height }}
        role="img"
        aria-label={`${description}: not enough data to draw`}
      />
    );
  }

  const min = Math.min(...present);
  const max = Math.max(...present);
  const span = max - min || 1;
  const stepX = width / Math.max(1, values.length - 1);

  // Build separate subpaths so a null genuinely interrupts the trace.
  const segments: string[] = [];
  let current: string[] = [];
  values.forEach((value, index) => {
    if (value === null) {
      if (current.length > 1) segments.push(current.join(' '));
      current = [];
      return;
    }
    const x = (index * stepX).toFixed(2);
    const y = (height - ((value - min) / span) * (height - 2) - 1).toFixed(2);
    current.push(`${current.length === 0 ? 'M' : 'L'}${x},${y}`);
  });
  if (current.length > 1) segments.push(current.join(' '));

  return (
    <svg
      viewBox={`0 0 ${width} ${height}`}
      width={width}
      height={height}
      className={className}
      role="img"
      aria-label={`${description}. Range ${min.toFixed(2)} to ${max.toFixed(2)}.`}
      preserveAspectRatio="none"
    >
      <path d={segments.join(' ')} fill="none" stroke={tone} strokeWidth={1.25} strokeLinecap="square" vectorEffect="non-scaling-stroke" />
    </svg>
  );
}
