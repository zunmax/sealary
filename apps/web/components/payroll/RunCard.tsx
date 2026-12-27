import { Check, Eye, EyeSlash } from "@phosphor-icons/react/ssr";
import { Icon } from "@/components/ui/Icon";
import { ProblemBanner } from "@/components/ui/ProblemBanner";
import styles from "./RunCard.module.css";

/** The two stages of a run. */
const STAGES = ["Plan", "Pay"] as const;

type RunCardProps = {
  title: string;
  /** The stage the run is at, or "Paid" once both are done. */
  stage: (typeof STAGES)[number] | "Paid";
  isShowingAmounts: boolean;
  onShowAmounts(isShowing: boolean): void;
  /** Says what the current stage does, or why it cannot go on. */
  lead: string;
  buttons?: React.ReactNode;
  /** A bar under the board with the stage's choices and button; the lead then sits just above it. */
  dock?: React.ReactNode;
  error: string | null;
  children: React.ReactNode;
};

/** The frame every stage of a run shares: its title and buttons, the stage path, and the board of people below. */
export function RunCard({
  title,
  stage,
  isShowingAmounts,
  onShowAmounts,
  lead,
  buttons,
  dock,
  error,
  children,
}: RunCardProps) {
  const current = stage === "Paid" ? STAGES.length : STAGES.indexOf(stage);
  const leadLine = (
    <p key={lead} className={`swap ${styles.lead}`}>
      {lead}
    </p>
  );
  return (
    <div className="card">
      <div className="card-well">
        {error && <ProblemBanner text={error} />}
        <div className={styles.header}>
          <h2>{title}</h2>
          <button
            type="button"
            className="btn btn-icon"
            aria-label="Show amounts"
            aria-pressed={isShowingAmounts}
            onClick={() => onShowAmounts(!isShowingAmounts)}
          >
            <Icon icon={isShowingAmounts ? EyeSlash : Eye} size={18} />
          </button>
          {buttons}
        </div>
        <ol className={styles.path} aria-label="Run stage">
          {STAGES.map((step, index) => (
            <li
              key={step}
              data-state={index < current ? "done" : index === current ? "current" : "todo"}
              aria-current={index === current ? "step" : undefined}
            >
              {index < current && <Icon icon={Check} size={14} />}
              {step}
            </li>
          ))}
        </ol>
        {!dock && leadLine}
        {children}
        {dock && leadLine}
        {dock}
      </div>
    </div>
  );
}
