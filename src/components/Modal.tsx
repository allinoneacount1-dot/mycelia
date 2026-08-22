import { useEffect, useRef, type ReactNode } from 'react';
import { cn } from '../lib/cn';
import { Icon } from './Icon';

/**
 * A dialog built on the native <dialog> element.
 *
 * Using the platform primitive rather than a div-with-a-role means focus
 * trapping, Escape-to-close, background inerting and the top-layer stacking are
 * handled by the browser and behave correctly with screen readers — all things
 * hand-rolled modals get subtly wrong. The only thing added here is scroll
 * locking and a click-outside-to-close that ignores clicks on the content.
 */
export function Modal({
  open,
  onClose,
  title,
  description,
  children,
  align = 'centre',
  className,
}: {
  open: boolean;
  onClose: () => void;
  title: string;
  description?: string;
  children: ReactNode;
  /** `top` suits a command palette; `centre` suits everything else. */
  align?: 'centre' | 'top';
  className?: string;
}) {
  const ref = useRef<HTMLDialogElement | null>(null);

  useEffect(() => {
    const dialog = ref.current;
    if (!dialog) return;

    if (open && !dialog.open) {
      dialog.showModal();
      document.documentElement.style.overflow = 'hidden';
    } else if (!open && dialog.open) {
      dialog.close();
      document.documentElement.style.overflow = '';
    }

    return () => {
      document.documentElement.style.overflow = '';
    };
  }, [open]);

  useEffect(() => {
    const dialog = ref.current;
    if (!dialog) return;
    // Fires for Escape as well as programmatic close.
    const onCancel = (event: Event) => {
      event.preventDefault();
      onClose();
    };
    dialog.addEventListener('cancel', onCancel);
    return () => dialog.removeEventListener('cancel', onCancel);
  }, [onClose]);

  return (
    <dialog
      ref={ref}
      aria-label={title}
      aria-description={description}
      onClick={(event) => {
        // Only a click on the backdrop itself should dismiss.
        if (event.target === ref.current) onClose();
      }}
      className={cn(
        // mx-auto is not optional: the global margin reset kills the UA
        // stylesheet's `margin: auto`, which is what centres a <dialog>.
        'mx-auto w-[min(38rem,calc(100vw-1.5rem))] border border-line-strong bg-ground-1 p-0 text-ink backdrop:bg-ground/80 backdrop:backdrop-blur-[2px]',
        align === 'top' ? 'mt-[12vh] mb-auto' : 'my-auto',
        'open:animate-[mycelia-dialog_240ms_var(--ease-out)]',
        className,
      )}
    >
      <div className="flex items-center justify-between gap-4 border-b border-line px-4 py-3">
        <h2 className="label text-ink-2">{title}</h2>
        <button type="button" onClick={onClose} className="btn btn--quiet btn--sm -mr-1.5" aria-label={`Close ${title.toLowerCase()}`}>
          <Icon name="close" size={14} />
        </button>
      </div>
      {children}
      <style>{`@keyframes mycelia-dialog{from{opacity:0;transform:translateY(calc(-8px * var(--motion)))}to{opacity:1;transform:none}}`}</style>
    </dialog>
  );
}
