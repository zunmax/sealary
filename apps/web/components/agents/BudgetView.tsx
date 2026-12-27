"use client";

import { useState } from "react";
import { ReadProblem } from "@/components/session/ReadProblem";
import { ProblemBanner } from "@/components/ui/ProblemBanner";
import { isBudgetOver } from "@/lib/agent-budget";
import { useCompany } from "@/lib/stellar/company";
import { useAction } from "@/lib/stellar/use-action";
import { useAgentBudget } from "@/lib/stellar/use-agent-budget";
import { AgentPayments } from "./AgentPayments";
import { BudgetConnectCard } from "./BudgetConnectCard";
import { BudgetForm } from "./BudgetForm";
import { BudgetSummary } from "./BudgetSummary";
import styles from "./Budget.module.css";

/** The budget an agent pays from by itself: setting it, what is left, what it paid, and how to connect the agent. */
export function BudgetView() {
  const { refresh: refreshCompany } = useCompany();
  const { view, error, refresh } = useAgentBudget();
  const action = useAction(() => Promise.all([refreshCompany(), refresh()]));
  const [isEditing, setIsEditing] = useState(false);
  const budget = view?.budget ?? null;

  let chip: { text: string; className: string } | null = null;
  if (budget)
    chip = isBudgetOver(budget)
      ? { text: "Time is over", className: "chip chip-plain" }
      : { text: "Active", className: "chip chip-good" };

  return (
    <>
      <ReadProblem error={error} onRetry={refresh} />
      <section className="grid">
        <div className="span-8">
          <div className="card">
            <div className="card-strip">
              <span>Agent budget</span>
              {chip && <span className={chip.className}>{chip.text}</span>}
            </div>
            <div className={`card-well ${styles.well}`}>
              {action.error && <ProblemBanner text={action.error} />}
              {view === undefined ? (
                <div className={`empty ${styles.reading}`}>
                  {error ? "The budget could not be read" : "Reading the budget"}
                </div>
              ) : view && budget && !isEditing ? (
                <BudgetSummary
                  view={view}
                  budget={budget}
                  action={action}
                  onChange={() => setIsEditing(true)}
                />
              ) : (
                <BudgetForm
                  key={budget ? "change" : "set"}
                  view={view}
                  action={action}
                  onCancel={budget ? () => setIsEditing(false) : undefined}
                  onSet={() => setIsEditing(false)}
                />
              )}
            </div>
          </div>
          <AgentPayments view={view ?? null} isLoading={view === undefined && error === null} />
        </div>
        <div className="span-4">
          <BudgetConnectCard agentKey={view && budget ? view.slot.agentKey : null} />
        </div>
      </section>
    </>
  );
}
