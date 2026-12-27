"use client";

import { useState } from "react";
import { AddGasForm } from "@/components/transfer/AddGasForm";
import { SendForm } from "@/components/transfer/SendForm";
import { Tabs } from "@/components/ui/Tabs";
import { publicBalances } from "@/lib/balances";
import { useReadySession } from "@/lib/stellar/session";
import { useAction } from "@/lib/stellar/use-action";

const DIRECTIONS = ["Add", "Withdraw"] as const;

/** Adds XLM to the company's gas from the connected wallet, and takes it out to any address. */
export function GasForm({ reread }: { reread: () => Promise<unknown> }) {
  const session = useReadySession();
  const [direction, setDirection] = useState<(typeof DIRECTIONS)[number]>("Add");
  const adding = useAction(reread);
  const withdrawing = useAction(reread);
  const isBlocked = adding.isBusy || withdrawing.isBusy;
  const tabs = (
    <Tabs
      label="Choose a direction"
      options={DIRECTIONS}
      value={direction}
      disabled={isBlocked}
      onChange={setDirection}
    />
  );
  return direction === "Add" ? (
    <AddGasForm action={adding} isBlocked={isBlocked} tabs={tabs} />
  ) : (
    <SendForm
      verb="Withdraw"
      balances={publicBalances(session, "employer").gas}
      action={withdrawing}
      isBlocked={isBlocked}
      tabs={tabs}
    />
  );
}
