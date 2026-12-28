"use client";

import { ClockCounterClockwise } from "@phosphor-icons/react/ssr";
import { ListFrame } from "@/components/ui/ListFrame";
import { agentPaymentsKey, markAgentPayments } from "@/lib/agent/agent-payments";
import { groupRuns } from "@/lib/run-history";
import { useSession } from "@/lib/stellar/session";
import type { PendingTransfer } from "@/lib/stellar/use-transfers";
import { useStored } from "@/lib/use-stored";
import type { HistoryEntry, WalletId } from "@/lib/wallet-history";
import { HistoryRow } from "./HistoryRow";
import { PayrollRunRow } from "./PayrollRunRow";
import { PendingRow } from "./PendingRow";
import styles from "./HistoryList.module.css";

export const HISTORY_FILTERS = ["All", "In", "Out"] as const;
type HistoryFilter = (typeof HISTORY_FILTERS)[number];

type HistoryListProps = {
  /** Names the list for screen readers. */
  label?: string;
  /** Newest first. */
  entries: HistoryEntry[];
  filter: HistoryFilter;
  isLoading: boolean;
  /** Takes the height of the card beside it. */
  isStretched?: boolean;
  /** What each wallet is called, for a list that names the wallet of every entry. */
  walletNames?: Record<WalletId, string>;
  /** Transfers from other chains that have not arrived, shown above the rest. */
  onTheWay?: PendingTransfer[];
  /** The step of the transfer that is being delivered by hand; `null` while none is. */
  delivering?: { hash: string; step: string | null } | null;
  onDeliver?: (transfer: PendingTransfer) => void;
  /** Asks for the hash that a transfer got when its owner sped it up in the wallet. */
  onNewHash?: (transfer: PendingTransfer) => void;
  onRemove?: (hash: string) => void;
};

/** What moved in a wallet, on a rail from the newest down. A payroll run is one row that opens into its parts. */
export function HistoryList({
  label = "Wallet history",
  entries,
  filter,
  isLoading,
  isStretched = false,
  walletNames,
  onTheWay = [],
  delivering = null,
  onDeliver,
  onNewHash,
  onRemove,
}: HistoryListProps) {
  const { secrets } = useSession();
  const [agentPayments] = useStored(secrets && agentPaymentsKey(secrets));
  const lines = groupRuns(markAgentPayments(entries, agentPayments));
  const shown =
    filter === "All"
      ? lines
      : lines.filter((line) => line.direction === (filter === "In" ? "in" : "out"));
  const pending = filter === "Out" ? [] : onTheWay;
  return (
    <div className={styles.history}>
      <ListFrame
        rows={isStretched ? 5.5 : 8.5}
        isStretched={isStretched}
        count={shown.length + pending.length}
        isLoading={isLoading}
        emptyIcon={ClockCounterClockwise}
        emptyText="No transactions yet"
        label={label}
        isOrdered
        className={styles.list}
      >
        {pending.map((transfer) => (
          <PendingRow
            key={transfer.hash}
            transfer={transfer}
            step={delivering?.hash === transfer.hash ? delivering.step : null}
            disabled={delivering !== null}
            onDeliver={onDeliver}
            onNewHash={onNewHash}
            onRemove={onRemove}
          />
        ))}
        {/** A payment between two of the person's own addresses is listed once for each, under the same id. */}
        {shown.map((line) =>
          "salaries" in line ? (
            <PayrollRunRow key={line.id} run={line} />
          ) : (
            <HistoryRow
              key={`${line.id} ${line.detail ?? ""} ${line.direction}`}
              entry={line}
              walletName={walletNames?.[line.wallet]}
            />
          ),
        )}
      </ListFrame>
    </div>
  );
}
