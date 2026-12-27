import type { Icon as PhosphorIcon } from "@phosphor-icons/react";
import { Icon } from "./Icon";
import styles from "./Switch.module.css";

type SwitchProps = {
  /** What it turns on, read out by screen readers. */
  label: string;
  isOn: boolean;
  icon: PhosphorIcon;
  title?: string;
  disabled?: boolean;
  onChange(isOn: boolean): void;
};

export function Switch({ label, isOn, icon, title, disabled, onChange }: SwitchProps) {
  return (
    <button
      type="button"
      role="switch"
      className={styles.switch}
      aria-checked={isOn}
      aria-label={label}
      title={title}
      disabled={disabled}
      onClick={() => onChange(!isOn)}
    >
      <span>
        <Icon icon={icon} size={13} />
      </span>
    </button>
  );
}
