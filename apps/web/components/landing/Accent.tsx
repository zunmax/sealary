import styles from "./LandingPage.module.css";

/** The coloured word of a heading. */
export function Accent({ children }: { children: React.ReactNode }) {
  return <span className={styles.accent}>{children}</span>;
}
