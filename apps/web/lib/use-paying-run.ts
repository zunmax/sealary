"use client";

import { useSyncExternalStore } from "react";

/** How many payroll runs this tab is paying or scheduling, whether a page or an agent asked for it. */
let paying = 0;
const listeners = new Set<() => void>();

function changeBy(change: number): void {
  paying += change;
  for (const listener of listeners) listener();
}

/** Counts as paying a run until `work` settles and `refresh` has read what it did. The result does not wait for that read. */
export async function whilePaying<T>(
  refresh: () => Promise<unknown>,
  work: () => Promise<T>,
): Promise<T> {
  changeBy(1);
  try {
    return await work();
  } finally {
    void refresh()
      .catch(() => undefined)
      .finally(() => changeBy(-1));
  }
}

const subscribe = (listener: () => void) => {
  listeners.add(listener);
  return () => void listeners.delete(listener);
};

/** Whether this tab is paying or scheduling a payroll run at the moment. */
export const useIsPayingRun = (): boolean =>
  useSyncExternalStore(
    subscribe,
    () => paying > 0,
    () => false,
  );
