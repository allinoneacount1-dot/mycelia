/**
 * The icon set.
 *
 * Drawn here rather than pulled from a library for two reasons. First, weight:
 * the previous build loaded the full Material Symbols variable font — hundreds
 * of kilobytes — to draw eleven glyphs. Second, and more important, house
 * style: every icon library on the shelf uses round caps and round joins, which
 * is precisely why interfaces built from them all look related. These are drawn
 * on a 24-unit grid with square caps and mitred joins, so they read as
 * draughtsman's marks and sit with the hairline rules and registration marks
 * instead of fighting them.
 */

export type IconName =
  | 'search'
  | 'locate'
  | 'close'
  | 'chevron-down'
  | 'chevron-left'
  | 'chevron-right'
  | 'arrow-down'
  | 'arrow-up-right'
  | 'refresh'
  | 'alert'
  | 'info'
  | 'check'
  | 'strata'
  | 'seismic'
  | 'droplet'
  | 'thermometer'
  | 'spore'
  | 'motion'
  | 'command'
  | 'menu'
  | 'image';

const PATHS: Record<IconName, string> = {
  search: 'M4 10.5a6.5 6.5 0 1 0 13 0 6.5 6.5 0 0 0-13 0ZM15.2 15.2 21 21',
  locate: 'M12 3v3M12 18v3M3 12h3M18 12h3M6.5 12a5.5 5.5 0 1 0 11 0 5.5 5.5 0 0 0-11 0ZM12 11v2',
  close: 'M5 5l14 14M19 5 5 19',
  'chevron-down': 'M5 9l7 7 7-7',
  'chevron-left': 'M15 4l-7 8 7 8',
  'chevron-right': 'M9 4l7 8-7 8',
  'arrow-down': 'M12 3v18M5 14l7 7 7-7',
  'arrow-up-right': 'M7 17 17 7M8 7h9v9',
  refresh: 'M20 5v5h-5M4 19v-5h5M19.4 9A8 8 0 0 0 5.1 7.8M4.6 15A8 8 0 0 0 18.9 16.2',
  alert: 'M12 3 22 20H2L12 3ZM12 10v5M12 17.5v.5',
  info: 'M12 3a9 9 0 1 0 0 18 9 9 0 0 0 0-18ZM12 11v6M12 7.5v.5',
  check: 'M4 12.5 9.5 18 20 6',
  // Four strata with a probe descending through them.
  strata: 'M3 6h18M3 11h18M3 16h18M3 21h18M12 2v20',
  // A seismogram trace.
  seismic: 'M2 12h3l2-7 3 15 3-11 2 5 2-2h5',
  droplet: 'M12 3 6.5 11a5.5 5.5 0 1 0 11 0L12 3Z',
  thermometer: 'M14 14.8V4a2 2 0 1 0-4 0v10.8a4 4 0 1 0 4 0ZM12 8v8',
  // A cap and a stipe. The splayed gill strokes an earlier draft carried made
  // it read as a stool at nav size; a plain dome does not.
  spore: 'M3.5 11.5a8.5 6 0 0 1 17 0Z M12 11.5v9.5 M9 21h6',
  motion: 'M3 12h4M10 12h4M17 12h4M5 7v10M12 5v14M19 7v10',
  command: 'M8 3H6a3 3 0 1 0 3 3V6m6-3h2a3 3 0 1 1-3 3V6M9 18H6a3 3 0 1 1 3-3v3m6 3h3a3 3 0 1 0-3-3v3M9 9h6v6H9z',
  menu: 'M3 6h18M3 12h18M3 18h18',
  image: 'M3 4h18v16H3zM3 16l5-5 4 4 3-3 6 6',
};

export interface IconProps {
  name: IconName;
  /** Rendered size in px. Icons are drawn on a 24-unit grid. */
  size?: number;
  className?: string;
  /** Provide when the icon is the only label; otherwise it stays decorative. */
  title?: string;
  strokeWidth?: number;
}

export function Icon({ name, size = 16, className, title, strokeWidth = 1.5 }: IconProps) {
  return (
    <svg
      viewBox="0 0 24 24"
      width={size}
      height={size}
      className={className}
      fill="none"
      stroke="currentColor"
      strokeWidth={strokeWidth}
      strokeLinecap="square"
      strokeLinejoin="miter"
      aria-hidden={title ? undefined : true}
      role={title ? 'img' : undefined}
      focusable="false"
      style={{ flexShrink: 0 }}
    >
      {title ? <title>{title}</title> : null}
      <path d={PATHS[name]} />
    </svg>
  );
}
