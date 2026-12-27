"use client";

import { Receipt, UsersThree } from "@phosphor-icons/react/ssr";
import { ReadProblem } from "@/components/session/ReadProblem";
import { monthlyTotals } from "@/lib/activity-view";
import { roundedStroops } from "@/lib/format";
import { useCompany } from "@/lib/stellar/company";
import { useSession } from "@/lib/stellar/session";
import { ActivityRow } from "./ActivityRow";
import { BalanceTiles } from "./BalanceTiles";
import { SummaryTile } from "./SummaryTile";

export function EmployerHome() {
  const { activity, state } = useSession();
  const company = useCompany();
  const paidOut = activity
    .filter((a) => a.kind === "payroll")
    .reduce((sum, a) => sum + a.amount, 0n);
  const paidRuns = company.runs.filter((r) => r.paid > 0).length;
  const isReading = company.isDeployed === undefined;
  const employees = isReading
    ? { value: "…", note: company.error ? "Could not read your payroll" : "Reading your payroll" }
    : company.isDeployed
      ? { value: String(company.roster.length), note: "On your payroll" }
      : { value: "None", note: "Set up payroll to add employees" };

  return (
    <>
      <ReadProblem error={company.error} onRetry={company.refresh} />
      <section className="grid" aria-label="Summary">
        <BalanceTiles />
        <SummaryTile
          label="Salaries paid"
          icon={Receipt}
          tone="green"
          value={state ? roundedStroops(paidOut) : "…"}
          unit="cUSDC"
          note={isReading ? employees.note : paidRuns === 1 ? "In 1 run" : `In ${paidRuns} runs`}
        />
        <SummaryTile
          label="Employees"
          icon={UsersThree}
          tone="ink"
          value={employees.value}
          note={employees.note}
        />
      </section>
      <ActivityRow
        title="Salaries by month"
        empty="No salaries paid yet"
        label="Salaries"
        months={monthlyTotals(activity, ["payroll"])}
      />
    </>
  );
}
