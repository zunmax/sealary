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
  onNewHash?: (transfer: PendingTransfer) => void;
  onRemove?: (hash: string) => void;
};

/** A transfer still on its way, with a way to finish one that nobody delivered, and to follow one that was sped up. */
export function PendingRow({
  transfer,
  step,
  disabled,
  onDeliver,
  onNewHash,
  onRemove,
}: PendingRowProps) {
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
          transfer.state === "unseen" || transfer.state === "lost"
            ? "Circle has not seen it yet. If you sped it up in your wallet, enter its new hash."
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
        ) : transfer.state === "unseen" || transfer.state === "lost" ? (
          <span className={styles.choices}>
            <button type="button" className="btn btn-sm" onClick={() => onNewHash?.(transfer)}>
              Enter new hash
            </button>
            {/** A slow transaction can still go through, so only a lost one can be removed. */}
            {transfer.state === "lost" && (
              <button
                type="button"
                className="btn btn-sm"
                onClick={() => onRemove?.(transfer.hash)}
              >
                Remove
              </button>
            )}
          </span>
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
