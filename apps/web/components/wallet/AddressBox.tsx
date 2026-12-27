import { CopyButton } from "@/components/ui/CopyButton";
import styles from "./AddressBox.module.css";

/** A whole address with a button that copies it; `label` names the button. */
export function AddressBox({ address, label }: { address: string; label: string }) {
  return (
    <div className={styles.address}>
      <code className="num">{address}</code>
      <CopyButton text={address} label={label} />
    </div>
  );
}
