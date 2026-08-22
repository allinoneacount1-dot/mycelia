import { useCallback, useEffect, useRef, useState } from 'react';
import { ApiError, type Fetched } from '../http';

export interface AsyncState<T> {
  data: T | null;
  error: ApiError | null;
  loading: boolean;
  /** True when `data` came from cache after the network failed. */
  stale: boolean;
  /** Epoch ms the current `data` was retrieved. */
  retrievedAt: number | null;
  /** True while a background refresh runs over data already on screen. */
  refreshing: boolean;
}

/**
 * Runs an abortable async task and exposes the four states the interface has to
 * distinguish: loading, error, empty and ready.
 *
 * Rules it enforces:
 *  • Every run gets an AbortController; unmounting or changing the key aborts
 *    the previous request rather than letting it land on a dead component.
 *  • A late response from a superseded request is discarded — no flicker of
 *    stale data when a visitor changes location twice quickly.
 *  • Refreshing keeps the previous data on screen, so a refresh never blanks a
 *    populated view.
 */
export function useAsync<T>(
  task: (signal: AbortSignal) => Promise<Fetched<T>>,
  deps: ReadonlyArray<unknown>,
  options: { enabled?: boolean } = {},
): AsyncState<T> & { reload: () => void } {
  const enabled = options.enabled ?? true;

  const [state, setState] = useState<AsyncState<T>>({
    data: null,
    error: null,
    loading: enabled,
    stale: false,
    retrievedAt: null,
    refreshing: false,
  });

  const [nonce, setNonce] = useState(0);
  const taskRef = useRef(task);
  taskRef.current = task;
  /** Monotonic id so only the newest run may write state. */
  const runId = useRef(0);

  useEffect(() => {
    if (!enabled) {
      setState((prev) => ({ ...prev, loading: false }));
      return;
    }

    const controller = new AbortController();
    runId.current += 1;
    const thisRun = runId.current;

    setState((prev) => ({
      ...prev,
      loading: prev.data === null,
      refreshing: prev.data !== null,
      error: null,
    }));

    taskRef
      .current(controller.signal)
      .then((result) => {
        if (thisRun !== runId.current || controller.signal.aborted) return;
        setState({
          data: result.data,
          error: null,
          loading: false,
          stale: result.stale,
          retrievedAt: result.retrievedAt,
          refreshing: false,
        });
      })
      .catch((error: unknown) => {
        if (thisRun !== runId.current || controller.signal.aborted) return;
        const apiError =
          error instanceof ApiError ? error : new ApiError('network', 'The data source', String(error));
        if (apiError.kind === 'aborted') return;
        setState((prev) => ({
          data: prev.data,
          error: apiError,
          loading: false,
          stale: prev.data !== null,
          retrievedAt: prev.retrievedAt,
          refreshing: false,
        }));
      });

    return () => controller.abort();
    // `task` is intentionally excluded: callers pass an inline closure and the
    // caller-supplied `deps` are the real identity of the request.
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [...deps, enabled, nonce]);

  const reload = useCallback(() => setNonce((n) => n + 1), []);

  return { ...state, reload };
}
