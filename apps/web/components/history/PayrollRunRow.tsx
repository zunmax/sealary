"use client";

import { useId, useRef, useState } from "react";
import { Minus, Plus } from "@phosphor-icons/react/ssr";
import { Icon } from "@/components/ui/Icon";
import type { PayrollRun } from "@/lib/run-history";
import { useReducedMotion } from "@/lib/use-reduced-motion";
import { ExplorerLink } from "./ExplorerLink";
import { RowAmount } from "./RowAmount";
import { RowDate } from "./RowDate";
import { RowText } from "./RowText";
import { RunBranch } from "./RunBranch";
import styles from "./HistoryList.module.css";

/** A payroll run with all that it took. Selecting it opens a branch off the rail with each salary and the fee. */
export function PayrollRunRow({ run }: { run: PayrollRun }) {
  /** `null` until it is opened the first time. A run can have 200 salaries, so they are drawn only then. */
  const [isOpen, setIsOpen] = useState<boolean | null>(null);
  const rowRef = useRef<HTMLLIElement>(null);
  const isStill = useReducedMotion();
  const branchId = useId();

  const bringIntoView = (event: React.TransitionEvent) => {
    if (event.target !== event.currentTarget || event.propertyName !== "grid-template-rows") return;
    if (isOpen)
      rowRef.current?.scrollIntoView({
        block: "nearest",
        behavior: isStill ? "instant" : "smooth",
      });
  };

  return (
    <li ref={rowRef} className={styles.row} data-open={isOpen || undefined}>
      <RowDate at={run.at} ledger={run.ledger} />
      <button
        type="button"
        className={styles.run}
        aria-expanded={isOpen === true}
        aria-controls={branchId}
        onClick={() => setIsOpen(!isOpen)}
      >
        <span className={styles.rail}>
          <span className={styles.node}>
            <Icon icon={Plus} size={14} />
            <Icon icon={Minus} size={14} />
          </span>
        </span>
        <RowText
          title={run.title}
          at={run.at}
          ledger={run.ledger}
          note={run.detail}
          isByAgent={run.isByAgent}
        />
        <RowAmount {...run} />
      </button>
      <ExplorerLink hash={run.hash} explorer={run.explorer} />
      <div id={branchId} className={styles.fold} onTransitionEnd={bringIntoView}>
        {isOpen !== null && <RunBranch run={run} />}
      </div>
    </li>
  );
}
