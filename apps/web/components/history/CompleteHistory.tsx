"use client";

import { useState } from "react";
import { ProblemBanner } from "@/components/ui/ProblemBanner";
import { useAction } from "@/lib/stellar/use-action";
import { isPending, type PendingTransfer, type useTransfers } from "@/lib/stellar/use-transfers";
import { useUrlChoice } from "@/lib/use-url-choice";
import type { HistoryEntry, WalletId } from "@/lib/wallet-history";
import { HISTORY_FILTERS, HistoryList } from "./HistoryList";
import { HistorySection } from "./HistorySection";

type CompleteHistoryProps = {
  /** Newest first. */
  entries: HistoryEntry[];
  isLoading: boolean;
  /** What each wallet is called. */
  walletNames: Record<WalletId, string>;
  transfers: ReturnType<typeof useTransfers>;
  reread: () => Promise<unknown>;
};

/** What moved in the account and the connected wallet, and the transfers from other networks on their way to it. */
export function CompleteHistory({
  entries,
  isLoading,
  walletNames,
  transfers: { transfers, remove, deliver },
  reread,
}: CompleteHistoryProps) {
  const [filter, setFilter] = useUrlChoice("history", HISTORY_FILTERS);
  const delivery = useAction(reread);
  const [delivering, setDelivering] = useState<string | null>(null);

  const finish = (transfer: PendingTransfer) => {
    setDelivering(transfer.hash);
    void delivery
      .run(async (progress) => {
        progress("Delivering");
        await deliver(transfer);
      })
      .finally(() => setDelivering(null));
  };

  return (
    <HistorySection filters={HISTORY_FILTERS} filter={filter} onFilter={setFilter}>
      {delivery.error && <ProblemBanner text={delivery.error} />}
      <HistoryList
        entries={entries}
        filter={filter}
        isLoading={isLoading}
        walletNames={walletNames}
        onTheWay={transfers.filter(isPending)}
        delivering={delivering ? { hash: delivering, step: delivery.step } : null}
        onDeliver={finish}
        onRemove={remove}
      />
    </HistorySection>
  );
}
