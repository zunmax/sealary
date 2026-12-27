"use client";

import { useCallback, useEffect, useRef } from "react";

/** How often what others can change, such as a salary arriving, is read again while the tab is visible. */
export const WATCH_MS = 30_000;

/** Runs `read` now, whenever it changes, when the reader comes back to this tab, every `watchMs` if given, and on each
call of the returned function, which always runs the latest `read`, even when a long action kept it from an earlier render.
A result is dropped when `read` has changed since, or when a later one is applied. */
export function useLatestRead<T>(
  read: () => Promise<T>,
  apply: (value: T) => void,
  fail: (error: unknown) => void,
  watchMs?: number,
): () => Promise<void> {
  const latestRead = useRef(read);
  const started = useRef(0);
  const applied = useRef(0);

  const refresh = useCallback(async () => {
    const current = latestRead.current;
    const turn = ++started.current;
    const isCurrent = () => {
      if (latestRead.current !== current || turn < applied.current) return false;
      applied.current = turn;
      return true;
    };
    await current().then(
      (value) => isCurrent() && apply(value),
      (e) => isCurrent() && fail(e),
    );
  }, [apply, fail]);

  useEffect(() => {
    latestRead.current = read;
    void refresh();
    const refreshIfVisible = () => document.visibilityState === "visible" && void refresh();
    document.addEventListener("visibilitychange", refreshIfVisible);
    const watch = watchMs === undefined ? undefined : setInterval(refreshIfVisible, watchMs);
    return () => {
      document.removeEventListener("visibilitychange", refreshIfVisible);
      clearInterval(watch);
    };
  }, [read, refresh, watchMs]);

  return refresh;
}
