import styles from "./TransferLegs.module.css";

type AddressInputProps = {
  label: string;
  placeholder: string;
  value: string;
  disabled: boolean;
  onChange: (text: string) => void;
};

/** Where money goes: one Stellar address. */
export function AddressInput({ label, placeholder, value, disabled, onChange }: AddressInputProps) {
  return (
    <input
      className={`num ${styles.recipient}`}
      value={value}
      disabled={disabled}
      onChange={(e) => onChange(e.target.value)}
      spellCheck={false}
      autoComplete="off"
      maxLength={56}
      placeholder={placeholder}
      aria-label={label}
    />
  );
}
