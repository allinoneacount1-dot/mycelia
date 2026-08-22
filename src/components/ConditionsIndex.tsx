import { useState } from 'react';
import type { ConditionsIndex as Index } from '../data/conditions';
import { INDEX_DISCLAIMER } from '../data/conditions';
import { Meter, Tag } from './primitives/Readout';
import { Icon } from './Icon';
import { cn } from '../lib/cn';
import { decimal, DASH } from '../lib/format';
import { Link } from 'react-router-dom';

/**
 * The conditions index, shown with its own workings.
 *
 * A single composite number is the easiest thing in the world to fake, so this
 * component refuses to show one on its own. The band, every input, every
 * normalised score and every weight are on the same screen, and the arithmetic
 * that turns them into the headline figure is one expandable click away. If a
 * factor had no data, it says so and the score is renormalised over what
 * remained rather than quietly counting the gap as zero.
 */
export function ConditionsIndex({ index, className }: { index: Index; className?: string }) {
  const [showWorkings, setShowWorkings] = useState(false);

  const bandTone = {
    unknown: 'neutral',
    dormant: 'neutral',
    stirring: 'water',
    active: 'lumin',
    peak: 'lumin',
  }[index.band] as 'neutral' | 'water' | 'lumin';

  return (
    <div className={cn('panel panel--raised', className)}>
      <div className="flex flex-col gap-5 p-5 sm:p-6">
        <div className="flex flex-wrap items-end justify-between gap-4">
          <div className="flex flex-col gap-1.5">
            <span className="label">Conditions index</span>
            <span className="flex items-baseline gap-2.5">
              <span
                data-num
                className={cn(
                  'font-display text-5xl font-medium leading-none tracking-tight',
                  index.score === null ? 'text-ink-4' : bandTone === 'lumin' ? 'text-lumin' : 'text-ink',
                )}
              >
                {index.score === null ? DASH : index.score}
              </span>
              <span className="font-mono text-2xs text-ink-4">/ 100</span>
            </span>
          </div>
          <div className="flex flex-col items-start gap-2 sm:items-end">
            <Tag tone={bandTone}>{index.bandLabel}</Tag>
            <p className="max-w-[30ch] text-sm text-ink-3 sm:text-right">{index.reading}</p>
          </div>
        </div>

        {index.available < 4 && index.available > 0 ? (
          <p className="border-l-2 border-l-rust bg-rust/[0.06] py-1.5 pl-2.5 text-2xs text-ink-2">
            {4 - index.available} of 4 inputs were unavailable. The score is renormalised over the
            {index.available === 1 ? ' one' : ` ${index.available}`} that returned.
          </p>
        ) : null}

        <ul className="flex flex-col divide-y divide-line-faint border-t border-line-faint">
          {index.factors.map((factor) => (
            <li key={factor.id} className="flex flex-col gap-2 py-3">
              <div className="flex items-baseline justify-between gap-3">
                <span className="text-sm text-ink">{factor.label}</span>
                <span className="flex items-baseline gap-2 whitespace-nowrap">
                  <span data-num className="font-mono text-sm text-ink-2">
                    {factor.raw === null
                      ? DASH
                      : factor.id === 'moisture'
                        ? decimal(factor.raw, 3)
                        : decimal(factor.raw, factor.id === 'humidity' ? 0 : 1)}
                  </span>
                  <span className="font-mono text-3xs text-ink-4">{factor.unit}</span>
                </span>
              </div>
              <div className="flex items-center gap-3">
                <Meter
                  value={factor.score}
                  tone={factor.id === 'temperature' ? 'rust' : factor.id === 'humidity' ? 'water' : 'lumin'}
                  label={`${factor.label} score`}
                  className="flex-1"
                />
                <span data-num className="w-16 shrink-0 text-right font-mono text-3xs text-ink-4">
                  {factor.score === null ? 'no data' : `${Math.round(factor.score * 100)}%`}
                </span>
                <span data-num className="w-10 shrink-0 text-right font-mono text-3xs text-ink-4">
                  ×{factor.weight.toFixed(2)}
                </span>
              </div>
              {showWorkings ? (
                <p className="text-2xs leading-relaxed text-ink-3">
                  <span className="text-ink-2">{factor.meaning}</span> Curve: {factor.curve}.{' '}
                  {factor.rationale}
                </p>
              ) : null}
            </li>
          ))}
        </ul>

        <div className="flex flex-wrap items-center gap-3">
          <button
            type="button"
            className="btn btn--sm btn--quiet"
            onClick={() => setShowWorkings((open) => !open)}
            aria-expanded={showWorkings}
          >
            <Icon name={showWorkings ? 'chevron-down' : 'chevron-right'} size={13} />
            {showWorkings ? 'Hide the workings' : 'Show the workings'}
          </button>
          <Link to="/method#index" className="font-mono text-3xs uppercase tracking-[0.12em] text-ink-4 underline decoration-line-strong underline-offset-4 hover:text-lumin">
            Full method
          </Link>
        </div>

        <p className="border-t border-line-faint pt-3 text-2xs leading-relaxed text-ink-4">{INDEX_DISCLAIMER}</p>
      </div>
    </div>
  );
}
