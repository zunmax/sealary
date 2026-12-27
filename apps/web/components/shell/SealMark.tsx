import styles from "./SealMark.module.css";

/** The seal outline ends on the disc's edge, so the mark needs no clip path or mask. */
export const SEAL_PATH =
  "M12.09 41.29C13.12 30.48 17.79 22.27 26.4 19.4 31.6 17.7 36.6 19.2 39.6 22.8 38 25.5 34 26.6 31 27.6 27.99 28.84 26.08 32.9 25.82 44.92A21 21 0 0 1 12.09 41.29Z";

/** Sealary's mark alone: a seal rising inside an accent disc. Decorative; size it with `className`. */
export function SealMark({ className = "" }: { className?: string }) {
  return (
    <svg className={`${styles.mark} ${className}`} viewBox="3 3 42 42" aria-hidden="true">
      <circle cx="24" cy="24" r="21" className={styles.disc} />
      <path d={SEAL_PATH} className={styles.seal} />
      <circle cx="29.6" cy="22.2" r="1.6" className={styles.disc} />
    </svg>
  );
}
