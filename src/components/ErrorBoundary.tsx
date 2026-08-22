import { Component, type ErrorInfo, type ReactNode } from 'react';
import { Icon } from './Icon';

interface State { error: Error | null }

/**
 * The last line of defence. A render error in one route must not leave a blank
 * page with a stack trace in the console and nothing on screen — it produces a
 * readable panel with a way out.
 */
export class ErrorBoundary extends Component<{ children: ReactNode }, State> {
  state: State = { error: null };

  static getDerivedStateFromError(error: Error): State {
    return { error };
  }

  componentDidCatch(error: Error, info: ErrorInfo): void {
    // Kept deliberately: this is the one place a console message earns its keep.
    console.error('[mycelia] render error', error, info.componentStack);
  }

  render(): ReactNode {
    const { error } = this.state;
    if (!error) return this.props.children;

    return (
      <div className="mx-auto flex min-h-[70svh] max-w-2xl flex-col justify-center gap-5 px-gutter py-bay">
        <p className="label flex items-center gap-2 text-rust">
          <Icon name="alert" size={14} />
          Interface fault
        </p>
        <h1 className="font-display text-3xl text-ink">Something in this view failed to render.</h1>
        <p className="max-w-[54ch] text-md text-ink-2">
          The data sources are unaffected — this is a fault in the interface itself. Reloading usually
          clears it. If it persists, the message below is the useful part of a bug report.
        </p>
        <pre className="overflow-x-auto border border-line bg-ground-1 p-3 font-mono text-2xs text-ink-3">
          {error.message}
        </pre>
        <div className="flex flex-wrap gap-2">
          <button type="button" className="btn btn--primary" onClick={() => window.location.reload()}>
            Reload
          </button>
          <a className="btn" href="/">
            Back to the surface
          </a>
        </div>
      </div>
    );
  }
}
