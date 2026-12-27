import { formatStroops } from "@/lib/format";
import type { HistoryEntry } from "@/lib/wallet-history";
import styles from "./HistoryList.module.css";

type RowAmountProps = Pick<HistoryEntry, "amount" | "unit"> &
  Partial<Pick<HistoryEntry, "sign" | "direction">>;

export function RowAmount({ amount, unit, sign = "", direction }: RowAmountProps) {
  return (
    <span className={`num ${styles.amount}`} data-direction={direction ?? "none"}>
      {sign}
      {formatStroops(amount)} <small>{unit}</small>
    </span>
  );
}
