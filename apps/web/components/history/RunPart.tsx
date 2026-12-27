import type { HistoryEntry } from "@/lib/wallet-history";
import { AgentMark } from "./AgentMark";
import { ExplorerLink } from "./ExplorerLink";
import { RowAmount } from "./RowAmount";
import styles from "./RunBranch.module.css";

type RunPartProps = Pick<HistoryEntry, "title" | "amount" | "unit" | "isByAgent"> &
  Partial<Pick<HistoryEntry, "sign" | "hash" | "explorer">> & {
    /** Anything but a salary, which gets a filled dot. */
    isExtra?: boolean;
  };

/** One part of a payroll run, with a link to its transaction when it has one of its own. */
export function RunPart({
  title,
  amount,
  unit,
  sign,
  hash,
  explorer,
  isByAgent,
  isExtra = false,
}: RunPartProps) {
  return (
    <li className={styles.part} data-extra={isExtra || undefined}>
      <span className={styles.name}>
        <span title={title}>{title}</span>
        {isByAgent && <AgentMark />}
      </span>
      <RowAmount amount={amount} unit={unit} sign={sign} direction="out" />
      {hash && explorer && <ExplorerLink hash={hash} explorer={explorer} />}
    </li>
  );
}
