import type { ReactNode } from 'react';
import { cn } from '../../lib/cn';
import { useReveal } from '../../lib/hooks/useReveal';

/** Fades a block in once, on first sight. Transform and opacity only. */
export function Reveal({
  children,
  delay = 0,
  className,
  as: Tag = 'div',
}: {
  children: ReactNode;
  delay?: number;
  className?: string;
  as?: 'div' | 'section' | 'li' | 'article' | 'header';
}) {
  const { ref, shown } = useReveal<HTMLDivElement>();
  return (
    <Tag
      ref={ref as never}
      className={cn('reveal', className)}
      data-shown={shown}
      style={{ ['--reveal-delay' as string]: `${delay}ms` }}
    >
      {children}
    </Tag>
  );
}

/**
 * A page section. The eyebrow/heading/lede triad is fixed so vertical rhythm
 * stays identical across routes without every page re-deciding it.
 */
export function Section({
  id,
  eyebrow,
  heading,
  lede,
  children,
  className,
  headingLevel = 2,
}: {
  id?: string;
  eyebrow?: string;
  heading?: string;
  lede?: ReactNode;
  children?: ReactNode;
  className?: string;
  /** Use 1 for the section that is the page's title. Every route needs one. */
  headingLevel?: 1 | 2 | 3;
}) {
  const Heading = headingLevel === 1 ? 'h1' : headingLevel === 2 ? 'h2' : 'h3';
  return (
    <section id={id} className={cn('flex flex-col gap-6', className)}>
      {(eyebrow || heading || lede) && (
        <Reveal className="flex flex-col gap-3">
          {eyebrow ? (
            <p className="label flex items-center gap-2 text-lumin-deep">
              <span aria-hidden="true" className="inline-block h-px w-6 bg-lumin-dim" />
              {eyebrow}
            </p>
          ) : null}
          {heading ? (
            <Heading
              className={
                headingLevel === 1
                  ? 'max-w-[19ch] font-display text-4xl font-medium leading-[0.98] tracking-[-0.02em] text-ink'
                  : 'max-w-[22ch] font-display text-2xl font-medium tracking-[-0.015em] text-ink'
              }
            >
              {heading}
            </Heading>
          ) : null}
          {lede ? <div className="max-w-[62ch] text-md text-ink-2 leading-relaxed">{lede}</div> : null}
        </Reveal>
      )}
      {children}
    </section>
  );
}
