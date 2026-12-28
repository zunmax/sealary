import { formatDay, formatTimeOrYear } from "@/lib/format";
import type { HistoryEntry } from "@/lib/wallet-history";
import styles from "./HistoryList.module.css";

/** When something moved, in the column before the rail; a narrow list has it under the title instead. */
export function RowDate({ at, ledger }: Pick<HistoryEntry, "at" | "ledger">) {
  return (
    <span className={`num ${styles.date}`}>
      <b>{at ? formatDay(at) : "Ledger"}</b>
      <span>{at ? formatTimeOrYear(at) : ledger}</span>
    </span>
  );
}
