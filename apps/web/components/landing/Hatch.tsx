import styles from "./LandingPage.module.css";

/** A strip of diagonal hairlines between sections. */
export function Hatch() {
  return <div className={styles.hatch} aria-hidden="true" />;
}
