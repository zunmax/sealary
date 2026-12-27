import { PlayWhenVisible } from "@/components/motion/PlayWhenVisible";
import { SEAL_PATH } from "@/components/shell/SealMark";
import styles from "./SealOutline.module.css";

/** Sealary's mark as thin lines that draw themselves when they scroll in; two short violet strokes then travel along
them. Decorative; place and size it with `className`. */
export function SealOutline({ className = "" }: { className?: string }) {
  return (
    <PlayWhenVisible
      className={`${styles.outline} ${className}`}
      data-reveal="draw"
      aria-hidden="true"
    >
      {/** A path length of 1 lets the dashes be written as shares of each line. */}
      <svg viewBox="2.6 2.6 42.8 42.8">
        <g className={styles.lines}>
          <circle cx="24" cy="24" r="21" pathLength="1" />
          <path d={SEAL_PATH} pathLength="1" />
          <circle cx="29.6" cy="22.2" r="1.6" pathLength="1" />
        </g>
        <g className={styles.travellers}>
          <circle cx="24" cy="24" r="21" pathLength="1" />
          <path d={SEAL_PATH} pathLength="1" />
        </g>
      </svg>
    </PlayWhenVisible>
  );
}
