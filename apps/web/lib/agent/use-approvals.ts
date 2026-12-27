"use client";

import { useCallback, useRef, useState } from "react";
import type { Plan } from "./app";
import { NotApprovedError } from "./change-queue";

/** One change an agent asked for, from the question to how it ended. */
export type Approval = {
  id: number;
  plan: Plan;
  /** Who asks, such as "Claude". */
  client: string;
  /** `asking` until the owner answers; `failed` keeps the reason on screen. */
  phase: "asking" | "running" | "failed";
  step: string;
  error: string | null;
};

export const DROPPED =
  "The connection or the wallet changed before the user answered, so nothing was done. Call get_status, then ask again if it is still needed.";

const DECLINED = "Declined in Sealary by the user, so nothing was done.";

/** After this, the account and what the user wanted may have changed, and the agent may have given up. */
const ANSWER_MINUTES = 15;
const UNANSWERED = `Nobody answered the approval in Sealary for ${ANSWER_MINUTES} minutes, so nothing was done. Ask the user before you request it again.`;

/** The approval on screen. One is asked at a time; the caller waits for it to end before asking the next. */
export function useApprovals() {
  const [approval, setApproval] = useState<Approval | null>(null);
  const [open, setOpen] = useState(false);
  const count = useRef(0);
  const pending = useRef<((isApproved: boolean) => void) | null>(null);

  /** Resolves once the owner approves. Rejects with a `NotApprovedError` when they decline, when `signal` aborts before
  they answer, and when they take too long. */
  const ask = useCallback(
    (plan: Plan, client: string, signal: AbortSignal) =>
      new Promise<void>((resolve, reject) => {
        const settle = () => {
          clearTimeout(timer);
          signal.removeEventListener("abort", onAbort);
          pending.current = null;
        };
        const drop = (reason: string) => {
          settle();
          setOpen(false);
          reject(new NotApprovedError(reason));
        };
        const onAbort = () => drop(DROPPED);
        if (signal.aborted) return reject(new NotApprovedError(DROPPED));
        const timer = setTimeout(() => drop(UNANSWERED), ANSWER_MINUTES * 60_000);
        signal.addEventListener("abort", onAbort);
        pending.current = (isApproved) => {
          if (!isApproved) return drop(DECLINED);
          settle();
          setApproval((shown) => shown && { ...shown, phase: "running", step: "Starting" });
          resolve();
        };
        setApproval({ id: ++count.current, plan, client, phase: "asking", step: "", error: null });
        setOpen(true);
      }),
    [],
  );

  const progress = useCallback(
    (step: string) => setApproval((shown) => shown && { ...shown, step }),
    [],
  );

  /** Ends the approved change: it leaves the screen, unless it failed and says why. */
  const finish = useCallback((error: string | null) => {
    if (error === null) setOpen(false);
    else setApproval((shown) => shown && { ...shown, phase: "failed", error });
  }, []);

  const answer = (isApproved: boolean) => pending.current?.(isApproved);

  /** Leaving an unanswered approval declines it; a running change goes on without being shown. */
  const close = () => {
    pending.current?.(false);
    setOpen(false);
  };

  const clear = () => setApproval(null);

  return { approval, open, ask, progress, finish, answer, close, clear };
}
