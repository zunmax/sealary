"use client";

import { useCallback, useSyncExternalStore } from "react";

const CHANGE = "sealary:storage";

function subscribe(onChange: () => void) {
  window.addEventListener("storage", onChange);
  window.addEventListener(CHANGE, onChange);
  return () => {
    window.removeEventListener("storage", onChange);
    window.removeEventListener(CHANGE, onChange);
  };
}

/** Saves a localStorage string, or removes it when `value` is `null`, and tells every `useStored` reader. */
export function writeStored(key: string, value: string | null): void {
  if (value === null) localStorage.removeItem(key);
  else localStorage.setItem(key, value);
  window.dispatchEvent(new Event(CHANGE));
}

/** A localStorage string that re-renders every reader when it changes, in this tab or another. It reads `null` during
server rendering and when `key` is `null`. */
export function useStored(key: string | null): [string | null, (value: string | null) => unknown] {
  const value = useSyncExternalStore(
    subscribe,
    () => (key ? localStorage.getItem(key) : null),
    () => null,
  );
  const set = useCallback((next: string | null) => key && writeStored(key, next), [key]);
  return [value, set];
}
