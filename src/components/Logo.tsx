import { cn } from '../lib/cn';

/**
 * The mark.
 *
 * A mushroom silhouette is the obvious move and therefore the wrong one — it is
 * what every fungal logo already is. This draws the instrument instead: four
 * strata with a single filament threading down through all of them. It is the
 * stratigraph reduced to six strokes, so the identity and the live drawing on
 * the Descent are the same idea at two scales.
 *
 * An earlier draft used a horizontal rule over branching roots and had to be
 * abandoned: at small sizes it read as the CJK character 不. Stacked strata
 * avoid that collision entirely.
 *
 * Drawn on the same 24-unit grid as the icon set, with square caps and mitred
 * joins. The strata sit at reduced opacity against a full-strength filament, so
 * the mark keeps its hierarchy while staying a single colour — which is what
 * lets it work as a favicon, knocked out of a light background, or anywhere
 * currentColor happens to land.
 */

const STRATA = 'M2.5 5h19M3 10h18M4 15h16M6 20h12';
const FILAMENT = 'M9.5 2 13 7.5 9.5 12.5 13 17.5 10 22.5';

export function LogoMark({ size = 24, className }: { size?: number; className?: string }) {
  return (
    <svg
      viewBox="0 0 24 24"
      width={size}
      height={size}
      className={className}
      fill="none"
      stroke="currentColor"
      strokeWidth={1.6}
      strokeLinecap="square"
      strokeLinejoin="miter"
      aria-hidden="true"
      focusable="false"
    >
      <path d={STRATA} opacity={0.5} />
      <path d={FILAMENT} />
    </svg>
  );
}

export function Logotype({ className, markSize = 22 }: { className?: string; markSize?: number }) {
  return (
    <span className={cn('inline-flex items-center gap-2.5', className)}>
      <LogoMark size={markSize} className="text-lumin" />
      <span className="font-display text-md font-medium uppercase tracking-[0.22em] text-ink">
        Mycelia
      </span>
    </span>
  );
}
