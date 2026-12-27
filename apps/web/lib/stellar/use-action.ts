"use client";

import { useEffect, useState } from "react";
import { warnOnLeave } from "@/lib/leave-warning";
import { explain } from "./errors";

/** How long a finished action's button says so before it offers the action again. */
const DONE_MS = 2_000;

/** Runs one multi-step action at a time; `step` names what is happening, and `isDone` is true for a moment after success.
`reread` runs after every action, failed ones too, because a step that failed halfway may have changed the chain. An
action with a `reread` warns before its tab is closed, unless `canChangeChain` is false. */
export function useAction(
  reread?: () => Promise<unknown>,
  { canChangeChain = reread !== undefined } = {},
) {
  const [step, setStep] = useState<string | null>(null);
  const [error, setError] = useState<string | null>(null);
  const [isDone, setIsDone] = useState(false);

  useEffect(() => {
    if (!isDone) return;
    const id = setTimeout(() => setIsDone(false), DONE_MS);
    return () => clearTimeout(id);
  }, [isDone]);

  const run = async (action: (progress: (step: string) => void) => Promise<void>) => {
    setError(null);
    setIsDone(false);
    setStep("Starting");
    let hasSucceeded = true;
    try {
      await (canChangeChain ? warnOnLeave(action(setStep)) : action(setStep));
    } catch (e) {
      setError(explain(e));
      hasSucceeded = false;
    }
    if (reread) {
      setStep("Updating");
      /** The action's own error is the one to show; a failed re-read leaves the next refresh to catch up. */
      await reread().catch(() => undefined);
    }
    setStep(null);
    setIsDone(hasSucceeded);
    return hasSucceeded;
  };

  return { run, step, error, isDone, isBusy: step !== null, clearError: () => setError(null) };
}
