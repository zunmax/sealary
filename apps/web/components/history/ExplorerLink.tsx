import { ArrowSquareOut } from "@phosphor-icons/react/ssr";
import { CopyButton } from "@/components/ui/CopyButton";
import { Icon } from "@/components/ui/Icon";
import type { HistoryEntry } from "@/lib/wallet-history";
import styles from "./HistoryList.module.css";

type ExplorerLinkProps = Pick<HistoryEntry, "hash" | "explorer"> & {
  /** Whether the transaction belongs to an account that nobody knows is the owner's. */
  isSecret?: boolean;
};

/** Opens a transaction on the explorer of its network. The explorer could tell from its visits that a secret account and the
owner's wallet belong together, so the hash is only copied for that one. */
export function ExplorerLink({ hash, explorer, isSecret = false }: ExplorerLinkProps) {
  if (isSecret)
    return (
      <CopyButton
        className={`btn btn-quiet btn-icon btn-sm ${styles.explorer}`}
        text={hash}
        label={`Copy the transaction hash. ${explorer.name} could connect this account to you if you look it up there.`}
      />
    );
  const label = `Open transaction ${hash.slice(0, 6)}…${hash.slice(-4)} on ${explorer.name}`;
  return (
    <a
      className={`btn btn-quiet btn-icon btn-sm ${styles.explorer}`}
      href={`${explorer.url}/tx/${hash}`}
      target="_blank"
      rel="noreferrer"
      aria-label={label}
      title={label}
    >
      <Icon icon={ArrowSquareOut} size={18} />
    </a>
  );
}
