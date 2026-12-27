import styles from "./Guide.module.css";

/** Numbered steps; each child is a <Step>. */
export function Steps({ children }: { children: React.ReactNode }) {
  return <ol className={styles.steps}>{children}</ol>;
}
