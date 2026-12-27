import styles from "./Guide.module.css";

/** Cards side by side, two in a row. */
export function Cards({ children }: { children: React.ReactNode }) {
  return <div className={styles.cards}>{children}</div>;
}
