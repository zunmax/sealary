import type { PayrollRun } from "@/lib/run-history";
import { RunPart } from "./RunPart";
import { RunSalaries } from "./RunSalaries";
import styles from "./RunBranch.module.css";

/** What a payroll run is made of, on a line that leaves the rail and comes back to it. */
export function RunBranch({ run }: { run: PayrollRun }) {
  const { salaries, fee, left, returned } = run;
  return (
    <div className={styles.branch}>
      <svg className={styles.out} viewBox="0 0 26 36" aria-hidden="true">
        <path pathLength="1" d="M1 0C1 22 25 14 25 36" />
      </svg>
      <ul className={styles.parts} aria-label={`Details of ${run.title}`}>
        <RunSalaries salaries={salaries} />
        {fee > 0n && <RunPart title="Sealary's fee" amount={fee} unit="cUSDC" isExtra />}
        {left > 0n && <RunPart title="Not paid yet" amount={left} unit="cUSDC" isExtra />}
        {returned && <RunPart {...returned} title="Returned when cancelled" isExtra />}
      </ul>
      <svg className={styles.back} viewBox="0 0 26 36" aria-hidden="true">
        <path pathLength="1" d="M25 0C25 22 1 14 1 36" />
      </svg>
    </div>
  );
}
