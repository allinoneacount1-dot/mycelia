import { useCallback, useEffect, useState } from 'react';
import { NavLink, Outlet, useLocation } from 'react-router-dom';
import { Icon, type IconName } from './Icon';
import { Logotype, LogoMark } from './Logo';
import { GroundPicker } from './GroundPicker';
import { CommandPalette } from './CommandPalette';
import { useGround } from '../state/LocationContext';
import { formatPair } from '../lib/geo';
import { SOURCES } from '../data/sources';
import { cn } from '../lib/cn';
import { useMediaQuery } from '../lib/hooks/useMediaQuery';

/**
 * The shell.
 *
 * The previous build put navigation in a sidebar marked `hidden md:flex`, which
 * meant a phone had no navigation at all. Here the route set is small enough
 * that nothing needs hiding: four destinations sit inline on wide screens and
 * become a bottom tab bar on narrow ones, where they are always visible and
 * within thumb reach. No hamburger, no drawer, nothing behind a second tap.
 */

interface NavItem { to: string; label: string; icon: IconName; description: string }

const NAV: NavItem[] = [
  { to: '/', label: 'Descent', icon: 'strata', description: 'The soil column, now' },
  { to: '/record', label: 'Record', icon: 'spore', description: 'What has been found here' },
  { to: '/deep', label: 'Deep', icon: 'seismic', description: 'Movement below the soil' },
  { to: '/method', label: 'Method', icon: 'info', description: 'Sources, formulas, limits' },
];

export function Shell() {
  const { ground, isDefault } = useGround();
  const [pickerOpen, setPickerOpen] = useState(false);
  const [paletteOpen, setPaletteOpen] = useState(false);
  const location = useLocation();
  const isWide = useMediaQuery('(min-width: 48rem)');

  // ⌘K / Ctrl+K anywhere except inside a text field.
  useEffect(() => {
    const onKeyDown = (event: KeyboardEvent) => {
      if ((event.metaKey || event.ctrlKey) && event.key.toLowerCase() === 'k') {
        const target = event.target as HTMLElement | null;
        const typing = target?.closest('input, textarea, [contenteditable="true"]');
        if (typing && !paletteOpen) return;
        event.preventDefault();
        setPaletteOpen((open) => !open);
      }
    };
    window.addEventListener('keydown', onKeyDown);
    return () => window.removeEventListener('keydown', onKeyDown);
  }, [paletteOpen]);

  // Announce route changes and move focus to the new page's start, which is
  // what a screen reader user needs after a client-side navigation.
  useEffect(() => {
    const main = document.getElementById('main');
    if (main) main.focus({ preventScroll: true });
  }, [location.pathname]);

  const groundLabel = ground.label ?? formatPair(ground.latitude, ground.longitude);
  const openPicker = useCallback(() => setPickerOpen(true), []);

  return (
    <div className="flex min-h-svh flex-col">
      <div className="grain" aria-hidden="true" />

      <a className="skip-link" href="#main">
        Skip to content
      </a>

      <header className="sticky top-0 z-50 border-b border-line bg-ground/85 backdrop-blur-md">
        <div className="mx-auto flex h-[var(--topbar-h)] w-full max-w-[96rem] items-center gap-3 px-gutter">
          <NavLink to="/" className="shrink-0" aria-label="Mycelia — home">
            {isWide ? <Logotype /> : <LogoMark size={22} className="text-lumin" />}
          </NavLink>

          {isWide ? (
            <nav aria-label="Primary" className="ml-4 flex items-center">
              {NAV.map((item) => (
                <NavLink
                  key={item.to}
                  to={item.to}
                  end={item.to === '/'}
                  className={({ isActive }) =>
                    cn(
                      'relative px-3 py-2 font-mono text-2xs uppercase tracking-[0.12em] transition-colors',
                      isActive ? 'text-lumin' : 'text-ink-3 hover:text-ink',
                    )
                  }
                >
                  {({ isActive }) => (
                    <>
                      {item.label}
                      <span
                        aria-hidden="true"
                        className={cn(
                          'absolute inset-x-3 -bottom-px h-px origin-left transition-transform duration-200',
                          isActive ? 'scale-x-100 bg-lumin' : 'scale-x-0 bg-line-strong',
                        )}
                      />
                    </>
                  )}
                </NavLink>
              ))}
            </nav>
          ) : null}

          <div className="ml-auto flex min-w-0 items-center gap-2">
            <button
              type="button"
              onClick={openPicker}
              className="group flex min-w-0 items-center gap-2 border border-line px-2.5 py-1.5 transition-colors hover:border-lumin-dim hover:bg-lumin/[0.06]"
              aria-label={`Ground: ${groundLabel}. Change location.`}
            >
              <Icon name="locate" size={14} className="text-lumin-deep transition-colors group-hover:text-lumin" />
              <span className="min-w-0 text-left">
                <span className="block max-w-[9rem] truncate text-2xs text-ink sm:max-w-[14rem]">{groundLabel}</span>
                {isWide ? (
                  <span data-num className="block font-mono text-3xs text-ink-4">
                    {isDefault ? 'from your time zone' : formatPair(ground.latitude, ground.longitude)}
                  </span>
                ) : null}
              </span>
            </button>

            {isWide ? (
              <button
                type="button"
                onClick={() => setPaletteOpen(true)}
                className="btn btn--sm btn--quiet"
                aria-label="Open commands. Keyboard shortcut: Control or Command plus K."
              >
                <Icon name="command" size={13} />
                <kbd className="font-mono text-3xs">K</kbd>
              </button>
            ) : null}
          </div>
        </div>
      </header>

      {/* The min-height is load-bearing, not cosmetic: without it the footer
          renders inside the viewport while data is still arriving, then gets
          pushed below the fold when it lands — a visible jump, and a measured
          0.11–0.23 CLS on the two data-heavy routes. */}
      <main
        id="main"
        tabIndex={-1}
        className={cn(
          'min-h-[calc(100svh-var(--topbar-h))] flex-1 focus:outline-none',
          !isWide && 'pb-[4.5rem]',
        )}
      >
        <Outlet />
      </main>

      <Footer isWide={isWide} />

      {!isWide ? (
        <nav
          aria-label="Primary"
          className="fixed inset-x-0 bottom-0 z-50 grid grid-cols-4 border-t border-line bg-ground/95 backdrop-blur-md"
        >
          {NAV.map((item) => (
            <NavLink
              key={item.to}
              to={item.to}
              end={item.to === '/'}
              className={({ isActive }) =>
                cn(
                  'flex min-h-[4.25rem] flex-col items-center justify-center gap-1 transition-colors',
                  isActive ? 'text-lumin' : 'text-ink-4',
                )
              }
            >
              {({ isActive }) => (
                <>
                  <span
                    aria-hidden="true"
                    className={cn('h-px w-8 transition-colors', isActive ? 'bg-lumin' : 'bg-transparent')}
                  />
                  <Icon name={item.icon} size={19} />
                  <span className="font-mono text-3xs uppercase tracking-[0.1em]">{item.label}</span>
                </>
              )}
            </NavLink>
          ))}
        </nav>
      ) : null}

      <GroundPicker open={pickerOpen} onClose={() => setPickerOpen(false)} />
      <CommandPalette
        open={paletteOpen}
        onClose={() => setPaletteOpen(false)}
        onOpenGroundPicker={openPicker}
      />
    </div>
  );
}

