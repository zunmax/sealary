import { useId } from "react";
import styles from "./EmployeeImport.module.css";

/** A value to correct, marked in red; pointing at it or focusing it shows why over the dialog's title. */
export function Flag({ text, why }: { text: string; why: string | undefined }) {
  const id = useId();
  if (!why) return text;
  return (
    <span className={styles.flag} tabIndex={0} aria-describedby={id}>
      {text}
      <span id={id} className={styles.why} aria-hidden="true">
        {why}
      </span>
    </span>
  );
}
