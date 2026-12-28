"use client";

import { useState } from "react";
import { ProblemBanner } from "@/components/ui/ProblemBanner";
import { useSession } from "@/lib/stellar/session";
import { useAction } from "@/lib/stellar/use-action";
import { isPending, type PendingTransfer, type useTransfers } from "@/lib/stellar/use-transfers";
import { useUrlChoice } from "@/lib/use-url-choice";
import type { HistoryEntry, WalletId } from "@/lib/wallet-history";
import { HISTORY_FILTERS, HistoryList } from "./HistoryList";
import { HistorySection } from "./HistorySection";
import { NewHashDialog } from "./NewHashDialog";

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
  transfers: { transfers, remove, deliver, follow },
  reread,
}: CompleteHistoryProps) {
  const { isPublicActivityRead, historyError } = useSession();
  const [filter, setFilter] = useUrlChoice("history", HISTORY_FILTERS);
  const delivery = useAction(reread);
  const [delivering, setDelivering] = useState<string | null>(null);
  /** The transfer stays while its dialog closes. */
  const [renaming, setRenaming] = useState<{ transfer: PendingTransfer; open: boolean } | null>(
    null,
  );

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
      {historyError && <ProblemBanner text={historyError} onRetry={reread} />}
      {delivery.error && <ProblemBanner text={delivery.error} />}
      <HistoryList
        entries={entries}
        filter={filter}
        isLoading={isLoading || !isPublicActivityRead}
        walletNames={walletNames}
        onTheWay={transfers.filter(isPending)}
        delivering={delivering ? { hash: delivering, step: delivery.step } : null}
        onDeliver={finish}
        onNewHash={(transfer) => setRenaming({ transfer, open: true })}
        onRemove={remove}
      />
      {renaming && (
        <NewHashDialog
          transfer={renaming.transfer}
          open={renaming.open}
          follow={follow}
          onClose={() => setRenaming({ ...renaming, open: false })}
          onClosed={() => setRenaming(null)}
        />
      )}
    </HistorySection>
  );
}
