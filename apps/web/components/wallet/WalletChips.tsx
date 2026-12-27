"use client";

import { EyeSlash, ShieldCheck, ShieldSlash } from "@phosphor-icons/react/ssr";
import { Icon } from "@/components/ui/Icon";
import { useReadySession } from "@/lib/stellar/session";
import styles from "./WalletChips.module.css";

type WalletChipsProps = {
  /** Whether the post-quantum form is open. */
  isSecurityOpen: boolean;
  onToggleSecurity: () => void;
};

/** That Stellar hides the amounts of a Sealary account, and whether it has post-quantum protection. */
export function WalletChips({ isSecurityOpen, onToggleSecurity }: WalletChipsProps) {
  const { isPostQuantum } = useReadySession();
  return (
    <div className={styles.chips}>
      <span className={styles.chip} title="Amounts hidden on Stellar">
        <Icon icon={EyeSlash} size={15} />
        <span>Private</span>
      </span>
      {isPostQuantum !== null && (
        <button
          type="button"
          className={styles.chip}
          data-tone={isPostQuantum ? "on" : "off"}
          aria-expanded={isSecurityOpen}
          title={`Post-quantum protection is ${isPostQuantum ? "on" : "off"}`}
          onClick={onToggleSecurity}
        >
          <Icon icon={isPostQuantum ? ShieldCheck : ShieldSlash} size={15} />
          <span>{isPostQuantum ? "Post-quantum" : "Post-quantum off"}</span>
        </button>
      )}
    </div>
  );
}
