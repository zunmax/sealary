"use client";

import { ArrowDownLeft, HourglassMedium } from "@phosphor-icons/react/ssr";
import type { ActivityKind } from "@sealary/sdk";
import { ReadProblem } from "@/components/session/ReadProblem";
import { ReceiveCard } from "@/components/wallet/ReceiveCard";
import { SALARY_ADDRESS } from "@/components/wallet/salary-address";
import { monthlyTotals } from "@/lib/activity-view";
import { roundedStroops } from "@/lib/format";
import { totalOf } from "@/lib/salary-view";
import { useReadySession } from "@/lib/stellar/session";
import { useSalaries } from "@/lib/stellar/use-salaries";
import { ActivityRow } from "./ActivityRow";
import { BalanceTiles } from "./BalanceTiles";
import { SummaryTile } from "./SummaryTile";

const RECEIVED: ActivityKind[] = ["salary", "received"];

const waitingNote = (salaries: number): string => {
  if (salaries === 0) return "All salaries are added";
  return `${salaries} ${salaries === 1 ? "salary" : "salaries"}, add on the Wallet page`;
};

export function EmployeeHome() {
  const { address, activity, state } = useReadySession();
  const { salaries, waiting, error, reload } = useSalaries();
  const received = activity
    .filter((a) => RECEIVED.includes(a.kind))
    .reduce((sum, a) => sum + a.amount, 0n);

  return (
    <>
      <ReadProblem error={error} onRetry={reload} />
      {salaries?.length === 0 && <ReceiveCard addresses={[{ ...SALARY_ADDRESS, address }]} />}
      <section className="grid" aria-label="Summary">
        <BalanceTiles />
        <SummaryTile
          label="Received"
          icon={ArrowDownLeft}
          tone="green"
          value={state ? roundedStroops(received) : "…"}
          unit="cUSDC"
          note="Private payments to this account"
        />
        <SummaryTile
          label="Waiting salary"
          icon={HourglassMedium}
          tone="ink"
          value={salaries ? roundedStroops(totalOf(waiting)) : "…"}
          unit="cUSDC"
          note={
            salaries
              ? waitingNote(waiting.length)
              : error
                ? "Could not read your salaries"
                : "Looking for your salaries"
          }
        />
      </section>
      <ActivityRow
        title="Received by month"
        empty="Nothing received yet"
        label="Received"
        months={monthlyTotals(activity, RECEIVED)}
      />
    </>
  );
}
