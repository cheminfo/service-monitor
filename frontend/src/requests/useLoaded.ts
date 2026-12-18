import { useCallback, useEffect, useState } from 'react';

/**
 * What a reading has come to.
 */
export interface Loaded<T> {
  /**
   * The latest value read, kept while the next is read and while it fails.
   */
  value: T | undefined;
  /**
   * Why the latest reading failed, or undefined when it answered.
   */
  error: string | undefined;
  /**
   * Read it again now.
   */
  reload: () => void;
}

/**
 * Read a value, and read it again whenever `load` changes or `reload` is
 * called; an answer that arrives after a later reading started is dropped.
 * @param load - what reads it; keep it stable with `useCallback`
 * @returns the reading
 */
export function useLoaded<T>(load: () => Promise<T>): Loaded<T> {
  const [state, setState] = useState<{
    value: T | undefined;
    error: string | undefined;
  }>({ value: undefined, error: undefined });
  const [reloads, setReloads] = useState(0);

  useEffect(() => {
    let isCurrent = true;
    load().then(
      (value) => {
        if (isCurrent) setState({ value, error: undefined });
      },
      (error: unknown) => {
        if (!isCurrent) return;
        setState((previous) => ({
          value: previous.value,
          error: messageOf(error),
        }));
      },
    );
    return () => {
      isCurrent = false;
    };
  }, [load, reloads]);

  const reload = useCallback(() => setReloads((count) => count + 1), []);
  return { ...state, reload };
}

/**
 * What a failure says.
 * @param error - what was thrown
 * @returns its message
 */
export function messageOf(error: unknown): string {
  return error instanceof Error ? error.message : String(error);
}
