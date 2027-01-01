"use client";

import { useState } from "react";
import { ArrowUUpLeft, Warning } from "@phosphor-icons/react/ssr";
import type { Activity } from "@sealary/sdk";
import { ActionButton } from "@/components/ui/ActionButton";
import { Icon } from "@/components/ui/Icon";
import { ListFrame } from "@/components/ui/ListFrame";
import { ProblemBanner } from "@/components/ui/ProblemBanner";
import { nowSeconds } from "@/lib/calendar";
import { addressLabel, formatDateTimeInFull, formatStroops } from "@/lib/format";
import { oldSalaries, oldestEqual, takeBack } from "@/lib/old-salaries";
import { useReadyCompany } from "@/lib/stellar/company";
import { useReadySession } from "@/lib/stellar/session";
import { useAction } from "@/lib/stellar/use-action";
import styles from "./OldSalaries.module.css";

/** Salaries that nobody signed in for within a year, each with a button that returns it. Shows nothing without one. */
export function OldSalaries() {
  const session = useReadySession();
  const company = useReadyCompany();
  const [now] = useState(nowSeconds);
  const action = useAction(company.refresh);
  const [taking, setTaking] = useState<string | null>(null);
  /** Whose row asks to confirm, because the address of the person becomes public. */
  const [confirming, setConfirming] = useState<string | null>(null);
  const salaries = oldSalaries(session.history, session.activity, company.keyState, now);

  if (salaries.length === 0) return null;

  const start = (salary: Activity) => {
    const oldest = oldestEqual(salaries, salary);
    setConfirming(null);
    setTaking(oldest.id);
    void action
      .run((progress) => takeBack({ session, company }, oldest, progress))
      .finally(() => setTaking(null));
  };

  return (
    <section className="card" aria-label="Unclaimed salaries">
      <div className="card-strip">Unclaimed salaries</div>
      <div className={`card-well ${styles.old}`}>
        {action.error && <ProblemBanner text={action.error} />}
        <p className={styles.about}>
          You paid these more than a year ago, and the employee never signed in to Sealary. You can
          take the money back, or leave it there for them.
        </p>
        <div className="warn-note" role="note">
          <Icon icon={Warning} size={18} />
          <span>
            Taking a salary back shows on Stellar whose address it was meant for. The amount stays
            hidden.
          </span>
        </div>
        <ListFrame
          rows={5.5}
          count={salaries.length}
          emptyIcon={ArrowUUpLeft}
          emptyText="No unclaimed salaries"
          label="Unclaimed salaries"
        >
          {salaries.map((salary) => {
            const name = addressLabel(salary.counterparty, company.names);
            const isConfirming = confirming === salary.id;
            return (
              <li key={salary.id} className={styles.row}>
                <span className={styles.who}>
                  <b>{name}</b>
                  <span>{salary.at !== null && `Paid ${formatDateTimeInFull(salary.at)}`}</span>
                </span>
                <span className={`num ${styles.amount}`}>{formatStroops(salary.amount)} cUSDC</span>
                <ActionButton
                  className="btn btn-sm"
                  aria-label={
                    isConfirming
                      ? `Confirm taking back the salary of ${name}`
                      : `Take back the salary of ${name}`
                  }
                  step={taking === salary.id ? action.step : null}
                  disabled={action.isBusy}
                  onBlur={() => setConfirming(null)}
                  onClick={(event) => {
                    /** The button becomes Confirm under the pointer, so the second click of a double click is ignored. */
                    if (event.detail > 1) return;
                    if (isConfirming) start(salary);
                    else setConfirming(salary.id);
                  }}
                >
                  {isConfirming ? "Confirm" : "Take back"}
                </ActionButton>
              </li>
            );
          })}
        </ListFrame>
      </div>
    </section>
  );
}
