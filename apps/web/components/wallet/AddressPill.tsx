"use client";

import { Icon } from "@/components/ui/Icon";
import { shortAddress } from "@/lib/format";
import { useCopy } from "@/lib/use-copy";
import styles from "./AddressPill.module.css";

type AddressPillProps = {
  /** What the address is, after the word "Copy". */
  label: string;
  value: string;
};

/** A wallet's address, shortened; pressing it copies the whole address. */
export function AddressPill({ label, value }: AddressPillProps) {
  const { icon, text, isCopied, copy } = useCopy();
  return (
    <button
      type="button"
      className={styles.pill}
      aria-label={text ?? `Copy ${label}`}
      title={text ?? `Copy ${label}`}
      data-done={isCopied || undefined}
      onClick={() => void copy(value)}
    >
      <span key={text} className={`num swap ${styles.text}`}>
        {text ?? shortAddress(value)}
      </span>
      <Icon icon={icon} size={15} />
    </button>
  );
}
