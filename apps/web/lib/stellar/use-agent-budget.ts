"use client";

import { useCallback, useState } from "react";
import {
  BudgetClient,
  feeWallet,
  newestBudgetSlot,
  type AgentBudget,
  type BudgetReceipt,
  type BudgetSlot,
} from "@sealary/sdk";
import { explain } from "./errors";
import { useReadySession } from "./session";
import { WATCH_MS, useLatestRead } from "./use-latest-read";

/** The company's newest budget contract and what it holds now. */
export type BudgetView = {
  slot: BudgetSlot;
  /** `null` once it was ended. */
  budget: AgentBudget | null;
  /** XLM, in stroops, left for the agent's network fees. */
  fees: bigint;
  /** What the agent said each payment was for, by the payment's number from 0. */
  receipts: Map<number, BudgetReceipt>;
};

/** The agent budget of the unlocked company: `undefined` until read, `null` before the first one was set. It is read again
every so often, since the agent pays without this page. */
export function useAgentBudget() {
  const { client, secrets } = useReadySession();
  const [view, setView] = useState<BudgetView | null | undefined>(undefined);
  const [error, setError] = useState<string | null>(null);

  const read = useCallback(async (): Promise<BudgetView | null> => {
    const slot = await newestBudgetSlot(client, secrets, feeWallet(secrets).publicKey());
    if (!slot) return null;
    const reader = new BudgetClient(client, slot.keys);
    const [budget, fees, receipts] = await Promise.all([
      reader.budget(),
      reader.fees(),
      /** All that the contract still keeps, which are those of about 90 days. */
      reader.receipts(Infinity),
    ]);
    return { slot, budget, fees, receipts };
  }, [client, secrets]);
  const apply = useCallback((next: BudgetView | null) => {
    setView(next);
    setError(null);
  }, []);
  const fail = useCallback((e: unknown) => setError(explain(e)), []);
  const refresh = useLatestRead(read, apply, fail, WATCH_MS);

  return { view, error, refresh };
}
