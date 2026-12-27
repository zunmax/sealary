"use client";

import type { Activity } from "@sealary/sdk";
import { useUrlChoice } from "@/lib/use-url-choice";
import { privateEntries } from "@/lib/wallet-history";
import { HISTORY_FILTERS, HistoryList } from "./HistoryList";
import { HistorySection } from "./HistorySection";

type WalletHistoryProps = {
  entries: Activity[];
  isLoading: boolean;
  names?: Record<string, string>;
};

/** The account's private activity, newest first, with amounts decrypted in this browser. */
export function WalletHistory({ entries, isLoading, names }: WalletHistoryProps) {
  const [filter, setFilter] = useUrlChoice("history", HISTORY_FILTERS);
  return (
    <HistorySection filters={HISTORY_FILTERS} filter={filter} onFilter={setFilter}>
      <HistoryList
        entries={privateEntries(entries, names).reverse()}
        filter={filter}
        isLoading={isLoading}
        isStretched
      />
    </HistorySection>
  );
}
