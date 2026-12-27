import { plainStroops } from "@/lib/format";
import { BalanceNote } from "./BalanceNote";
import styles from "./TransferLegs.module.css";

type MaxNoteProps = React.ComponentProps<typeof BalanceNote> & {
  disabled: boolean;
  onMax: (text: string) => void;
};

/** What a leg can send at most, with a button that enters all of it. */
export function MaxNote({ label, amount, disabled, onMax }: MaxNoteProps) {
  return (
    <span className={styles.max}>
      <BalanceNote label={label} amount={amount} />
      <button
        type="button"
        className={styles.link}
        disabled={disabled || !amount}
        onClick={() => amount && onMax(plainStroops(amount))}
      >
        Max
      </button>
    </span>
  );
}
