import styles from "./TransferLegs.module.css";

type LegProps = { label: string; note: React.ReactNode; children: React.ReactNode };

/** One side of a transfer: what it is, a note beside that, and the amount or address below. */
export function Leg({ label, note, children }: LegProps) {
  return (
    <div className={styles.leg}>
      <span className={styles.legHead}>
        <span>{label}</span>
        {note}
      </span>
      <span className={styles.legBody}>{children}</span>
    </div>
  );
}
