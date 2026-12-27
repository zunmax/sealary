import { X } from "@phosphor-icons/react/ssr";
import { Icon } from "@/components/ui/Icon";
import styles from "./WalletFormSlot.module.css";

type WalletFormSlotProps = {
  isShown: boolean;
  /** While its action runs, a form cannot be closed. */
  isBusy?: boolean;
  onClose: () => void;
  children: React.ReactNode;
};

/** A form with a button that closes it. One that is not shown stays mounted, so it keeps its progress and what was typed. */
export function WalletFormSlot({ isShown, isBusy, onClose, children }: WalletFormSlotProps) {
  return (
    <div className={styles.form} hidden={!isShown}>
      {children}
      <button
        type="button"
        className={`btn btn-quiet btn-icon btn-sm ${styles.close}`}
        aria-label="Close"
        title="Close"
        disabled={isBusy}
        onClick={onClose}
      >
        <Icon icon={X} size={16} />
      </button>
    </div>
  );
}
