import { DotMorph } from "@/components/motion/DotMorph";
import { ProblemBanner } from "@/components/ui/ProblemBanner";
import styles from "./GateCard.module.css";

/** A 7 × 7 grid cut to a disc, like Sealary's mark; `wave` is each dot's diagonal, which staggers the animation. */
const LOADING_DOTS = Array.from({ length: 49 }, (_, i) => ({ row: Math.floor(i / 7), col: i % 7 }))
  .filter(({ row, col }) => (row - 3) ** 2 + (col - 3) ** 2 <= 10)
  .map(({ row, col }) => ({ key: `${row}-${col}`, row, col, wave: row + col }));

type GateCardProps = {
  title: string;
  text: string;
  isBusy?: boolean;
  hasArt?: boolean;
  /** Why the card's button failed. */
  problem?: string | null;
  children?: React.ReactNode;
};

/** Every not-yet-ready state of a page fills the work area with this one card, so the page does not jump between states.
`hasArt` adds the dot animation of Sealary's mark above the title; `isBusy` puts a wave of dots in the same tile, so a
loading card has the same shape as the cards around it. */
export function GateCard({ title, text, isBusy, hasArt, problem, children }: GateCardProps) {
  return (
    <div className={`card ${styles.gate}`}>
      {problem && (
        <div className={styles.problem}>
          <ProblemBanner text={problem} />
        </div>
      )}
      <div className={`card-well ${styles.well}`}>
        {hasArt && (
          <div className={styles.art}>
            <DotMorph />
          </div>
        )}
        {isBusy && (
          <div className={`${styles.art} ${styles.loading}`} aria-hidden="true">
            {LOADING_DOTS.map((dot) => (
              <span
                key={dot.key}
                style={
                  {
                    gridRow: dot.row + 2,
                    gridColumn: dot.col + 2,
                    "--wave": dot.wave,
                  } as React.CSSProperties
                }
              />
            ))}
          </div>
        )}
        <h2 key={title} className="swap">
          {title}
        </h2>
        <p key={text} className="swap">
          {text}
        </p>
        {children}
      </div>
    </div>
  );
}
