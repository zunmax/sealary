import { ArrowDown } from "@phosphor-icons/react/ssr";
import { Icon } from "@/components/ui/Icon";
import styles from "./TransferLegs.module.css";

type TransferLegsProps = { from: React.ReactNode; to: React.ReactNode };

/** Where money comes from and where it goes, laid out like a swap: a leg, an arrow over the seam, a leg. */
export function TransferLegs({ from, to }: TransferLegsProps) {
  return (
    <div className={styles.legs}>
      {from}
      <span className={styles.arrow} aria-hidden="true">
        <Icon icon={ArrowDown} size={18} />
      </span>
      {to}
    </div>
  );
}
