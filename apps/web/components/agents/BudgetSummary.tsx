"use client";

import { useState } from "react";
import { AGENT_FEES, type AgentBudget } from "@sealary/sdk";
import { ActionButton } from "@/components/ui/ActionButton";
import { endAgentBudget, isBudgetOver, refillAgent } from "@/lib/agent-budget";
import { formatDay, localDay } from "@/lib/calendar";
import { formatStroops, wholeCents } from "@/lib/format";
import { useReadyCompany } from "@/lib/stellar/company";
import { useReadySession } from "@/lib/stellar/session";
import type { useAction } from "@/lib/stellar/use-action";
import type { BudgetView } from "@/lib/stellar/use-agent-budget";
import styles from "./Budget.module.css";

/** Below this, the button that fills up the agent's XLM shows. */
const LOW_FEES = (AGENT_FEES * 4n) / 5n;

type BudgetSummaryProps = {
  view: BudgetView;
  budget: AgentBudget;
  action: ReturnType<typeof useAction>;
  onChange: () => void;
};

/** What is left of the budget in force, until when and for whom, with the buttons that change or end it. */
export function BudgetSummary({ view, budget, action, onChange }: BudgetSummaryProps) {
  const session = useReadySession();
  const company = useReadyCompany();
  const [running, setRunning] = useState<"end" | "refill" | null>(null);
  const isOver = isBudgetOver(budget);
  const app = { session, company };
  const start = (name: "end" | "refill", run: typeof endAgentBudget) => {
    setRunning(name);
    void action.run((progress) => run(app, view.slot, progress)).finally(() => setRunning(null));
  };

  return (
    <>
      <div className={styles.left}>
        <p>
          <b className="num">{formatStroops(budget.left)}</b>
          <span className="num">cUSDC left of {formatStroops(budget.amount)}</span>
        </p>
        <div className={styles.bar} aria-hidden="true">
          <span style={{ width: `${Number((budget.left * 1000n) / budget.amount) / 10}%` }} />
        </div>
      </div>
      <dl className={styles.facts}>
        <div>
          <dt>Last day</dt>
          <dd>{formatDay(localDay(new Date(budget.expiresAt * 1000)))}</dd>
        </div>
        <div>
          <dt>Most for one person a month</dt>
          <dd className="num">
            {budget.personLimit === null
              ? "No limit"
              : `${formatStroops(budget.personLimit)} cUSDC`}
          </dd>
        </div>
        <div>
          <dt>Can pay</dt>
          <dd>
            {budget.people.map(({ address, name }) => company.names[address] ?? name).join(", ")}
          </dd>
        </div>
        <div>
          <dt>XLM for its network fees</dt>
          <dd className={styles.fees}>
            <span className="num">{formatStroops(wholeCents(view.fees))} XLM</span>
            {view.fees < LOW_FEES && !isOver && (
              <ActionButton
                className="btn btn-sm"
                step={running === "refill" ? action.step : null}
                disabled={action.isBusy}
                onClick={() => start("refill", refillAgent)}
              >
                Fill up
              </ActionButton>
            )}
          </dd>
        </div>
      </dl>
      <p className={styles.small}>
        {isOver
          ? "The agent cannot pay any more. End the budget to get the rest back, or change it to let the agent go on."
          : "Ending the budget stops the agent at once. What is left goes back to your private balance, and its XLM to your company network fees."}
      </p>
      <div className={styles.foot}>
        <ActionButton
          className="btn"
          step={running === "end" ? action.step : null}
          disabled={action.isBusy}
          onClick={() => start("end", endAgentBudget)}
        >
          End budget
        </ActionButton>
        <button
          type="button"
          className="btn btn-primary"
          disabled={action.isBusy}
          onClick={onChange}
        >
          Change
        </button>
      </div>
    </>
  );
}
