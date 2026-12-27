import { formatDateTime } from "@/lib/format";
import type { HistoryEntry } from "@/lib/wallet-history";
import { AgentMark } from "./AgentMark";
import styles from "./HistoryList.module.css";

type RowTextProps = Pick<HistoryEntry, "title" | "at" | "ledger"> & {
  note?: string;
  isByAgent?: boolean;
};

/** The title of a row over its note. A narrow list has no column for the date, so there it comes before the note. */
export function RowText({ title, at, ledger, note, isByAgent }: RowTextProps) {
  const when = at ? formatDateTime(at) : `Ledger ${ledger}`;
  return (
    <span className={styles.text}>
      <span className={styles.title}>
        <b title={title}>{title}</b>
        {isByAgent && <AgentMark />}
      </span>
      {note ? (
        <span className={styles.note}>
          <span className={styles.when}>{when} · </span>
          {note}
        </span>
      ) : (
        <span className={`${styles.note} ${styles.when}`}>{when}</span>
      )}
    </span>
  );
}
