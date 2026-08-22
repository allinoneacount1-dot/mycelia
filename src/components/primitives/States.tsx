import type { ReactNode } from 'react';
import { cn } from '../../lib/cn';
import { Icon } from '../Icon';
import type { ApiError } from '../../lib/http';
import { relativeTime } from '../../lib/format';
import { sourceById, type DataSource } from '../../data/sources';

/**
 * The four states every data view must be able to show. They are components,
 * not ad-hoc markup, so "loading" looks the same everywhere and no view can
 * quietly forget to handle one of them.
 */

export function LoadingBlock({ rows = 3, label, className }: { rows?: number; label: string; className?: string }) {
  return (
    <div className={cn('flex flex-col gap-2', className)} role="status" aria-live="polite">
      <span className="sr-only">{label}</span>
      {Array.from({ length: rows }, (_, index) => (
        <div
          key={index}
          className="h-3 bg-line-faint"
          style={{
            width: `${88 - index * 11}%`,
            // Opacity only. A sweeping gradient shimmer is the house style of
            // every template on the internet; a warming instrument is quieter.
            animation: 'mycelia-breathe calc(1600ms + var(--motion) * 0ms) var(--ease-inout) infinite',
            animationDelay: `${index * 120}ms`,
            opacity: 0.5,
          }}
        />
      ))}
      <style>{`@keyframes mycelia-breathe{0%,100%{opacity:.28}50%{opacity:.62}}`}</style>
    </div>
  );
}

export function ErrorBlock({
  error,
  onRetry,
  className,
}: {
  error: ApiError;
  onRetry?: () => void;
  className?: string;
}) {
  return (
    <div className={cn('panel panel--sunk p-5 flex flex-col gap-3', className)} role="alert">
      <div className="flex items-start gap-2.5">
        <Icon name="alert" size={18} className="text-rust mt-0.5" />
        <div className="flex flex-col gap-1">
          <p className="label text-rust">Could not read</p>
          <p className="text-sm text-ink-2 max-w-[52ch]">{error.humanMessage}</p>
        </div>
      </div>
      {onRetry && error.retryable ? (
        <button type="button" className="btn btn--sm self-start" onClick={onRetry}>
          <Icon name="refresh" size={13} />
          Try again
        </button>
      ) : null}
    </div>
  );
}

export function EmptyBlock({
  title,
  body,
  action,
  className,
}: {
  title: string;
  body: string;
  action?: ReactNode;
  className?: string;
}) {
  return (
    <div className={cn('panel panel--sunk p-6 flex flex-col items-start gap-3', className)}>
      <div className="hatch h-8 w-16 border border-line-faint" aria-hidden="true" />
      <div className="flex flex-col gap-1.5">
        <p className="font-display text-lg text-ink">{title}</p>
        <p className="text-sm text-ink-3 max-w-[54ch]">{body}</p>
      </div>
      {action}
    </div>
  );
}

export function Callout({
  tone = 'info',
  title,
  children,
  className,
}: {
  tone?: 'info' | 'caution';
  title?: string;
  children: ReactNode;
  className?: string;
}) {
  const isCaution = tone === 'caution';
  return (
    <div
      className={cn(
        'flex gap-2.5 border-l-2 py-2.5 pl-3 pr-3',
        isCaution ? 'border-l-rust bg-rust/[0.06]' : 'border-l-lumin-dim bg-lumin/[0.04]',
        className,
      )}
    >
      <Icon
        name={isCaution ? 'alert' : 'info'}
        size={15}
        className={cn('mt-0.5', isCaution ? 'text-rust' : 'text-lumin-deep')}
      />
      <div className="flex flex-col gap-1">
        {title ? <p className={cn('label', isCaution ? 'text-rust' : 'text-lumin-deep')}>{title}</p> : null}
        <div className="text-sm text-ink-2 leading-relaxed [&_a]:underline [&_a]:decoration-ink-4 hover:[&_a]:decoration-lumin">
          {children}
        </div>
      </div>
    </div>
  );
}

/**
 * The attribution line. It carries the licence-required credit, the time the
 * value was actually retrieved, and — when the network failed and a cached
 * value is on screen — says so plainly instead of letting an old number pass
 * for a live one.
 */
export function SourceNote({
  source,
  retrievedAt,
  stale,
  compact = false,
  className,
}: {
  source: DataSource['id'];
  retrievedAt: number | null;
  stale?: boolean;
  /** Drops the licence label. Use only where it is stated nearby. */
  compact?: boolean;
  className?: string;
}) {
  const meta = sourceById(source);
  return (
    <p className={cn('flex flex-wrap items-center gap-x-2 gap-y-1 font-mono text-3xs text-ink-4', className)}>
      <a
        href={meta.attributionUrl}
        target="_blank"
        rel="noopener noreferrer"
        className="underline decoration-line-strong underline-offset-2 hover:text-lumin hover:decoration-lumin"
      >
        {meta.attribution}
      </a>
      {compact ? null : (
        <>
          <span aria-hidden="true">·</span>
          <span>{meta.licence}</span>
        </>
      )}
      {retrievedAt ? (
        <>
          <span aria-hidden="true">·</span>
          <span>read {relativeTime(retrievedAt)}</span>
        </>
      ) : null}
      {stale ? (
        <span className="border border-rust/40 px-1 text-rust uppercase tracking-[0.1em]">
          cached — network unreachable
        </span>
      ) : null}
    </p>
  );
}
