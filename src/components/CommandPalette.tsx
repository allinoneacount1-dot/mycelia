import { useEffect, useMemo, useRef, useState } from 'react';
import { useNavigate } from 'react-router-dom';
import { Modal } from './Modal';
import { Icon, type IconName } from './Icon';
import { cn } from '../lib/cn';
import { useGround } from '../state/LocationContext';
import { formatPair } from '../lib/geo';
import { useMotionPreference } from '../lib/hooks/useMotionPreference';

/**
 * The command palette.
 *
 * The previous build shipped a "root terminal" that accepted `cd nexus` and
 * printed invented system messages — theatre, not a tool. This does the small
 * number of things a person actually wants from a keyboard here: go somewhere,
 * change the ground, copy the reading's coordinates or its shareable link, turn
 * motion off. Every entry performs a real action and reports a real result.
 */

interface Command {
  id: string;
  label: string;
  hint?: string;
  icon: IconName;
  keywords: string;
  run: () => void | Promise<void>;
}

export function CommandPalette({
  open,
  onClose,
  onOpenGroundPicker,
}: {
  open: boolean;
  onClose: () => void;
  onOpenGroundPicker: () => void;
}) {
  const navigate = useNavigate();
  const { ground } = useGround();
  const motion = useMotionPreference();
  const [query, setQuery] = useState('');
  const [cursor, setCursor] = useState(0);
  const [feedback, setFeedback] = useState<string | null>(null);
  const inputRef = useRef<HTMLInputElement | null>(null);

  useEffect(() => {
    if (!open) {
      setQuery('');
      setCursor(0);
      setFeedback(null);
      return;
    }
    const timer = window.setTimeout(() => inputRef.current?.focus(), 30);
    return () => window.clearTimeout(timer);
  }, [open]);

  const copy = async (text: string, message: string) => {
    try {
      await navigator.clipboard.writeText(text);
      setFeedback(message);
    } catch {
      setFeedback('Your browser blocked clipboard access.');
    }
  };

  const commands = useMemo<Command[]>(() => {
    const go = (path: string) => () => {
      navigate(path);
      onClose();
    };
    return [
      { id: 'descent', label: 'Go to Descent', hint: 'The soil column', icon: 'strata', keywords: 'home soil column ground descent', run: go('/') },
      { id: 'record', label: 'Go to Record', hint: 'Fungal occurrences', icon: 'spore', keywords: 'record gbif fungi occurrences observations', run: go('/record') },
      { id: 'network', label: 'Go to Deep', hint: 'Seismic events', icon: 'seismic', keywords: 'deep seismic earthquake usgs', run: go('/deep') },
      { id: 'method', label: 'Go to Method', hint: 'Sources and formulas', icon: 'info', keywords: 'method about sources attribution licence formula', run: go('/method') },
      {
        id: 'ground',
        label: 'Change ground',
        hint: 'Search, locate, or pick a reference',
        icon: 'locate',
        keywords: 'location place search coordinates move where',
        run: () => {
          onClose();
          onOpenGroundPicker();
        },
      },
      {
        id: 'copy-coords',
        label: 'Copy coordinates',
        hint: formatPair(ground.latitude, ground.longitude),
        icon: 'check',
        keywords: 'copy coordinates latitude longitude clipboard',
        run: () => copy(`${ground.latitude}, ${ground.longitude}`, 'Coordinates copied.'),
      },
      {
        id: 'copy-link',
        label: 'Copy link to this ground',
        hint: 'Shareable URL',
        icon: 'arrow-up-right',
        keywords: 'copy share link url permalink',
        run: () => copy(window.location.href, 'Link copied.'),
      },
      {
        id: 'motion',
        label:
          motion.preference === 'system'
            ? `Motion: following your system (${motion.systemReduced ? 'reduced' : 'full'})`
            : motion.preference === 'off'
              ? 'Motion: off'
              : 'Motion: on',
        hint: 'Cycle through off, on, and system',
        icon: 'motion',
        keywords: 'motion animation reduce accessibility',
        run: () => {
          motion.cycle();
          setFeedback('Motion preference changed.');
        },
      },
    ];
  }, [navigate, onClose, onOpenGroundPicker, ground, motion]);

  const filtered = useMemo(() => {
    const needle = query.trim().toLowerCase();
    if (!needle) return commands;
    const terms = needle.split(/\s+/);
    return commands.filter((command) => {
      const haystack = `${command.label} ${command.hint ?? ''} ${command.keywords}`.toLowerCase();
      return terms.every((term) => haystack.includes(term));
    });
  }, [commands, query]);

  useEffect(() => setCursor(0), [query]);

  const onKeyDown = (event: React.KeyboardEvent<HTMLInputElement>) => {
    if (event.key === 'ArrowDown') {
      event.preventDefault();
      setCursor((current) => (filtered.length === 0 ? 0 : (current + 1) % filtered.length));
    } else if (event.key === 'ArrowUp') {
      event.preventDefault();
      setCursor((current) => (filtered.length === 0 ? 0 : (current - 1 + filtered.length) % filtered.length));
    } else if (event.key === 'Enter') {
      event.preventDefault();
      void filtered[cursor]?.run();
    }
  };

  return (
    <Modal open={open} onClose={onClose} title="Commands" align="top" description="Type to filter. Enter runs the highlighted command.">
      <div className="border-b border-line p-3">
        <label htmlFor="command-input" className="sr-only">
          Filter commands
        </label>
        <div className="relative">
          <Icon name="command" size={15} className="pointer-events-none absolute left-3 top-1/2 -translate-y-1/2 text-ink-4" />
          <input
            id="command-input"
            ref={inputRef}
            type="text"
            className="field pl-9"
            placeholder="Type a command…"
            value={query}
            onChange={(event) => setQuery(event.target.value)}
            onKeyDown={onKeyDown}
            role="combobox"
            aria-expanded={filtered.length > 0}
            aria-controls="command-list"
            aria-activedescendant={filtered[cursor] ? `command-${filtered[cursor]!.id}` : undefined}
            autoComplete="off"
            spellCheck={false}
          />
        </div>
      </div>

      <ul id="command-list" role="listbox" aria-label="Commands" className="max-h-[52vh] divide-y divide-line-faint overflow-y-auto">
        {filtered.length === 0 ? (
          <li className="px-4 py-6 text-sm text-ink-4">No command matches that.</li>
        ) : (
          filtered.map((command, index) => (
            <li key={command.id} id={`command-${command.id}`} role="option" aria-selected={cursor === index}>
              <button
                type="button"
                onClick={() => void command.run()}
                onMouseEnter={() => setCursor(index)}
                className={cn(
                  'flex w-full items-center gap-3 px-4 py-2.5 text-left transition-colors',
                  cursor === index ? 'bg-lumin/10' : 'hover:bg-ground-2',
                )}
              >
                <Icon name={command.icon} size={15} className={cursor === index ? 'text-lumin' : 'text-ink-4'} />
                <span className="min-w-0 flex-1">
                  <span className="block truncate text-sm text-ink">{command.label}</span>
                  {command.hint ? <span className="block truncate text-2xs text-ink-4">{command.hint}</span> : null}
                </span>
              </button>
            </li>
          ))
        )}
      </ul>

      <p className="border-t border-line px-4 py-2 text-2xs text-ink-4" role="status" aria-live="polite">
        {feedback ?? 'Arrow keys to move · Enter to run · Esc to close'}
      </p>
    </Modal>
  );
}
