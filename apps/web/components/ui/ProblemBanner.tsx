"use client";

import { Warning } from "@phosphor-icons/react/ssr";
import { Icon } from "./Icon";
import { RetryButton } from "./RetryButton";
import styles from "./ProblemBanner.module.css";

type ProblemBannerProps = {
  text: string;
  /** Reads again, for a read that failed. An action that failed is started again with its own button. */
  onRetry?: () => Promise<unknown>;
};

/** On a phone the button that was pressed can be far below the top of its card. */
const bringIntoView = (banner: HTMLElement | null) => banner?.scrollIntoView({ block: "nearest" });

/** What went wrong, across the full width at the top of the card or page it is about. */
export function ProblemBanner({ text, onRetry }: ProblemBannerProps) {
  return (
    <div
      key={text}
      ref={onRetry ? undefined : bringIntoView}
      className={styles.banner}
      role="alert"
    >
      <div className={styles.message}>
        <Icon icon={Warning} size={18} />
        <span>{text}</span>
      </div>
      {onRetry && <RetryButton className="btn btn-sm" onRetry={onRetry} />}
    </div>
  );
}