function Footer({ isWide }: { isWide: boolean }) {
  return (
    <footer className={cn('border-t border-line bg-ground-1', !isWide && 'mb-[4.5rem]')}>
      <div className="mx-auto w-full max-w-[96rem] px-gutter py-8">
        <div className="grid gap-8 md:grid-cols-[minmax(0,1fr)_minmax(0,2fr)]">
          <div className="flex flex-col gap-3">
            <Logotype markSize={20} />
            <p className="max-w-[34ch] text-sm text-ink-3">
              An instrument for reading the ground beneath a point on Earth. Every value shown is
              measured or modelled by a named source and dated.
            </p>
          </div>

          <div>
            <h2 className="label mb-3">Data sources</h2>
            <ul className="grid gap-3 sm:grid-cols-3">
              {SOURCES.map((source) => (
                <li key={source.id} className="border-t border-line pt-2.5">
                  <a
                    href={source.home}
                    target="_blank"
                    rel="noopener noreferrer"
                    className="group inline-flex items-center gap-1.5 text-sm text-ink transition-colors hover:text-lumin"
                  >
                    {source.name}
                    <Icon name="arrow-up-right" size={11} className="text-ink-4 transition-colors group-hover:text-lumin" />
                  </a>
                  <p className="mt-1 font-mono text-3xs text-ink-4">{source.licence}</p>
                </li>
              ))}
            </ul>
          </div>
        </div>

        <div className="mt-8 flex flex-col gap-2 border-t border-line-faint pt-4 font-mono text-3xs text-ink-4 sm:flex-row sm:items-center sm:justify-between">
          <p>
            <a href="https://open-meteo.com/" target="_blank" rel="noopener noreferrer" className="underline decoration-line-strong underline-offset-2 hover:text-lumin">
              Weather data by Open-Meteo.com
            </a>
            {' · Occurrence data from GBIF · Seismic data from the U.S. Geological Survey'}
          </p>
          <p>Mycelia is not a foraging guide. Never eat anything on the strength of a number.</p>
        </div>
      </div>
    </footer>
  );
}
