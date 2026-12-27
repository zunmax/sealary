import { CaretDown } from "@phosphor-icons/react/ssr";
import { Icon } from "@/components/ui/Icon";
import { lengthStyle } from "./amount-length";
import { CoinFace, type Coin } from "./CoinFace";
import styles from "./TransferLegs.module.css";

type AmountInputProps = Coin & {
  /** Turns the coin beside the amount into the button that opens a `CoinSheet`. */
  picker?: { open: boolean; onOpen: (button: HTMLButtonElement) => void };
  value: string;
  disabled: boolean;
  onChange: (text: string) => void;
};

/** An amount to type, with its coin. */
export function AmountInput({ picker, value, disabled, onChange, ...coin }: AmountInputProps) {
  const { token, place } = coin;
  return (
    <>
      <input
        className={`num ${styles.amount}`}
        style={lengthStyle(value)}
        value={value}
        disabled={disabled}
        onChange={(e) => onChange(e.target.value)}
        inputMode="decimal"
        autoComplete="off"
        placeholder="0"
        aria-label={`Amount in ${token}`}
      />
      {picker ? (
        <button
          type="button"
          className={styles.token}
          aria-haspopup="dialog"
          aria-expanded={picker.open}
          aria-label={`${token}, ${place}. Change it.`}
          disabled={disabled}
          onClick={(event) => picker.onOpen(event.currentTarget)}
        >
          <CoinFace {...coin} />
          <Icon icon={CaretDown} size={14} />
        </button>
      ) : (
        <span className={styles.token}>
          <CoinFace {...coin} />
        </span>
      )}
    </>
  );
}
