import { sourceChain } from "@sealary/sdk";
import { ActionButton } from "@/components/ui/ActionButton";
import { formatStroops } from "@/lib/format";
import type { PendingTransfer } from "@/lib/stellar/use-transfers";
import { ExplorerLink } from "./ExplorerLink";
import { RowDate } from "./RowDate";
import { RowText } from "./RowText";
import styles from "./HistoryList.module.css";

const CHIPS: Record<"confirming" | "delivering", { label: string; className: string }> = {
  confirming: { label: "Confirming", className: "chip chip-plain" },
  delivering: { label: "Delivering", className: "chip" },
};

type PendingRowProps = {
  transfer: PendingTransfer;
  step: string | null;
  disabled: boolean;
  onDeliver?: (transfer: PendingTransfer) => void;
  onRemove?: (hash: string) => void;
};

/** A transfer still on its way, with a way to finish one that nobody delivered. */
export function PendingRow({ transfer, step, disabled, onDeliver, onRemove }: PendingRowProps) {
  const chain = sourceChain(transfer.domain);
  return (
    <li className={styles.row}>
      <RowDate at={transfer.sentAt} />
      <span className={styles.rail}>
        <i className={styles.dot} />
      </span>
      <RowText
        title={`${formatStroops(BigInt(transfer.amount))} USDC from ${chain?.name}`}
        at={transfer.sentAt}
        note={
          transfer.state === "lost"
            ? "Circle never saw this transaction. Check it in your wallet."
            : undefined
        }
      />
      <span className={styles.state}>
        {transfer.state === "late" ? (
          <ActionButton
            className="btn btn-primary btn-sm"
            step={step}
            disabled={disabled}
            onClick={() => onDeliver?.(transfer)}
          >
            Deliver now
          </ActionButton>
        ) : transfer.state === "lost" ? (
          <button type="button" className="btn btn-sm" onClick={() => onRemove?.(transfer.hash)}>
            Remove
          </button>
        ) : (
          <span key={transfer.state} className={`swap ${CHIPS[transfer.state].className}`}>
            {CHIPS[transfer.state].label}
          </span>
        )}
      </span>
      <ExplorerLink
        hash={transfer.hash}
        explorer={{ name: `${chain?.name}'s explorer`, url: chain?.explorerUrl ?? "" }}
      />
    </li>
  );
}
